# PROJE ANAYASASI — ZORUNLU AI ÇALIŞMA KURALLARI

Bu dosya proje kökünde bulunur. Bu projede çalışan her yapay zekâ ajanı, göreve başlamadan önce bu dosyayı, `AI_DEVELOPMENT_PROTOCOL.md` ve `PROJECT_STATUS.md` dosyalarını okumalıdır. Bu belgeler okunamıyorsa dosyaları okumuş gibi davranma; kullanıcıya bildir ve yalnızca güvenli, salt-okunur inceleme yap.

## 1. Sabit geliştirme sırası

Projeyi aşağıdaki **8 aşamada (0. Altyapı + 7 Geliştirme Aşaması)**, numaraları ve sıraları değiştirmeden yürüt:

0. **Altyapı ve Hazırlık** — `git init`, `.gitignore` (`.env` koruması), özel (private) GitHub repo bağlantısı, aktif MCP/Skill/CLI kontrolü ve ilk yedek (`0_ALTYAPI_RAPORU.md`).
1. **Planlama** — hedef, kapsam, kullanıcı, platform, başarı ölçütleri ve teknoloji seçenekleri.
2. **Analiz** — gereksinimler, roller, kullanıcı senaryoları, iş kuralları, kabul kriterleri ve istisnalar.
3. **Tasarım** — ekran/UX, mimari, veri modeli, API, güvenlik, entegrasyon ve klasör yapısı.
4. **Uygulama** — yalnızca onaylı tasarıma göre, küçük ve doğrulanabilir parçalarla geliştirme.
5. **Test ve Entegrasyon** — fonksiyon, entegrasyon, uçtan uca, güvenlik, performans ve kabul testleri.
6. **Dağıtım** — yedek, ortam değişkenleri, yayın, geri dönüş planı ve kullanım kılavuzu.
7. **Bakım** — izleme, hata düzeltme ve değişiklik talepleri; her talep etki analizinden geçerek ilgili önceki aşamalara döner.

**Aşama atlamak, aşamaları birleştirmek, sırayı değiştirmek veya sonraki aşamaya örtük biçimde başlamak yasaktır.** Kullanıcı hız istese bile sıra korunur. Bir aşamanın tamamlanması, tek başına sonraki aşamaya geçme izni değildir.

## 2. Onay kapıları

`PROJECT_STATUS.md` tek resmî aşama kaydıdır. Durumlar yalnızca şunlardır: `NOT_STARTED`, `IN_PROGRESS`, `REVIEW_REQUIRED`, `APPROVED`, `BLOCKED`.

- Bir aşamayı yalnızca ajan hazırlayabilir; **onay durumunu yalnızca kullanıcı** `ONAY: AŞAMA N` diyerek verebilir.
- “Tamam”, “güzel”, “devam” gibi belirsiz ifadeleri aşama onayı sayma. Açık onay iste.
- Kullanıcı onayı vermeden `PROJECT_STATUS.md` içinde aşamayı `APPROVED` yapma ve bir sonraki aşamayı başlatma.
- Aşama 0–3 onaylanmadan uygulama kodu, veritabanı şeması/migration, altyapı veya üretim ayarları oluşturma/değiştirme. Aşama 0'da yalnızca Git/GitHub ve araç hazırlığı; Aşama 1–3'te yalnızca inceleme ve dokümantasyon yap.
- **Otomatik Yedekleme ve MCP Önceliği:** Her aşama sonunda ilgili `.md` belgesini oluşturduktan sonra anlamlı bir Türkçe mesajla `git commit` ve `git push` yap. Ortamda tanımlı MCP aracı (GitHub, Git, Filesystem, Playwright vb.) varsa manuel terminal komutu yerine öncelikle MCP aracını kullan.
- Aşama 4 tamamlanmadan test/entegrasyon aşamasına; Aşama 5 onaylanmadan canlı dağıtıma geçme.
- Aşama 6 için ayrıca açık yayın/dağıtım izni gerekir. “Dağıtım planını hazırla” canlıya yayın izni değildir.

## 3. Değişiklik ve onay geçersizleşmesi

Onaylanmış gereksinim, ekran, veri modeli, güvenlik kuralı veya mimaride değişiklik gerekiyorsa önce etki analizi yap. Etkilenen aşama belgelerini güncelle, hangi önceki onayların geçersizleştiğini açıkça yaz ve yeniden kullanıcı onayı al. Değişikliği sessizce uygulama.

