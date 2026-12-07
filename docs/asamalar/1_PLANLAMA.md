# 1 — PLANLAMA (geriye dönük)

## Özet
- Proje: AVM Tech Platform — alışveriş merkezi teknik operasyon yönetimi.
- Problem: Arıza/iş emri, enerji sayaç/fatura, bakım, vardiya devri, malzeme talebi, sözleşmeler dağınık/Firebase üzerindeydi.
- Amaç: Tek, modüler platform; Firebase'den Supabase'e geçiş.
- Kullanıcılar: teknik personel, vardiya amirleri, yöneticiler, admin.
- Platformlar: Web (dashboard) + Android mobil.

## Kapsam (koddan tespit edilen modüller)
Dahil: work-tracking (arıza, iş emri, rapor), energy (sayaç, okuma, fatura, bütçe, PDF ayrıştırma), maintenance (bakım matrisi), shifts (vardiya, devir), inventory (malzeme talebi), contracts, admin (kullanıcı, tanımlar, ekipman, modüller).
Hariç: iOS yayını, masaüstü uygulaması (karar bekliyor).

## Teknoloji (seçilmiş)
| Katman | Seçim |
|---|---|
| Web | Next.js + React + Tailwind + TanStack Query |
| Mobil | Flutter |
| Backend | Supabase (Postgres, RLS, Storage, Edge Functions) |
| Yapay zekâ | Gemini (fatura PDF ayrıştırma) |
| Bildirim | FCM (Edge Function) |

## Başarı ölçütleri (öneri — onay gerekir)
| Ölçüt | Hedef | Doğrulama |
|---|---|---|
| Yetkisiz veri erişimi | 0 | RLS SQL testleri |
| Otomatik testler | Hepsi geçer | `npm test`, `flutter test` |
| Veri kaybı | 0 | Yedek + geri yükleme denemesi |

## Riskler
Tek geliştirici/yapay zekâ bağımlılığı; yedek kanıtı yok; sürüm tutarsızlığı.

## Açık kararlar
iOS gerekli mi? Hosting nerede (bkz. `scripts/deploy_server.mjs`)? Veri saklama süresi?

Durum: REVIEW_REQUIRED
