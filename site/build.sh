#!/usr/bin/env bash
# Construit l'archive du site que la demo charge dans le navigateur : site/build.sh <archive de release> <archive de sortie>
#
# Part de l'archive d'une release du site (code et dependances PHP deja installees), retire ce que le site n'execute
# jamais, ajoute le dossier storage, le .env de la demo et la base SQLite remplie par site/seed.php.
set -euo pipefail

RELEASE="$(realpath "$1")"
OUT="$(realpath -m "$2")"
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
APP="$WORK/app"

unzip -q "$RELEASE" -d "$APP"
rm -f "$APP/release.json"
# Documentation et tests des dependances : plusieurs Mo que le navigateur telechargerait pour rien
find "$APP/vendor" -depth -type d \( -name tests -o -name Tests -o -name docs -o -name .github -o -name .git \) -exec rm -rf {} +
mkdir -p "$APP"/storage/{app,logs} "$APP"/storage/framework/{cache,sessions,views} "$APP/bootstrap/cache"

# Sessions en cookie : le PHP du navigateur ne garde pas les fichiers de session d'une requete a l'autre. Cache en base :
# le catalogue des extensions et les versions du site, injoignables depuis le navigateur, ne sont cherches qu'une fois.
# APP_URL est remplace a l'ouverture par l'adresse reelle de la demo (site/boot.php).
cat > "$APP/.env" <<ENV
APP_NAME=NovaCreneaux
APP_ENV=production
APP_DEBUG=false
APP_INSTALLED=false
APP_URL=http://localhost/site
APP_KEY=base64:$(head -c 32 /dev/urandom | base64)
APP_LOCALE=fr
DB_CONNECTION=sqlite
DB_DATABASE=/app/database/demo.sqlite
CACHE_STORE=database
SESSION_DRIVER=cookie
MAIL_MAILER=array
QUEUE_CONNECTION=sync
LOG_CHANNEL=stderr
NOVA_BACKUPS_ON_REQUEST=false
NOVA_WEBHOOKS_ON_REQUEST=false
ENV

# La base est remplie a son emplacement de la demo (/app), pour que les chemins enregistres restent justes
sed -i "s#^DB_DATABASE=.*#DB_DATABASE=$APP/database/demo.sqlite#" "$APP/.env"
touch "$APP/database/demo.sqlite"
php "$HERE/seed.php" "$APP"
sed -i -e 's#^DB_DATABASE=.*#DB_DATABASE=/app/database/demo.sqlite#' -e 's#^APP_INSTALLED=.*#APP_INSTALLED=true#' "$APP/.env"
TZ=Europe/Paris date +%F > "$APP/storage/app/demo-built-on"
cp "$HERE/boot.php" "$APP/demo-boot.php"
# Ce que l'installation des extensions laisse (sauvegardes de la base, copies de travail) : inutile dans la demo
rm -rf "$APP"/storage/framework/views/* "$APP"/storage/logs/* "$APP"/storage/app/database-backups "$APP"/storage/app/plugins-*

rm -f "$OUT"
(cd "$APP" && zip -q -r -9 -X "$OUT" .)
echo "Archive de la demo : $OUT ($(du -h "$OUT" | cut -f1))"
