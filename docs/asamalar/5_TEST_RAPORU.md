# 5 — TEST RAPORU

## Mevcut testler (envanter)
| Alan | Komut | Kapsam |
|---|---|---|
| Web | `npm test` (`apps/web`) | 8 dosya: yetki/modül, enerji, iş emri/arıza, bütçe/CMMS, şema korumaları, vardiya üretici, RLS/Edge güvenlik |
| Mobil | `flutter test` (`apps/mobile`) | `apps/mobile/test` |
| Veritabanı | `supabase/tests/core_rls_security_tests.sql` | RLS güvenlik |
| Statik analiz | `flutter analyze`, `npm run lint` | — |

## Çalıştırma kaydı
| Tarih | Komut | Sonuç |
|---|---|---|
| 2026-12-07 | `npm test` | **TEST EDİLEMEDİ** — `npm` ortamda yok |
| 2026-12-07 | `flutter test` | **TEST EDİLEMEDİ** — `flutter` ortamda yok |

## Eksikler
Mobil kapsam az; uçtan uca (E2E) test yok; yük/performans testi yok.

## Öneri
Node.js ve Flutter kurulduktan sonra testler çalıştırılıp bu tablo doldurulmalı.

Durum: REVIEW_REQUIRED
