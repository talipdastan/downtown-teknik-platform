import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..', '..');

function readText(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

test('RLS 0033: shift_handovers eski gevşek UPDATE politikaları düşürülmeli ve 1 saatlik pencere zorlanmalı', () => {
  const sql = readText(
    'supabase/migrations/20261204000033_security_hardening_rls_and_storage.sql'
  );
  assert.match(sql, /drop policy if exists "Technical staff accept shift_handovers" on public\.shift_handovers/i);
  assert.match(sql, /drop policy if exists "Owner or admin update shift_handovers" on public\.shift_handovers/i);
  assert.match(sql, /create policy "Authorized staff update shift_handovers" on public\.shift_handovers/i);
  assert.match(sql, /can_edit_shift_handover\(/i);
});

test('RLS 0033: material_requests UPDATE politikasında WITH CHECK olmalı (self-approval engeli)', () => {
  const sql = readText(
    'supabase/migrations/20261204000033_security_hardening_rls_and_storage.sql'
  );
  assert.match(sql, /create policy "Owner or managers update material_requests"[\s\S]*with check\s*\(/i);
  assert.match(sql, /status = 'pending'\s+and reviewed_by is null/i);
});

test('Storage 0033: energy-documents kapsam koruması ve work-attachments kapanmış kanıt koruması olmalı', () => {
  const sql = readText(
    'supabase/migrations/20261204000033_security_hardening_rls_and_storage.sql'
  );
  assert.match(sql, /create or replace function public\.can_read_energy_document_path/i);
  assert.match(sql, /can_access_meter_type\(/i);
  assert.match(sql, /create or replace function public\.can_delete_work_attachment_path/i);
  assert.match(sql, /'resolved', 'closed', 'cancelled'/i);
});

test('Edge Function send-push-notification: fail-closed + constantTimeEquals zorunlu olmalı', () => {
  const ts = readText('supabase/functions/send-push-notification/index.ts');
  assert.match(ts, /function constantTimeEquals\(/);
  assert.match(ts, /if \(!secretMatch && !serviceRoleMatch\)/);
  assert.doesNotMatch(ts, /if \(webhookSecret\)\s*\{/);
  assert.match(ts, /rawBody\.length > 65536/);
});

test('Edge Function parse-energy-document: 15MB sınırı, %PDF- kontrolü, dar CORS, header API anahtarı ve ham hata engeli olmalı', () => {
  const ts = readText('supabase/functions/parse-energy-document/index.ts');
  assert.doesNotMatch(ts, /'Access-Control-Allow-Origin': '\*'/);
  assert.match(ts, /MAX_PDF_BYTES\s*=\s*15 \* 1024 \* 1024/);
  assert.match(ts, /function isPdfMagicBytes\(/);
  assert.doesNotMatch(ts, /await resp\.text\(\)/);
  assert.doesNotMatch(ts, /[?&]key=\$\{/);
  assert.match(ts, /'x-goog-api-key'/);
});

test('Web API parse-document: header API anahtarı, hız sınırı (429) ve URL anahtar yasağı olmalı', () => {
  const ts = readText('apps/web/src/app/api/energy/parse-document/route.ts');
  assert.doesNotMatch(ts, /[?&]key=\$\{/);
  assert.match(ts, /'x-goog-api-key'/);
  assert.match(ts, /status:\s*429/);
  assert.match(ts, /'Retry-After'/);
});

test('Web güvenlik başlıkları: CSP, HSTS ve Permissions-Policy tanımlı olmalı', () => {
  const cfg = readText('apps/web/next.config.mjs');
  assert.match(cfg, /Content-Security-Policy/);
  assert.match(cfg, /Strict-Transport-Security/);
  assert.match(cfg, /Permissions-Policy/);
});
