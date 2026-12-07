# Orkestra Şefi Proje Talimatları — GitHub Copilot

Bu depoda kökteki `AGENTS.md`, `AI_DEVELOPMENT_PROTOCOL.md` ve `PROJECT_STATUS.md` kurallarını uygula.
Değişmez sıra: **0 Altyapı (Git/GitHub/MCP) → 1 Planlama → 2 Analiz → 3 Tasarım → 4 Uygulama → 5 Test/Güvenlik → 6 Dağıtım → 7 Bakım**.

1. Önce `PROJECT_STATUS.md` ve `git status` kontrol et; yalnızca aktif aşamayı yap.
2. Aşama `0–3` onaylanmadan kod/migration yazma.
3. Aşama bitince `.md` çıktısını yaz, `git commit` + `git push` yap, `REVIEW_REQUIRED` olarak dur ve açık `ONAY: AŞAMA N` bekle.
4. Ajan kendi kendine `APPROVED` yazamaz. Test etmediğin işi test edilmiş gösterme. Gizli bilgileri koda koyma. Sade Türkçe kullan.
