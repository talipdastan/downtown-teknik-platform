# AI DESTEKLİ YAZILIM GELİŞTİRME PROTOKOLÜ

**Amaç:** Yazılım geliştirici olmayan proje sahibinin, farklı yapay zekâ araçlarıyla (Antigravity, VS Code/Continue, Cline, Copilot, Claude vb.) aynı sırayı izleyerek kontrollü, test kanıtı olan ve bakımı yapılabilir yazılım üretmesini sağlamak.

Bu protokol kaliteyi yükseltir; tek başına hatasızlık garantisi vermez. Yapay zekâ kural dosyalarını yanlış yorumlayabilir veya ihlal edebilir. Bu nedenle onay kayıtları, test kanıtları, Git geçmişi, yetki sınırları ve yayın kontrolü birlikte kullanılmalıdır.

## A. Değişmez çalışma modeli

- Tek doğru durum kaynağı: `PROJECT_STATUS.md`.
- Tek ana talimat: proje kökündeki `AGENTS.md`.
- Ayrıntılı yöntem: bu dosya.
- Her aşama çıktısı ayrı Markdown belgesidir.
- Ajan bir sonraki aşamayı kendi kararıyla başlatamaz; yalnızca kullanıcı açık onayıyla başlayabilir.
- Aşamalar içinde küçük iş paketleri halinde otomasyon yapılabilir. Otomasyon, aşama kapısını ortadan kaldırmaz.
- Kullanıcı bir sonraki aşamadan bir şey isterse ajan bunu not eder; önce aktif aşamayı tamamlar veya talebi değişiklik talebi olarak kaydeder.

## B. 8 aşamalı sabit yaşam döngüsü (0. Altyapı + 7 Aşama)

### 0 — ALTYAPI VE HAZIRLIK

**Amaç:** Kod ve belge üretmeye başlamadan önce versiyon kontrolünü, GitHub yedeğini, gizli bilgi korumasını ve kullanılabilir araçları (MCP/Skill/CLI) standartlaştırmak.

**Ajanın işi:**
- Proje klasöründe `git init` başlat (varsa `git status` kontrol et).
- `.gitignore` dosyasını oluştur: `.env`, `.env.*`, `node_modules/`, `__pycache__/`, `.DS_Store`, `Thumbs.db` ve geçici/build klasörlerini hariç tut.
- Ortamda GitHub MCP veya `gh` CLI varsa özel (`private`) GitHub reposu oluştur ve `origin` olarak bağla; yoksa kullanıcıdan repo URL'si veya token eksikliği hakkında net bilgi iste.
- Aktif MCP sunucularını (GitHub, Git, Filesystem, Playwright/Tarayıcı vb.) ve sistem araçlarını (`git`, `node`, `python`) kontrol et.
- İlk yedekleme olarak şablon dosyaları ve altyapı raporunu `git commit` + `git push` ile kaydet.

**Çıktı:** `0_ALTYAPI_RAPORU.md`, `.gitignore`, bağlı Git/GitHub deposu.

**Bitiş koşulları:** `git` başlatılmış, `.gitignore` `.env` korumasını içeriyor, GitHub bağlantısı kurulmuş (veya engel açıkça raporlanmış) ve araç envanteri yazılmış olmalı.

**Kapı:** Kullanıcı `ONAY: AŞAMA 0` demeden Aşama 1 başlamaz.

### 1 — PLANLAMA

**Amaç:** Ne yapılacağını, kimin kullanacağını, hangi platformlarda çalışacağını ve başarının nasıl anlaşılacağını belirlemek.

**Ajanın işi:**
- Projenin amacını, hedef kullanıcılarını ve çözdüğü problemi sadeleştirerek yaz.
- Platformları belirle: web, Android, iOS, masaüstü, API, otomasyon veya karma.
- Kapsam içi ve kapsam dışı işleri ayır.
- Kullanıcıya görünen başarı ölçütleri öner (ör. kayıt 30 saniyeden kısa sürmeli; çevrimdışı kayıt kaybolmamalı).
- Teknoloji seçeneklerini mevcut ekipman, bütçe, bakım kolaylığı ve güvenlik bakımından karşılaştır. Sırf yeni diye teknoloji seçme.
- Dış servis, lisans, aylık ücret, sunucu ve mağaza hesabı ihtiyacını belirt.
- En fazla 2–3 makul teknoloji seçeneği sun; önerini gerekçelendir ve onay iste.

**Çıktı:** `1_PLANLAMA.md`

**Bitiş koşulları:** Amaç, kullanıcı, platform, kapsam, başarı ölçütleri, ana riskler ve teknoloji önerisi yazılı; açık kararlar listelenmiş olmalı.

