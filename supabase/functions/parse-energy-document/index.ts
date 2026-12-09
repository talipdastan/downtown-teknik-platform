// =====================================================================
// SUPABASE EDGE FUNCTION: parse-energy-document
// PROJECT: AVM TECH – Enerji Takip Modülü
// DESCRIPTION: Gemini destekli PDF Fatura ve Bütçe analiz servisi.
// GÜVENLİK: GEMINI_API_KEY yalnızca sunucu ortam değişkeninden (Secret)
//   okunur; çağıran kullanıcının 'energy.manage' yetkisi doğrulanır.
// =====================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const MAX_PDF_BYTES = 15 * 1024 * 1024; // 15 MB üst sınır
const MAX_BASE64_LENGTH = Math.ceil((MAX_PDF_BYTES * 4) / 3) + 1024;

function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') || '';
  const allowedRaw =
    Deno.env.get('ALLOWED_ORIGINS') ||
    'http://10.16.19.19,http://localhost:3000,http://127.0.0.1:3000';
  const allowedList = allowedRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const headers: Record<string, string> = {
    'Vary': 'Origin',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };

  if (origin && allowedList.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }

  return headers;
}

function isPdfMagicBytes(bytes: Uint8Array): boolean {
  // %PDF- (0x25 0x50 0x44 0x46 0x2D)
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  );
}

interface MeterFilterHint {
  name: string;
  meterNo?: string | null;
  contractNo?: string | null;
  eicCode?: string | null;
  tekilCode?: string | null;
  subscriberNo?: string | null;
}

interface ParseRequest {
  mode: 'invoices' | 'budgets';
  pdfBase64?: string;
  storagePath?: string;
  fastMode?: boolean;
  onlyRegisteredMeters?: boolean;
  registeredMeters?: MeterFilterHint[];
  targetYear?: number;
}

const FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
  'gemini-2.5-flash',
];

function jsonResponse(body: unknown, status = 200, cors: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}

