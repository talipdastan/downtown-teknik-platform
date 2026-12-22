# Linux Sunucuda Otomatik Supabase Veritabanı Yedekleme Kılavuzu

Bu kılavuz, canlı **Teknik Operasyon Platformu** Supabase (PostgreSQL 17) veritabanının Linux sunucunuzda (`teknik@10.16.19.19`) her gece **00:00**'da otomatik olarak yedeklenmesini ve son **30 günün** saklanmasını açıklar.

> **Neden önemli?**
> 1. Supabase ücretsiz planda otomatik günlük yedekleme yoktur; bu sistem veri kaybına karşı günlük güvence sağlar.
> 2. Her gece veritabanına bağlantı yapıldığı için Supabase ücretsiz planın **7 gün hareketsizlikte uykuya geçme** riski ortadan kalkar.

---

## 1. Sunucuda PostgreSQL 17 İstemcisini Kurma (`pg_dump`)

Canlı Supabase veritabanınız **PostgreSQL 17** çalıştırmaktadır. `pg_dump` sürüm uyumsuzluğu yaşamamak için Ubuntu sunucuda **PostgreSQL 17 istemcisi** kurulmalıdır:

```bash
sudo apt-get update
sudo apt-get install -y curl ca-certificates gnupg
sudo install -d /usr/share/postgresql-common/pgdg
sudo curl -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc --fail \
  https://www.postgresql.org/media/keys/ACCC4CF8.asc
echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt $(lsb_release -cs)-pgdg main" | \
  sudo tee /etc/apt/sources.list.d/pgdg.list
sudo apt-get update
sudo apt-get install -y postgresql-client-17
```

Kurulumu doğrulayın:
```bash
pg_dump --version
# Çıktıda 17.x görünmelidir
```

---

## 2. Gizli Bağlantı Dosyasını Oluşturma

1. **Supabase Dashboard** → **Teknik Operasyon Platformu** → üstteki **Connect** düğmesi → **Session pooler** sekmesine girin (IPv4 uyumludur).
2. Verilen bağlantı adresini kopyalayın ve `[YOUR-PASSWORD]` kısmına veritabanı parolanızı yazın. Sonuna `?sslmode=require` ekleyin.
3. Sunucuda gizli yapılandırma dosyasını oluşturun:

```bash
mkdir -p ~/.config/avm-teknik
cp /var/www/avm-teknik/scripts/backup.env.example ~/.config/avm-teknik/backup.env
chmod 600 ~/.config/avm-teknik/backup.env
nano ~/.config/avm-teknik/backup.env
```

`SUPABASE_DB_URL` satırını gerçek bağlantı adresinizle güncelleyip kaydedin.
*(Not: Parolanızda özel karakter varsa URL-encode edilmeli veya tek tırnak `'...'` içinde yazılmalıdır.)*

---

## 3. Betiğe Çalıştırma İzni Verme ve İlk Manuel Test

```bash
chmod +x /var/www/avm-teknik/scripts/backup_supabase_db.sh
/var/www/avm-teknik/scripts/backup_supabase_db.sh
```

Başarılı olduğunda `/home/teknik/backups/supabase-db/` klasöründe `avm_tech_db_YYYY-AA-GG_SS-DD-SN.sql.gz` dosyası ve `backup.log` içinde `[BASARILI]` satırı oluşur.

Kontrol etmek için:
```bash
ls -lh /home/teknik/backups/supabase-db/
tail -n 20 /home/teknik/backups/supabase-db/backup.log
```

---

## 4. Her Gece 00:00 İçin Zamanlayıcı (`cron`) Kurulumu

Önce sunucu saat diliminin Türkiye saati (`Europe/Istanbul`) olduğunu doğrulayın:
```bash
timedatectl
```
*(Eğer farklıysa: `sudo timedatectl set-timezone Europe/Istanbul`)*

Ardından zamanlayıcıyı açın:
```bash
crontab -e
```

En alt satıra şunu ekleyip kaydedin:
```cron
CRON_TZ=Europe/Istanbul
0 0 * * * /var/www/avm-teknik/scripts/backup_supabase_db.sh >/dev/null 2>&1
```

Artık her gece **00:00**'da yedek alınacak, bütünlüğü (`gzip -t`) doğrulanacak ve yalnızca yeni yedek başarılıysa **30 günden eski** yedekler silinecektir.

---

## 5. Acil Durumda Yedekten Geri Yükleme (Özet)

> **DİKKAT:** Geri yükleme işlemi canlı veritabanındaki verilerin üzerine yazabilir. Önce mutlaka boş bir test veritabanında deneyin ve canlı işlem öncesinde ek bir anlık yedek alın.

```bash
# Yedek dosyasının içeriğini hızlıca inceleme (veritabanına dokunmaz):
gunzip -c /home/teknik/backups/supabase-db/avm_tech_db_YYYY-AA-GG_00-00-01.sql.gz | head -n 40

# Boş bir hedef veritabanına geri yükleme:
gunzip -c /home/teknik/backups/supabase-db/avm_tech_db_YYYY-AA-GG_00-00-01.sql.gz | psql "HEDEF_VERITABANI_URL"
```
