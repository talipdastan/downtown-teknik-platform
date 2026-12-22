# PROJE DURUMU — TEK DOĞRU KAYIT

> Aşama onayları yalnızca proje sahibi tarafından verilir. Yapay zekâ kendi kendine `APPROVED` yazamaz.

## Proje bilgileri
- Proje adı: AVM Tech Platform (Downtown Teknik Platform)
- Proje sahibi: Talip Daştan
- Platformlar: Web (Next.js 16 / React 19), Mobil (Flutter, Android), Backend (Supabase: Postgres + RLS + Edge Functions)
- Depo: https://github.com/talipdastan/downtown-teknik-platform (özel)
- Başlangıç: 2026-11-19 (ilk Firestore dışa aktarımı)
- Aktif sürüm: Mobil `1.3.14+22` · Web paketi `1.0.0` (sürüm numarası geride, bkz. riskler)

## Genel durum
- **Aktif aşama:** 7 — Bakım
- **Aşama durumu:** `IN_PROGRESS`
- **Son onaylanan aşama:** 6 — Dağıtım (Aşama 0–6 geriye dönük onaylandı)
- **Son kullanıcı onayı:** 2026-12-22 — `ONAY: GERİYE DÖNÜK`
- **Son güncelleme:** 2026-12-22
- **Bir sonraki izinli iş:** Bakım aşamasında (Aşama 7) yeni talep/hata kayıtlarının etki analiziyle yönetilmesi

## Aşama kayıtları
Not: Proje protokol kurulmadan önce geliştirildi. Belgeler gerçek koddan geriye dönük yazıldı.

| No | Aşama | Durum | Kullanıcı onayı | Belge |
|---|---|---|---|---|
| 0 | Altyapı | APPROVED | Onaylandı (2026-12-22) | `docs/asamalar/0_ALTYAPI_RAPORU.md` |
| 1 | Planlama | APPROVED | Onaylandı (2026-12-22) | `docs/asamalar/1_PLANLAMA.md` (+ `docs/arsiv/p_ana_plan.md`) |
| 2 | Analiz | APPROVED | Onaylandı (2026-12-22) | `docs/asamalar/2_ANALIZ.md` (+ `PERMISSIONS.md`, `MODULES.md`) |
| 3 | Tasarım | APPROVED | Onaylandı (2026-12-22) | `docs/asamalar/3_TASARIM.md` (+ `ARCHITECTURE.md`, `DATABASE.md`) |
| 4 | Uygulama | APPROVED | Onaylandı (2026-12-22) | `docs/asamalar/4_UYGULAMA_KAYDI.md` (+ `CHANGELOG.md`) |
| 5 | Test | APPROVED | Onaylandı (2026-12-22) | `docs/asamalar/5_TEST_RAPORU.md` |
| 6 | Dağıtım | APPROVED | Onaylandı (2026-12-22) | `docs/asamalar/6_KULLANIM_KILAVUZU.md` |
| 7 | Bakım | IN_PROGRESS | — | `docs/asamalar/7_BAKIM_KAYDI.md` |

## Onay kayıtları
| Tarih | Aşama | Kullanıcının açık ifadesi | Not |
|---|---|---|---|
| 2026-12-22 | Aşama 0–6 | `ONAY: GERİYE DÖNÜK` | Geriye dönük aşama belgeleri proje sahibi tarafından onaylandı |

## Açık riskler ve engeller
1. Bu ortamda `npm` ve `flutter` kurulu değil; testler bu oturumda çalıştırılamadı (`TEST EDİLEMEDİ`).
2. Web paket sürümü `1.0.0`, mobil `1.3.14`; sürüm numaraları tutarsız.
3. Proje geçici `.gemini\antigravity\scratch` klasöründe; kalıcı klasöre taşınmalı.
4. Veritabanı yedeği/geri yükleme denemesi kanıtlanmadı.
5. Gizli dosyalar (`.env.local`, `dart_defines.json`, `backups/`) yalnızca yerel; güvenli ayrı yedek gerekli.
6. Mobil test kapsamı sınırlı; web tarafında 8 test dosyası var.

## Sonraki işlem kuralı
Ajan aktif aşama dışında işlem yapamaz. Aşama bitince `git commit` + `git push`, durum `REVIEW_REQUIRED`. Kullanıcı `ONAY: AŞAMA N` yazarsa onay kaydı eklenir. Yayın için ayrıca açık izin gerekir.
