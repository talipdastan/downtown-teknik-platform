export type MeterHint = {
  name: string;
  meterNo?: string | null;
  contractNo?: string | null;
  eicCode?: string | null;
  tekilCode?: string | null;
  subscriberNo?: string | null;
};

export const ENERGY_DOC_FALLBACK_MODELS = [
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-flash-latest',
  'gemini-flash-lite-latest',
  'gemini-2.5-flash',
];

export const MAX_ENERGY_PDF_BYTES = 15 * 1024 * 1024;
export const MAX_ENERGY_PDF_BASE64_LENGTH =
  Math.ceil((MAX_ENERGY_PDF_BYTES * 4) / 3) + 1024;

export function isPdfMagicBytes(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  );
}

export function buildInvoicesPrompt(
  onlyRegistered: boolean,
  meters: MeterHint[]
): string {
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
      ? `\nÖNEMLİ FİLTRE KURALI:\nSadece aşağıdaki kayıtlı sayaçlardan birine eşleşen faturaları JSON dizisine ekle, harici faturaları atla:\n${filters.join('\n')}\n`
      : '';

  return `Sen bir AVM enerji fatura analiz uzmanısın. Ekteki PDF dosyasındaki elektrik, doğalgaz ve su faturalarını çıkar.
${filterInstruction}
Sadece geçerli bir JSON dizisi (array) döndür. Her eleman şu alanlara sahip olsun:
- "provider": string
- "utilityType": "electric" | "gas" | "water"
- "invoiceType": "normal" | "late_fee"
- "invoiceNo": string | null
- "invoiceDate": "YYYY-MM-DD" | null
- "year": integer
- "month": integer (1-12)
- "meterNo": string | null
- "contractNo": string | null
- "subscriberNo": string | null
- "eicCode": string | null
- "tekilCode": string | null
- "addressHint": string | null
- "consumption": number
- "amountTL": number
- "inductivePenaltyTL": number
- "capacitivePenaltyTL": number

Kurallar: Binlik ayırıcı noktayı kaldır, ondalık virgülü noktaya çevir. Markdown veya açıklama ekleme, sadece JSON array döndür.`;
}

export function buildBudgetsPrompt(targetYear: number): string {
  return `Sen bir AVM enerji bütçe analiz uzmanısın. Ekteki PDF dosyasındaki Elektrik, Doğalgaz ve Su için aylık bütçe ve/veya önceki yıl verilerini çıkar.
Sadece geçerli bir JSON dizisi (array) döndür. Her eleman şu alanlara sahip olsun:
- "utilityType": "electric" | "gas" | "water"
- "month": integer (1-12)
- "budgetConsumption": number (${targetYear} bütçe miktarı, yoksa 0)
- "budgetTL": number (${targetYear} bütçe tutarı TL, yoksa 0)
- "prevYearConsumption": number (önceki yıl tüketim, yoksa 0)
- "prevYearTL": number (önceki yıl tutar TL, yoksa 0)

Kurallar: Türkçe sayılarda binlik noktayı kaldır, ondalık virgülü noktaya çevir. Sadece JSON array döndür.`;
}

export function extractJsonArray(rawText: string): unknown[] {
  const cleaned = rawText
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start === -1 || end === -1 || end < start) return [];
  const parsed = JSON.parse(cleaned.slice(start, end + 1));
  return Array.isArray(parsed) ? parsed : [];
}
