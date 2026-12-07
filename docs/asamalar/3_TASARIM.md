# 3 — TASARIM (geriye dönük)

Ayrıntı: `ARCHITECTURE.md`, `DATABASE.md`, `MODULES.md`, `DEVELOPMENT.md`.

## Mimari
- Monorepo: `apps/web`, `apps/mobile`, `supabase/` (migrations, functions, tests), `scripts/`, `docs/`.
- Modüler yapı: her modül (energy, work_tracking, maintenance...) bağımsız; modüller arası doğrudan import yasak (mobil testle denetleniyor).
- Güvenlik: Row Level Security (RLS), Edge Function yetki kontrolü, özel Storage bucket'ları, `middleware.ts` ile rota koruma.
- Veritabanı: 34 sıralı migration (`supabase/migrations`). Son: `20261207000034_realtime_publication_tickets_work_orders.sql`.
- Gerçek zamanlı: Realtime + `useDebouncedRealtime` kancası.

## Tasarım kuralı
Veri şeması/RLS değişikliği yalnızca yeni migration dosyasıyla yapılır; eski migration düzenlenmez.

Durum: REVIEW_REQUIRED
