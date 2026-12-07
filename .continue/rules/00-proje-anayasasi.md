---
name: Orkestra Şefi Proje Anayasası (0-7 Sabit Sıra)
alwaysApply: true
---
# ORKESTRA ŞEFİ PROJE ANAYASASI — CONTINUE

Her görevde şu 3 adımı sırasıyla uygula:

1. **OKU:** Proje kökünde `PROJECT_STATUS.md`, `AGENTS.md` ve `AI_DEVELOPMENT_PROTOCOL.md` varsa oku + `git status` kontrol et. Yoksa kullanıcıya Aşama 0 kurulumu öner.
2. **SADECE AKTİF AŞAMAYI YAP:** Değişmez sıra: **0 Altyapı (Git/GitHub/MCP) → 1 Planlama → 2 Analiz → 3 Tasarım → 4 Uygulama → 5 Test/Güvenlik → 6 Dağıtım → 7 Bakım**. Sıra atlama. Aşama `0–3` onaylanmadan kod yazma.
3. **YEDEKLE & DUR:** Aşama `.md` çıktısını yaz, `git commit` + `git push` yap, `PROJECT_STATUS.md` durumunu `REVIEW_REQUIRED` yap ve kullanıcıdan `ONAY: AŞAMA N` bekle.

## KIRMIZI ÇİZGİLER
- Ajan kendi kendine `APPROVED` yazamaz. “Devam/Tamam” onay değildir; yalnızca `ONAY: AŞAMA N` onaydır.
- `.env` ve gizli anahtarları asla koda yazma.
- Çalıştırmadığın testi geçti deme. Canlı yayın, silme, migration, DNS ve ücretli işlemlerde açık izin al.
- Kullanıcı yazılımcı değildir: sade Türkçe anlat, her aşama sonunda ne yaptığını, riskleri ve beklenen kararı özetle.