**Kapı:** Kullanıcı `ONAY: AŞAMA 1` demeden Aşama 2 başlamaz.

### 2 — ANALİZ

**Amaç:** Kullanıcının istediğini geliştirilebilir, test edilebilir gereksinimlere dönüştürmek.

**Ajanın işi:**
- Özellikleri kullanıcı hikâyeleri/işlevler halinde listele.
- Her işlev için normal akış, hatalı giriş, yetkisiz erişim, boş veri, bağlantı kesilmesi ve diğer ilgili uç durumları yaz.
- Kullanıcı rolleri ve her rolün izinlerini tabloya dök.
- İş kurallarını (hesaplama, onay, bildirim, durum geçişi, limitler) netleştir.
- Veri gizliliği, saklama süresi, kişisel veri, yedek ve denetim kaydı gereksinimlerini sor.
- Her gereksinime benzersiz kod ver: `REQ-001` gibi.
- Her gereksinim için açık kabul kriteri yaz. “Çalışmalı” tek başına kabul kriteri değildir.
- Belirsizlikleri `AÇIK SORU`, varsayımları `VARSAYIM` olarak ayır. Engelleyici olmayan küçük belirsizlikleri güvenli varsayımla belgeleyebilirsin; kritik iş kuralını tahmin etme.

**Çıktı:** `2_ANALIZ.md`

**Bitiş koşulları:** Özellik listesi, roller/izinler, temel senaryolar, iş kuralları, kabul kriterleri, uç durumlar ve veri/güvenlik gereksinimleri tamamlanmış olmalı.

**Kapı:** Kullanıcı `ONAY: AŞAMA 2` demeden Aşama 3 başlamaz.

### 3 — TASARIM

**Amaç:** Kod yazmadan önce uygulamanın nasıl çalışacağını ve hangi parçalardan oluşacağını kararlaştırmak.

**Ajanın işi:**
- Kullanıcı akışlarını ve menü/sayfa haritasını hazırla.
- Ekranların metinsel taslağını veya düşük ayrıntılı wireframe'ini sun; kullanıcı görmeden karmaşık arayüzü kesinleştirme.
- Sistem mimarisini ve bileşenler arası veri akışını çiz/yaz.
- Veri tabanı tablolarını, alanlarını, ilişkileri, indeksleri ve erişim politikalarını tasarla.
- API uçlarını, veri doğrulamasını ve hata yanıtlarını tanımla.
- Giriş, rol/izin, oturum, parola sıfırlama ve denetim kaydı yaklaşımını açıkla.
- Çevrimdışı çalışma, senkronizasyon ve çakışma çözümünü gerekiyorsa tasarla.
- Yedekleme, geri yükleme, izleme ve hata raporlama yaklaşımını belirle.
- Klasör/dosya mimarisi ve geliştirme/test/canlı ortam farklarını göster.
- Bağımlılıkları ve lisansları listele; gereksiz paket ekleme.

**Çıktı:** `3_TASARIM.md`

**Bitiş koşulları:** Ekran akışları, mimari, veri modeli, API, yetki/güvenlik, hata davranışı, dağıtım yaklaşımı ve klasör yapısı yeterince belirli olmalı.

**Kapı:** Kullanıcı `ONAY: AŞAMA 3` demeden uygulama kodu yazılamaz. Bu onay Aşama 4 için geliştirme iznidir; canlıya yayın izni değildir.

### 4 — UYGULAMA

**Amaç:** Onaylı tasarımı kontrollü ve izlenebilir şekilde çalışan yazılıma dönüştürmek.

**Ajanın işi:**
- Önce mevcut projeyi, kodu ve Git durumunu incele; çalışan yapıyı sebepsiz değiştirme.
- İşleri küçük, sıralı ve doğrulanabilir parçalara böl.
- Önce temel proje iskeleti, sonra veri katmanı, servis/API, arayüz, kimlik/yetki, entegrasyon ve yardımcı özellikleri uygula. Sıralama tasarıma göre gerekçelendirilir; kapsam değiştirilmez.
- Her iş paketinde hangi gereksinimin karşılandığını (`REQ-...`) kaydet.
- Her paketten sonra biçim kontrolü, derleme veya ilgili hızlı kontrolü çalıştır.
- Yeni bağımlılık eklemeden önce neden gerektiğini ve alternatifini açıkla.
- Gizli anahtarları güvenli ortam değişkenlerinde tut; örnek yapılandırma dosyası üret.
- Kullanıcıya kısa ilerleme raporu ver; teknik ayrıntıyı gerektiği kadar göster.
- Tasarım dışı gereksinim fark edersen uygulamaya devam ederek doğaçlama yapma; değişiklik kaydı aç, etki analizi yap ve ilgili onayı al.

