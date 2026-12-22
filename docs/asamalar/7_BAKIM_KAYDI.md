# 7 — BAKIM KAYDI

## Talep kayıtları
| Tarih | Talep | Tür | Durum |
|---|---|---|---|
| 2026-12-07 | Proje, yönetim protokolüne göre düzenlendi | Süreç | Tamamlandı (onay bekliyor) |
| 2026-12-07 | Güvenlik ve kalite denetimi (Aşama 1–3): güvenlik başlıkları (CSP/HSTS/Permissions-Policy), Gemini API anahtarının URL'den `x-goog-api-key` başlığına taşınması, `/api/energy/parse-document` hız sınırı (429) ve model önbelleği, Edge Function dar CORS, web sürüm uyumu (`1.3.14`), güvenlik guard testleri | Güvenlik / Kalite | Uygulandı (`npm test` ortam eksikliği nedeniyle `TEST EDİLEMEDİ`; DB migration ayrı onay bekliyor) |
| 2026-12-09 | Web Enerji Takip – Genel Bakış ekranında ay/yıl seçildiğinde trend grafiği, anomali kartı, son okuma ve reaktif ceza uyarılarının sabit son 30 gün yerine seçili aya göre filtrelenmesi (`apps/web/src/features/energy/queries.ts`, `apps/web/src/app/(dashboard)/energy/page.tsx`) | Hata Düzeltme | Uygulandı |
| 2026-12-09 | `CHG-001`: Linux sunucuda her gece 00:00'da otomatik Supabase PostgreSQL 17 veritabanı yedeği ve 30 günlük rotasyon betiği (`scripts/backup_supabase_db.sh`, `scripts/backup.env.example`, `docs/SUNUCU_YEDEKLEME_KILAVUZU.md`) | Operasyon / Yedekleme | Betik ve kılavuz hazır; sunucu kurulumu için kullanıcı izni bekleniyor |
| 2026-12-10 | `CHG-002`: Mobil "Bana Atanan İşler" ve "İş Emri Detayı" ekranlarında "Diğer" (serbest metin) mahal/kategori ile açılan iş emirlerinde Lokasyon/Mahal alanının boş (`-`) görünmesi hatası giderildi (`data_providers.dart`, `extra_models.dart`, `work_order_view_test.dart`) | Hata Düzeltme | Uygulandı ve birim testi geçti (`flutter analyze` + `flutter test`) |
| 2026-12-22 | `CHG-003`: Web Vardiya Listesi (`ShiftRosterPlanner.tsx`) ekranında "Gece Nöbetçi" satırına gün bazlı (ve haftanın kalan günlerine Pazar dahil uygulanabilen) manuel nöbetçi seçme/düzenleme ve temizleme modalı eklendi | Özellik / İyileştirme | Uygulandı |

## Bakım iş listesi (öncelik sırasıyla)
1. Node.js + Flutter kurup tüm testleri çalıştırmak, sonucu `5_TEST_RAPORU.md`'ye yazmak.
2. ~~Web sürüm numarasını (`1.0.0`) mobille uyumlu hâle getirmek.~~ (2026-12-07: `1.3.14` olarak eşitlendi, `health` ucu `package.json`'dan okuyor)
3. Veritabanı güvenlik migration'ı (S-01/S-02/S-03: parola uzunluğu + kayıt/giriş RPC sertleştirme) — kullanıcı izni sonrası.
4. Supabase otomatik yedek + geri yükleme denemesi.
5. `.env.local`, `dart_defines.json`, `backups/` için güvenli ayrı yedek.
6. Projeyi kalıcı klasöre taşımak.
7. `PERMISSIONS.md`, `MODULES.md`, `DATABASE.md` içeriklerini güncel kodla karşılaştırmak.
8. Mobil test kapsamını artırmak.
