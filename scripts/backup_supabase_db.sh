#!/usr/bin/env bash
# ==============================================================================
# Downtown Teknik (AVM Tech Platform) — Günlük Supabase Veritabanı Yedeği
# ==============================================================================
# Amaç:
#   Her gece 00:00'da (cron) Supabase PostgreSQL 17 veritabanının sıkıştırılmış
#   (.sql.gz) yedeğini Linux sunucuda saklar, bütünlüğünü doğrular ve yalnızca
#   yeni yedek başarılıysa 30 günden eski yedekleri temizler.
#
# Güvenlik:
#   - Veritabanı şifresi bu dosyada tutulmaz.
#   - Bağlantı adresi (SUPABASE_DB_URL) yalnızca sahibin okuyabildiği (chmod 600)
#     gizli env dosyasından okunur.
#   - Yedek dosyaları umask 077 ile yalnızca sahibin okuyabileceği şekilde yazılır.
# ==============================================================================

set -euo pipefail
umask 077

# Yapılandırma dosyası (varsayılan: $HOME/.config/avm-teknik/backup.env)
ENV_FILE="${BACKUP_ENV_FILE:-$HOME/.config/avm-teknik/backup.env}"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "[HATA] Yapılandırma dosyası bulunamadı: $ENV_FILE" >&2
  echo "       scripts/backup.env.example dosyasını kopyalayıp doldurun (chmod 600)." >&2
  exit 1
fi

# Dosya izin kontrolü (grup/diğer kullanıcılara açık olmamalı)
ENV_PERMS="$(stat -c '%a' "$ENV_FILE" 2>/dev/null || echo "")"
if [[ -n "$ENV_PERMS" && "$ENV_PERMS" != "600" && "$ENV_PERMS" != "400" ]]; then
  echo "[UYARI] $ENV_FILE izinleri ($ENV_PERMS) fazla geniş. 'chmod 600 $ENV_FILE' çalıştırın." >&2
fi

# shellcheck disable=SC1090
source "$ENV_FILE"

: "${SUPABASE_DB_URL:?SUPABASE_DB_URL tanımlı değil ($ENV_FILE)}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups/supabase-db}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
PG_DUMP_BIN="${PG_DUMP_BIN:-pg_dump}"
LOG_FILE="$BACKUP_DIR/backup.log"

mkdir -p "$BACKUP_DIR"

log() {
  local level="$1"
  shift
  printf '%s [%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S %Z')" "$level" "$*" | tee -a "$LOG_FILE"
}

if ! command -v "$PG_DUMP_BIN" >/dev/null 2>&1; then
  log "HATA" "'$PG_DUMP_BIN' bulunamadı. Ubuntu sunucuda postgresql-client-17 kurulu olmalıdır."
  exit 1
fi

TIMESTAMP="$(date '+%Y-%m-%d_%H-%M-%S')"
TARGET_FILE="$BACKUP_DIR/avm_tech_db_${TIMESTAMP}.sql.gz"
TMP_FILE="${TARGET_FILE}.tmp"

cleanup_tmp() {
  if [[ -f "$TMP_FILE" ]]; then
    rm -f "$TMP_FILE"
  fi
}
trap cleanup_tmp EXIT

START_TS="$(date +%s)"
log "BILGI" "Supabase veritabanı yedeği başlatılıyor..."

# Uygulama verisi (public) ve kullanıcı kimlikleri (auth) şemalarını yedekle.
# --no-owner ve --no-acl geri yüklemede rol çakışmalarını önler.
"$PG_DUMP_BIN" \
  "$SUPABASE_DB_URL" \
  --schema=public \
  --schema=auth \
  --no-owner \
  --no-acl \
  --format=plain \
  | gzip -9 > "$TMP_FILE"

# Gzip bütünlük ve boş dosya kontrolü
if [[ ! -s "$TMP_FILE" ]]; then
  log "HATA" "Oluşturulan yedek dosyası boş; işlem iptal edildi."
  exit 1
fi

if ! gzip -t "$TMP_FILE"; then
  log "HATA" "Yedek dosyası sıkıştırma doğrulamasından (gzip -t) geçemedi."
  exit 1
fi

mv "$TMP_FILE" "$TARGET_FILE"

END_TS="$(date +%s)"
DURATION="$((END_TS - START_TS))"
FILE_SIZE="$(du -h "$TARGET_FILE" | cut -f1)"
log "BASARILI" "Yedek tamamlandı: $TARGET_FILE (Boyut: $FILE_SIZE, Süre: ${DURATION}sn)"

# Yalnızca yeni yedek başarılı olduktan sonra süresi dolan eski yedekleri temizle
DELETED_COUNT=0
while IFS= read -r -d '' old_file; do
  rm -f "$old_file"
  DELETED_COUNT=$((DELETED_COUNT + 1))
done < <(find "$BACKUP_DIR" -maxdepth 1 -type f -name 'avm_tech_db_*.sql.gz' -mtime +"$RETENTION_DAYS" -print0)

if [[ "$DELETED_COUNT" -gt 0 ]]; then
  log "BILGI" "${RETENTION_DAYS} günden eski ${DELETED_COUNT} yedek dosyası temizlendi."
fi