**Çıktı:** Çalışan kaynak kodu, `4_UYGULAMA_KAYDI.md`, kurulum/geliştirme komutları ve gereksinim eşlemesi.

**Bitiş koşulları:** Onaylı kapsam uygulanmış; proje derleniyor/başlıyor; bilinen eksikler kayıtlı; test aşamasına geçecek sürüm işaretlenmiş olmalı.

**Kapı:** Kullanıcı `ONAY: AŞAMA 4` demeden Aşama 5 başlamaz.

### 5 — TEST VE ENTEGRASYON

**Amaç:** Yazılımın gereksinimleri karşılayıp karşılamadığını kanıtlamak ve sorunları canlıya çıkmadan bulmak.

**Ajanın işi:**
- Gereksinim-kabul kriteri-test eşleştirme tablosu hazırla.
- Birim, entegrasyon, uçtan uca ve kullanıcı kabul testlerini proje türüne uygun şekilde çalıştır.
- Olumlu ve olumsuz senaryoları dene: hatalı giriş, boş alan, yetkisiz kullanıcı, ağ kesintisi, tekrar deneme, aynı anda işlem, veri kaybı/çakışma.
- Kimlik doğrulama, yetkilendirme, veri erişim kuralları, gizli bilgi sızıntısı, bağımlılık açıkları ve temel web/API risklerini kontrol et.
- Mobil projede farklı ekran boyutları/işletim sistemi davranışları; web projesinde farklı tarayıcılar ve erişilebilirlik; masaüstünde kurulum/güncelleme/kaldırma senaryolarını değerlendir.
- Performans ve kapasite için hedefler belirle; ölçemediğin şeyi ölçülmüş gibi raporlama.
- Hata bulursan Aşama 4'e dön, düzelt ve ilgili testleri yeniden çalıştır. Düzeltmeden sonra tekrar bu test aşamasına dön.
- Test raporunda komut, ortam, tarih, sonuç ve kanıtı belirt. Çalıştırılamayan testleri gizleme.

**Çıktı:** `5_TEST_RAPORU.md`, hata listesi ve test kanıtları.

**Bitiş koşulları:** Kabul kriterleri test edilmiş; kritik/yüksek hatalar kapatılmış; kalan orta/düşük riskler açıklanmış ve kullanıcı tarafından kabul edilmiş olmalı. Test edilemeyen alanlar açıkça listelenmeli.

**Kapı:** Kullanıcı `ONAY: AŞAMA 5` demeden Aşama 6 başlamaz.

### 6 — DAĞITIM / YAYIN

**Amaç:** Onaylanmış sürümü hedef ortama güvenli şekilde sunmak.

**Ajanın işi:**
- Hedefi ayır: yerel kurulum, test/staging veya canlı üretim.
- Yayın öncesi sürüm numarası, değişiklik listesi, yapılandırma ve gizli bilgi kontrolü hazırla.
- Veritabanı yedeği, migration sırası, veri uyumluluğu ve geri dönüş planını hazırla.
- Alan adı/DNS, SSL, sunucu, mağaza, ücretli servis ve dış hesap erişimi gereksinimlerini açıkla.
- Önce mümkünse test ortamına kur; sağlık kontrolü ve temel kabul senaryolarını tekrar çalıştır.
- Canlıya yayın, gerçek veri migration'ı, DNS değişikliği veya ücretli kaynak oluşturma öncesinde ayrı ve açık izin al.
- Yayın sonrası log, hata izleme, yedek ve geri dönüş mekanizmasını kontrol et.
- Kullanıcıya teknik bilgisi olmayan kişinin takip edebileceği başlatma, giriş, yedek alma, hata bildirme ve güncelleme kılavuzu ver.

**Çıktı:** `6_KULLANIM_KILAVUZU.md`, sürüm/yayın notları, kurulum paketi veya dağıtım çıktısı, geri dönüş planı.

**Bitiş koşulları:** Hedef ortamda doğrulanmış; kurulum/yayın adımları ve geri dönüş planı belgelenmiş; kullanıcıya erişim ve kullanım yöntemi verilmiş olmalı.

**Kapı:** Aşama 6 yalnızca kullanıcı açıkça canlı yayın/dağıtım izni verdiğinde yürütülür. Sonrasında Aşama 7'ye geçilir.

### 7 — BAKIM VE GELİŞTİRME

