import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import {
  buildBudgetsPrompt,
  buildInvoicesPrompt,
  ENERGY_DOC_FALLBACK_MODELS,
  extractJsonArray,
  isPdfMagicBytes,
  MAX_ENERGY_PDF_BASE64_LENGTH,
  MAX_ENERGY_PDF_BYTES,
} from '@/core/utils/energy-document-parser';

async function discoverAvailableModels(apiKey: string): Promise<string[]> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    );
    if (!res.ok) return [];
    const data = await res.json();
    const rawModels = Array.isArray(data?.models)
      ? (data.models as Array<{ name?: string; supportedGenerationMethods?: string[] }>)
      : [];

    const candidates = rawModels
      .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
      .map((m) => String(m.name ?? '').replace(/^models\//, ''))
      .filter(
        (name) =>
          name.startsWith('gemini-') &&
          !name.includes('tts') &&
          !name.includes('image') &&
          !name.includes('audio') &&
          !name.includes('embedding') &&
          !name.includes('robotics')
      );

    candidates.sort((a, b) => {
      const aFlash = a.includes('flash') ? 0 : 1;
      const bFlash = b.includes('flash') ? 0 : 1;
      if (aFlash !== bFlash) return aFlash - bFlash;
      return b.localeCompare(a);
    });

    return candidates;
  } catch {
    return [];
  }
}

function isInvalidApiKeyError(status: number, errText: string): boolean {
  if (status === 401 || status === 403) return true;
  if (status === 400) {
    return /API_KEY_INVALID|API key not valid/i.test(errText);
  }
  return false;
}

async function generateWithModel(
  model: string,
  apiKey: string,
  prompt: string,
  pdfBase64: string
): Promise<
  | { ok: true; items: unknown[]; modelUsed: string }
  | { ok: false; fatalStatus?: number; errorText: string }
> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inline_data: { mime_type: 'application/pdf', data: pdfBase64 } },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    console.error(`[api/energy/parse-document] ${model} failed HTTP ${res.status}`);
    if (isInvalidApiKeyError(res.status, errText)) {
      return {
        ok: false,
        fatalStatus: res.status,
        errorText: `Gemini API anahtarı geçersiz veya yetkisiz (${res.status}).`,
      };
    }
    return {
      ok: false,
      errorText: `PDF analiz servisi geçici hata döndürdü (HTTP ${res.status}).`,
    };
  }

  const json = await res.json();
  const text =
    json?.candidates?.[0]?.content?.parts
      ?.map((p: { text?: string }) => p.text ?? '')
      .join('\n') ?? '[]';

  const items = extractJsonArray(text);
  return { ok: true, items, modelUsed: model };
}

export async function POST(req: NextRequest) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!supabaseUrl || !supabaseAnonKey) {
      return NextResponse.json(
        { error: 'Sunucu Supabase yapılandırması eksik.' },
        { status: 500 }
      );
    }

    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          return req.cookies.getAll();
        },
        setAll() {},
      },
    });
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json(
        { error: 'Bu işlem için oturum açmanız gerekiyor.' },
        { status: 401 }
      );
    }

    // Enerji yönetim yetkisi kontrolü (Edge Function ile birebir tutarlı)
    const { data: canManage, error: permErr } = await supabase.rpc(
      'has_module_permission',
      {
        p_module: 'energy',
        p_permission: 'manage',
      }
    );
    if (permErr || canManage !== true) {
      return NextResponse.json(
        { error: 'Erişim engellendi: Enerji yönetim yetkiniz yok.' },
        { status: 403 }
      );
    }

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { error: 'Geçersiz JSON istek gövdesi.' },
        { status: 400 }
      );
    }

    const headerKey = req.headers.get('x-gemini-api-key')?.trim();
    const apiKey = process.env.GEMINI_API_KEY?.trim() || headerKey;

    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            'Gemini API anahtarı tanımlı değil. Lütfen sayfadaki "Gemini API Ayarı" bölümüne anahtarınızı girin veya apps/web/.env.local dosyasına GEMINI_API_KEY ekleyin.',
        },
        { status: 400 }
      );
    }

    const pdfBase64 = String(body.pdfBase64 || body.fileBase64 || '').trim();
    if (!pdfBase64) {
      return NextResponse.json(
        { error: 'PDF dosya içeriği bulunamadı.' },
        { status: 400 }
      );
    }
    if (pdfBase64.length > MAX_ENERGY_PDF_BASE64_LENGTH) {
      return NextResponse.json(
        { error: 'PDF boyutu 15 MB üst sınırını aşıyor.' },
        { status: 413 }
      );
    }

    const pdfBytes = Buffer.from(pdfBase64, 'base64');
    if (pdfBytes.length === 0 || pdfBytes.length > MAX_ENERGY_PDF_BYTES) {
      return NextResponse.json(
        { error: 'PDF boyutu geçersiz veya 15 MB üst sınırını aşıyor.' },
        { status: 413 }
      );
    }
    if (!isPdfMagicBytes(pdfBytes)) {
      return NextResponse.json(
        { error: 'Yalnızca geçerli PDF (%PDF-) dosyaları kabul edilir.' },
        { status: 400 }
      );
    }

    const mode = body.mode === 'budgets' ? 'budgets' : 'invoices';
    const targetYear =
      Number(body.targetYear || body.year) || new Date().getFullYear();
    const prompt =
      mode === 'budgets'
        ? buildBudgetsPrompt(targetYear)
        : buildInvoicesPrompt(
            Boolean(body.onlyRegisteredMeters),
            Array.isArray(body.registeredMeters) ? body.registeredMeters : []
          );

    let lastErr = 'Gemini API yanıt vermedi.';
    const tried = new Set<string>();

    for (const model of ENERGY_DOC_FALLBACK_MODELS) {
      tried.add(model);
      const attempt = await generateWithModel(model, apiKey, prompt, pdfBase64);
      if (attempt.ok) {
        return NextResponse.json({
          items: attempt.items,
          modelUsed: attempt.modelUsed,
        });
      }
      if (attempt.fatalStatus) {
        return NextResponse.json(
          { error: attempt.errorText },
          { status: attempt.fatalStatus }
        );
      }
      lastErr = attempt.errorText;
    }

    const discovered = await discoverAvailableModels(apiKey);
    for (const model of discovered) {
      if (tried.has(model)) continue;
      tried.add(model);
      const attempt = await generateWithModel(model, apiKey, prompt, pdfBase64);
      if (attempt.ok) {
        return NextResponse.json({
          items: attempt.items,
          modelUsed: attempt.modelUsed,
        });
      }
      if (attempt.fatalStatus) {
        return NextResponse.json(
          { error: attempt.errorText },
          { status: attempt.fatalStatus }
        );
      }
      lastErr = attempt.errorText;
    }

    return NextResponse.json({ error: lastErr }, { status: 502 });
  } catch (err) {
    console.error(
      '[api/energy/parse-document] unhandled error:',
      err instanceof Error ? err.message : String(err)
    );
    return NextResponse.json(
      { error: 'PDF analiz sırasında beklenmeyen bir sunucu hatası oluştu.' },
      { status: 500 }
    );
  }
}
