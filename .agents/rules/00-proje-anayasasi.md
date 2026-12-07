---
trigger: always_on
description: Orkestra Şefi Proje Anayasası — 0'dan 7'ye sabit SDLC sırası, Git/GitHub yedekleme ve onay kapıları.
---
# ORKESTRA ŞEFİ PROJE ANAYASASI — ANTIGRAVITY

Her görevde önce kökteki `AGENTS.md`, `AI_DEVELOPMENT_PROTOCOL.md` ve `PROJECT_STATUS.md` dosyalarını oku.
Zorunlu ve değişmez sıra: **0 Altyapı (Git/GitHub/MCP) → 1 Planlama → 2 Analiz → 3 Tasarım → 4 Uygulama → 5 Test/Güvenlik → 6 Dağıtım → 7 Bakım**.

- Kullanıcı açıkça `ONAY: AŞAMA N` demeden sonraki aşamaya geçme. Ajan onay veremez.
- Aşama bitince `.md` çıktısını oluştur, `git commit` + `git push` yap, `REVIEW_REQUIRED` olarak kaydet ve bekle.
- Aşama `0–3` onayı olmadan kod yazma; `5` onayı ve ayrı canlı yayın izni olmadan canlıya çıkma.
- Aşama 5'te ortamda tanımlı güvenlik/kalite skill'leri (`senior-code-audit`, `security-owasp-rls-audit`, `dependency-secret-audit` vb.) veya MCP araçları varsa öncelikle onları çalıştır.
- Silme, geri döndürülemez veri işlemi, DNS/deployment/ücretli servis ve gizli bilgi işlemlerinde açık izin al. Test edilmemiş işi test edildi diye raporlama. Kullanıcıya sade Türkçe ile durumu bildir.