**Amaç:** Yayınlanan yazılımı güvenli, çalışır ve güncel tutmak.

**Ajanın işi:**
- Hata, yeni özellik, güvenlik güncellemesi ve performans talebini ayrı kayıt altına al.
- Etki analizinde hangi gereksinim, ekran, API, veri tabanı, kullanıcı rolü, entegrasyon ve testlerin etkilendiğini belirle.
- Yeni işlevlerde Aşama 2 ve 3 belgelerini gerektiği kadar güncellemeden kod yazma.
- Veri modeli/mimari/güvenlik etkisi varsa ilgili tasarım onayını yenile.
- Değişiklikleri Aşama 4'te uygula; Aşama 5'te test et; Aşama 6'da açık izinle yayınla.
- Sürüm geçmişi, bilinen sorunlar ve bakım kararlarını güncel tut.

**Çıktı:** `7_BAKIM_KAYDI.md`, değişiklik kayıtları, güncel test/yayın kayıtları.

**Kapı:** Bakım sürekli bir aşamadır; her değişiklik kendi etki alanına göre önceki kapılara döner. Bakım, doğrudan kod yazma izni anlamına gelmez.

## C. Aşama geçiş tablosu

| Mevcut aşama | Ajanın yapabileceği | Geçiş için zorunlu koşul |
|---|---|---|
| 0 Altyapı | Git, `.gitignore`, GitHub ve MCP/araç kontrolü | `git push` + Kullanıcı `ONAY: AŞAMA 0` |
| 1 Planlama | Planlama belgesi hazırlama/düzeltme | `git push` + Kullanıcı `ONAY: AŞAMA 1` |
| 2 Analiz | Gereksinim ve kabul kriterlerini yazma | `git push` + Kullanıcı `ONAY: AŞAMA 2` |
| 3 Tasarım | Mimari ve ekran/veri tasarımını yazma | `git push` + Kullanıcı `ONAY: AŞAMA 3` |
| 4 Uygulama | Onaylı tasarıma göre küçük adımlarla kodlama | Her özellikte `git push` + Kullanıcı `ONAY: AŞAMA 4` |
| 5 Test | Testleri çalıştırma, güvenlik taraması, hata döngüsü | `git push` + Kullanıcı `ONAY: AŞAMA 5` |
| 6 Dağıtım | Kurulum/yayın hazırlığı; açık izinle yayın + `git tag` | Kullanıcı onayı ve gerekiyorsa ayrı canlı yayın izni |
| 7 Bakım | Yeni dal (`branch`) açıp talep kaydı ve etki analizi | Etkilenen önceki aşamaların onayı + yayın izni |

## D. Değişiklik talebi prosedürü

Her yeni istek için `CHANGELOG.md` içinde kayıt aç:
- `CHG-XXX` numarası
- İstek ve iş gerekçesi
- Etkilenen `REQ-XXX` gereksinimleri
- Etkilenen ekran, API, tablo, entegrasyon ve roller
- Güvenlik/veri/ücret/operasyon etkisi
- Geriye uyumluluk ve test ihtiyacı
- Hangi aşamaların yeniden açılması gerektiği
- Kullanıcı kararı ve onay tarihi

Kapsam veya veri modeli değişiyorsa sadece kodu güncelleyip geçme. İlgili analiz/tasarım belgesi ve onaylar yenilenmelidir.

## E. Her aşama sonunda kullanılacak kullanıcı özeti

Ajan, her aşama sonunda şu biçimde rapor verir:

- **Aşama:** N — Adı
- **Durum:** İnceleme/onay bekliyor
- **Tamamlananlar:** ...
- **Açık konular:** ...
- **Riskler:** ...
- **Kontrol kanıtı:** Dosya, test sonucu veya ekran görüntüsü yolu
- **Sonraki adım:** Yalnızca kullanıcı onayı sonrası ...
- **Sizden gereken:** `ONAY: AŞAMA N` veya düzeltme talebi

## F. Başlangıç komutu

`AGENTS.md`, `AI_DEVELOPMENT_PROTOCOL.md` ve `PROJECT_STATUS.md` dosyalarını oku. Önce proje klasörünü ve Git durumunu salt-okunur incele. Mevcut aşamayı doğrula. Aşama 0'daysak yalnızca altyapı ve Git/GitHub hazırlığını başlat; daha sonraki aşamadaysak yalnızca kayıtlı aşamanın izin verdiği işleri yap. Hiçbir aşamayı atlama ve açık kullanıcı onayı olmadan sonraki aşamaya geçme. Önce bana mevcut durum ve şimdi yapabileceğin işleri sade Türkçe ile bildir.`