function base64ToUint8Array(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function buildInvoicesPrompt(onlyRegistered: boolean, meters: MeterFilterHint[]): string {
  const filters = meters
    .map((m) => {
      const parts: string[] = [];
      if (m.eicCode) parts.push(`EIC:${m.eicCode}`);
      if (m.tekilCode) parts.push(`Tekil:${m.tekilCode}`);
      if (m.subscriberNo) parts.push(`Abone:${m.subscriberNo}`);
      if (m.meterNo) parts.push(`Sayaç:${m.meterNo}`);
      if (m.contractNo) parts.push(`Sözleşme:${m.contractNo}`);
      return parts.length ? `- ${m.name} (${parts.join(', ')})` : null;
    })
    .filter((x): x is string => Boolean(x));

  const filterInstruction =
    onlyRegistered && filters.length > 0
      ? `\nÖNEMLİ FİLTRE KURALI:\nSadece aşağıdaki kayıtlı sayaçlardan birine (EIC, Tekil Kod, Abone No, Sayaç No veya Sözleşme No ile) eşleşen faturaları JSON dizisine ekle. Bu liste dışındaki harici faturaları tamamen ATLA:\n${filters.join('\n')}\n`
      : '';

  return `Sen bir AVM enerji ve fatura veri çıkarma uzmanısın. Ekteki PDF dosyasında elektrik (Aras Elektrik, Uludağ Elektrik vb.), doğalgaz (Aksa Doğalgaz vb.) ve su (BUSKİ vb.) faturaları bulunmaktadır. Dosya çok sayfalı olabilir ve her sayfa ayrı bir faturaya ait olabilir.
${filterInstruction}
Uygun HER BİR faturayı ayrı bir JSON nesnesi olarak çıkar ve sadece geçerli bir JSON dizisi (array) döndür.

Her fatura nesnesi şu alanları içermelidir:
- "provider": string (Örn: "Aras Elektrik", "Uludağ Elektrik", "Aksa Doğalgaz", "BUSKİ")
- "utilityType": string ("electric", "gas", veya "water")
- "invoiceType": string (Normal tüketim faturası ise "normal", gecikme zammı / sadece faiz faturası ise "late_fee")
- "invoiceNo": string veya null (Fatura No / Fatura Sıra No)
- "invoiceDate": string veya null ("YYYY-MM-DD" formatında Fatura Tarihi)
- "year": integer (Fatura dönem yılı, örn: 2026)
- "month": integer (1-12 arası fatura dönem ayı)
- "meterNo": string veya null (Sayaç No; başındaki "-" işaretini kaldır)
- "contractNo": string veya null (Sözleşme No, Tesisat No veya Sözleşme Hesabı No)
- "subscriberNo": string veya null (Abone Numarası / Abone No)
- "eicCode": string veya null (Elektrik faturalarında EIC kodu)
- "tekilCode": string veya null (Elektrik faturalarında Tekil Kod)
- "addressHint": string veya null (Adresteki blok/pano ipucu, örn: "GT-ADP-1", "KAZAN", "HAVUZ")
- "consumption": number (Toplam tüketim miktarı kWh veya m³; gecikme zammında 0)
- "amountTL": number (Ödenecek Toplam Tutar TL, ondalık nokta ile)
- "inductivePenaltyTL": number (Endüktif ceza bedeli TL, yoksa 0)
- "capacitivePenaltyTL": number (Net kapasitif ceza bedeli TL, yoksa 0)

Kurallar:
1. Türkçe sayılardaki binlik ayırıcı noktayı kaldır, ondalık virgülü noktaya çevir.
2. Sadece JSON array döndür, markdown veya açıklama ekleme. Eşleşen fatura yoksa [] döndür.`;
}

function buildBudgetsPrompt(targetYear: number): string {
  return `Sen bir AVM bütçe veri çıkarma uzmanısın. Ekteki PDF dosyasında Elektrik, Doğalgaz ve Su için aylık bütçe ve/veya önceki yıl gerçekleşen verileri bulunmaktadır.

PDF içindeki tüm aylık bütçe verilerini sadece geçerli bir JSON dizisi (array) olarak döndür.
Her eleman şu formatta olmalıdır:
- "utilityType": "electric" | "gas" | "water"
- "month": integer (1=Ocak, 2=Şubat, ..., 12=Aralık)
- "budgetConsumption": number (${targetYear} bütçelenen kW veya m³, yoksa 0)
- "budgetTL": number (${targetYear} bütçelenen TL tutarı, yoksa 0)
- "prevYearConsumption": number (${targetYear - 1} gerçekleşen kW veya m³, yoksa 0)
- "prevYearTL": number (${targetYear - 1} gerçekleşen TL tutarı, yoksa 0)

Kurallar:
1. Türkçe sayılardaki binlik ayırıcı noktayı kaldır, ondalık virgülü noktaya çevir.
2. Yalnızca en az bir değeri > 0 olan ayları döndür.
3. Sadece JSON array döndür, markdown veya açıklama ekleme.`;
}

async function tryUploadBinary(pdfBytes: Uint8Array, apiKey: string): Promise<string | null> {
  try {
    const resp = await fetch(
      'https://generativelanguage.googleapis.com/upload/v1beta/files?uploadType=media',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/pdf',
          'x-goog-api-key': apiKey,
        },
        body: pdfBytes,
      }
    );
    if (!resp.ok) return null;
    const data = await resp.json();
    return data?.file?.uri ? String(data.file.uri) : null;
  } catch {
    return null;
  }
}

function extractJsonArray(rawText: string): unknown[] {
  let clean = rawText.trim();
  if (clean.startsWith('```')) {
    clean = clean.replace(/^```[a-zA-Z]*\n?/, '').replace(/```$/, '').trim();
  }
  const start = clean.indexOf('[');
  const end = clean.lastIndexOf(']');
  if (start >= 0 && end > start) {
    clean = clean.slice(start, end + 1);
  }
  const parsed = JSON.parse(clean);
  if (!Array.isArray(parsed)) throw new Error('Gemini çıktısı JSON dizisi değil.');
  return parsed;
}