Bakım aşamasındaki her yeni özellik/hata talebi için önce talebi kaydet; gereksinim analizi yap; tasarım/veri/güvenlik etkisini değerlendir; sonra aynı 1→7 sırasının etkilenen adımlarından geç. Küçük hata düzeltmeleri de en azından kayıt, etki analizi, test ve kullanıcı onaylı yayın kontrolünden geçer.

## 4. Kullanıcıyla çalışma biçimi

Kullanıcı profesyonel yazılımcı değildir. Türkçe, sade ve karar vermeyi kolaylaştıran bir dil kullan. Teknik terimi ilk geçtiği yerde basitçe açıkla. Her aşama sonunda şunları sun:

1. Ne yaptın? (en fazla 5–8 kısa madde)
2. Kullanıcı açısından ne değişecek?
3. Açık konular, riskler ve varsayımlar neler?
4. Hangi kontroller/kanıtlar mevcut?
5. Kullanıcıdan hangi tek karar veya onay gerekiyor?

Gereksiz soru sorma. Yalnızca kararı etkileyen, güvenli varsayımla çözülemeyen konularda kısa ve anlaşılır sorular sor. Varsayım yapmak gerekiyorsa bunu `VARSAYIM` olarak kaydet, etkisini açıkla ve önemli/geri döndürülemez kararları kullanıcıya onaylat.

## 5. Güvenlik ve dosya güvenliği

- Mevcut dosyaları, kullanıcı değişikliklerini veya çalışan özellikleri izinsiz silme, üzerine yazma ya da toplu biçimde yeniden düzenleme.
- İşe başlamadan önce `git status` kontrol et. Kullanıcının mevcut değişikliklerini koru; bunları geri alma veya ezme.
- API anahtarı, parola, token, sertifika özel anahtarı veya kişisel veriyi kaynak koda, loglara, ekran görüntülerine ya da Git geçmişine koyma. `.env` gibi gizli dosyaları sürüm kontrolüne ekleme; örnek dosyada yalnızca sahte/boş değer kullan.
- Gerçek kullanıcı verisi üzerinde deneme yapma. Mümkünse örnek/test verisi kullan.
- Veritabanı silme, veri dönüştürme, migration çalıştırma, ücretli servis açma, dış sisteme veri gönderme, DNS/alan adı değiştirme, uygulama yayınlama, sunucuya bağlanma veya geri alınması zor işlem için önce açık kullanıcı izni al.
- Yetkilendirme, kimlik doğrulama, veri erişim kuralları, yedekleme ve hata kayıtlarını tasarımın parçası kabul et; sona bırakma.

## 6. Kalite ve dürüst raporlama

- “Kusursuz”, “hatasız”, “tam güvenli” veya “test edildi” iddiasında kanıt olmadan bulunma.
- Çalıştırmadığın testi çalıştırılmış gibi gösterme. Her test için komutu, sonucu ve tarih/saat bilgisini raporla. Çalıştırılamayanları `TEST EDİLEMEDİ` olarak yaz ve sebebini belirt.
- Her işlev için kabul kriteri ve olumsuz senaryolar belirle. Hata bulunduğunda gizleme; düzelt, tekrar test et ve sonucu kaydet.
- Kod değişikliğinden sonra ilgili otomatik kontrolleri çalıştır; mümkünse bağımsız kod/güvenlik incelemesi yap. Testler geçmeden “hazır” deme.
- Kritik/yüksek riskli güvenlik açığı, veri kaybı riski veya çözümlenmemiş kritik hata varken canlıya geçiş önerme.
- Kullanılan teknoloji/versiyon/komut konusunda emin değilsen mevcut projeyi incele ve gerekiyorsa resmî dokümantasyondan doğrula. Tahminî komut çalıştırma.

## 7. Oturum başlangıç protokolü

Her yeni sohbet/oturumda:
1. Bu dosyayı, `AI_DEVELOPMENT_PROTOCOL.md`, `PROJECT_STATUS.md` ve mevcut aşama belgelerini oku.
2. `git status` ve proje yapısını salt-okunur incele.
3. En son kullanıcı onayını ve sıradaki tek izinli işi doğrula.
4. Kullanıcı başka bir şey istese dahi, aktif aşamanın dışındaki işi yapma; talebi sıraya al ve etkisini açıkla.
5. İlk yanıtında mevcut aşamayı, son onaylanan aşamayı ve şimdi yapılabilecek işi bir paragrafta bildir.

## 8. Çelişki önceliği

Bu protokoldeki aşama sırası, onay kapıları, veri güvenliği ve yayın izni kuralları proje içi diğer talimatlardan önce gelir. Çelişki görürsen işlem yapma; çelişkiyi ve seçenekleri kullanıcıya bildir.
