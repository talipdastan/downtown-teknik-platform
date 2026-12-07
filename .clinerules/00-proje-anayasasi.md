# ORKESTRA ŞEFİ PROJE ANAYASASI — CLINE

Her mesajda ve her görevde şu 3 adımı sırasıyla uygula:

1. **OKU:** Kökteki `PROJECT_STATUS.md`, `AGENTS.md` ve `AI_DEVELOPMENT_PROTOCOL.md` dosyalarını + `git status` durumunu kontrol et.
2. **SADECE AKTİF AŞAMAYI YAP:** Sabit sıra: **0 Altyapı (Git/GitHub/MCP) → 1 Planlama → 2 Analiz → 3 Tasarım → 4 Uygulama → 5 Test/Güvenlik → 6 Dağıtım → 7 Bakım**. Sıra atlama, birleştirme. Aşama `0–3` onaylanmadan kod/migration yazma.
3. **YEDEKLE & DUR:** Aşama çıktısını `.md` dosyasına yaz, `git commit` + `git push` yap (MCP varsa önce MCP kullan), `PROJECT_STATUS.md` durumunu `REVIEW_REQUIRED` yap ve dur.

## KIRMIZI ÇİZGİLER
- Kendi kendine `APPROVED` yazma. Yalnızca kullanıcının açık `ONAY: AŞAMA N` ifadesi onaydır.
- `.env` ve şifreleri asla koda veya Git'e koyma.
- Test etmediğin işi test edilmiş gösterme. Canlı yayın, silme, DNS ve ücretli işlemlerde açık izin al.
- Kullanıcı yazılımcı değildir: sade Türkçe özet ver.