Deno.serve(async (req: Request) => {
  const cors = buildCorsHeaders(req);
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: cors });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, cors);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const geminiApiKey = Deno.env.get('GEMINI_API_KEY');
    const authHeader = req.headers.get('Authorization');

    if (!supabaseUrl || !supabaseAnonKey) {
      return jsonResponse({ error: 'Sunucu Supabase yapılandırması eksik.' }, 500, cors);
    }
    if (!authHeader) {
      return jsonResponse({ error: 'Yetkilendirme başlığı eksik.' }, 401, cors);
    }
    if (!geminiApiKey) {
      return jsonResponse({ error: 'Sunucuda GEMINI_API_KEY tanımlı değil.' }, 500, cors);
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) {
      return jsonResponse({ error: 'Geçersiz oturum.' }, 401, cors);
    }

    const { data: canManage, error: permErr } = await userClient.rpc('has_module_permission', {
      p_module: 'energy',
      p_permission: 'manage',
    });
    if (permErr || canManage !== true) {
      return jsonResponse({ error: 'Erişim engellendi: Enerji yönetim yetkiniz yok.' }, 403, cors);
    }

    let body: ParseRequest;
    try {
      body = (await req.json()) as ParseRequest;
    } catch {
      return jsonResponse({ error: 'Geçersiz JSON istek gövdesi.' }, 400, cors);
    }

    let pdfBytes: Uint8Array | null = null;
    let base64Data = body.pdfBase64?.trim() ?? '';

    if (base64Data.length > MAX_BASE64_LENGTH) {
      return jsonResponse({ error: 'PDF boyutu 15 MB üst sınırını aşıyor.' }, 413, cors);
    }

    if (!base64Data && body.storagePath) {
      if (body.storagePath.includes('..') || body.storagePath.startsWith('/')) {
        return jsonResponse({ error: 'Geçersiz dosya yolu.' }, 400, cors);
      }
      const { data: fileBlob, error: dlErr } = await userClient.storage
        .from('energy-documents')
        .download(body.storagePath);
      if (dlErr || !fileBlob) {
        return jsonResponse({ error: 'Storage üzerinden PDF indirilemedi.' }, 400, cors);
      }
      if (fileBlob.size > MAX_PDF_BYTES) {
        return jsonResponse({ error: 'PDF boyutu 15 MB üst sınırını aşıyor.' }, 413, cors);
      }
      pdfBytes = new Uint8Array(await fileBlob.arrayBuffer());
      base64Data = uint8ArrayToBase64(pdfBytes);
    } else if (base64Data) {
      pdfBytes = base64ToUint8Array(base64Data);
    }

    if (!pdfBytes || pdfBytes.length === 0) {
      return jsonResponse({ error: 'PDF verisi boş.' }, 400, cors);
    }
    if (pdfBytes.length > MAX_PDF_BYTES) {
      return jsonResponse({ error: 'PDF boyutu 15 MB üst sınırını aşıyor.' }, 413, cors);
    }
    if (!isPdfMagicBytes(pdfBytes)) {
      return jsonResponse({ error: 'Yalnızca geçerli PDF (%PDF-) dosyaları kabul edilir.' }, 400, cors);
    }

    const prompt =
      body.mode === 'budgets'
        ? buildBudgetsPrompt(body.targetYear ?? new Date().getFullYear())
        : buildInvoicesPrompt(body.onlyRegisteredMeters ?? true, body.registeredMeters ?? []);

    const fastMode = body.fastMode ?? true;
    const uploadedUri = pdfBytes.length > 1024 * 1024 ? await tryUploadBinary(pdfBytes, geminiApiKey) : null;
    const pdfPart = uploadedUri
      ? { fileData: { mimeType: 'application/pdf', fileUri: uploadedUri } }
      : { inlineData: { mimeType: 'application/pdf', data: base64Data } };

    let lastStatus = 502;
    for (const model of FALLBACK_MODELS) {
      const genConfig: Record<string, unknown> = {
        temperature: 0.0,
        responseMimeType: 'application/json',
        mediaResolution: fastMode ? 'MEDIA_RESOLUTION_LOW' : 'MEDIA_RESOLUTION_MEDIUM',
      };
      if (model.includes('gemini-2.5')) {
        genConfig.thinkingConfig = { thinkingBudget: 0 };
      }

      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': geminiApiKey,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }, pdfPart] }],
            generationConfig: genConfig,
          }),
        }
      );

      if (!resp.ok) {
        lastStatus = resp.status;
        console.error(`[parse-energy-document] ${model} failed with HTTP ${resp.status}`);
        continue;
      }

      const data = await resp.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text || typeof text !== 'string') {
        console.error(`[parse-energy-document] ${model} returned empty content`);
        continue;
      }

      const items = extractJsonArray(text);
      return jsonResponse({ items, modelUsed: model }, 200, cors);
    }

    return jsonResponse(
      { error: `PDF analiz servisi yanıt vermedi (kod: ${lastStatus}).` },
      502,
      cors
    );
  } catch (err) {
    console.error('[parse-energy-document] unhandled error:', err instanceof Error ? err.message : String(err));
    return jsonResponse(
      { error: 'PDF analiz işlemi sırasında beklenmeyen bir sunucu hatası oluştu.' },
      500,
      cors
    );
  }
});
