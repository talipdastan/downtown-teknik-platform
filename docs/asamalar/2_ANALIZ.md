# 2 — ANALİZ (geriye dönük)

Ayrıntılı kaynaklar: `PERMISSIONS.md` (roller/izinler), `MODULES.md` (modüller), `IS_ISTEK_KULLANIM_KILAVUZU.md`.

## Gereksinimler (koddan çıkarılan, kabul kriteri önerisi ile)
| ID | Gereksinim | Kabul kriteri |
|---|---|---|
| REQ-001 | Kullanıcı kaydı admin onayına kadar beklemede kalır (`/pending`) | Onaysız kullanıcı panele giremez |
| REQ-002 | Rol/modül bazlı yetki | Yetkisiz rota yönlendirir, API reddeder |
| REQ-003 | Arıza kaydı ve iş emri akışı | Durum geçişleri kayıt altında |
| REQ-004 | Enerji sayaç okuma, fatura, bütçe | Vardiyadayken okuma koruması çalışır |
| REQ-005 | Fatura PDF'inden otomatik veri çıkarma | Kullanıcı sonucu onaylar, hata anlaşılır |
| REQ-006 | Vardiya devri, okundu bilgisi, 1 saat düzenleme penceresi | Süre sonrası düzenleme reddedilir |
| REQ-007 | Malzeme talebi, sipariş Excel çıktısı | Tam sayı miktar, çok satırlı talep |
| REQ-008 | Şube bazlı veri izolasyonu | Başka şube verisi okunamaz (RLS) |
| REQ-009 | Push bildirim | Yetkili kullanıcıya gider |
| REQ-010 | Dosya erişimi özel (Storage) | Başkasının dosyası okunamaz |

## Uç durumlar
Bağlantı kesilmesi, boş veri, yetkisiz erişim, çift kayıt, vardiya dışı okuma — `apps/web/tests` ve `supabase/tests` içinde kısmen kapsanıyor.

## Açık sorular
Roller tablosunun güncelliği (`PERMISSIONS.md` v0.x mi?), veri saklama süresi, KVKK kapsamı.

Durum: REVIEW_REQUIRED
