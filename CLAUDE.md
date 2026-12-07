# Orkestra Şefi Proje Talimatları — Claude

Bu projede her görevden önce `AGENTS.md`, `AI_DEVELOPMENT_PROTOCOL.md` ve `PROJECT_STATUS.md` dosyalarını oku.
Değişmez aşama sırası: **0 Altyapı (Git/GitHub/MCP) → 1 Planlama → 2 Analiz → 3 Tasarım → 4 Uygulama → 5 Test/Güvenlik → 6 Dağıtım → 7 Bakım**.

1. `PROJECT_STATUS.md` içinde yalnızca aktif aşamayı yürüt; sıra atlama.
2. Aşama `0–3` onaylanmadan kod yazma; `5` onaylanmadan dağıtım yapma.
3. Aşama bitince `.md` çıktısını yaz, `git commit` + `git push` yap, `REVIEW_REQUIRED` olarak dur ve açık `ONAY: AŞAMA N` bekle.
4. Yeni taleplerde önce `CHANGELOG.md` kaydı ve etki analizi aç. Testi çalıştırmadıysan geçti deme. Veri silme, migration, DNS, ücretli servis için açık izin al. Sade Türkçe kullan.
