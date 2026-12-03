#!/usr/bin/env bash
set -euo pipefail
umask 077
root="$HOME/rental"
release="$(pwd -P)"
[[ "$(dirname "$release")" == "$(realpath "$root/releases")" ]]
exec 9>"$root/deploy.lock"
flock -n 9
# Private, operator-owned script activates the cPanel Node environment and exports migration credentials.
source "$root/shared/deploy.env"
[[ "$(node -p 'process.versions.node.split(".")[0]')" == 24 ]]
[[ -n "${MARIADB_MIGRATION_URL:-}" && -n "${VERPEX_DATABASE:-}" ]]
node -e 'const u=new URL(process.env.MARIADB_MIGRATION_URL); if(decodeURIComponent(u.pathname.slice(1))!==process.env.VERPEX_DATABASE) process.exit(1)'
mkdir -p "$root/backups"
test -r "$root/shared/backup.cnf"
mysqldump --defaults-extra-file="$root/shared/backup.cnf" --single-transaction --routines --triggers \
  --databases "$VERPEX_DATABASE" | gzip > "$root/backups/$(basename "$release").sql.gz"
gzip -t "$root/backups/$(basename "$release").sql.gz"
npm ci --omit=dev --no-audit --no-fund
node apps/api/scripts/migrate-mariadb.cjs
# Publish only the static export through the landing domain's document root.
public="$HOME/public_html/rental-releases"
mkdir -p "$public"
chmod 755 "$public"
landing="$public/$(basename "$release")"
mkdir "$landing"
cp -R apps/landing/out/. "$landing/"
chmod -R u=rwX,go=rX "$landing"
[[ ! -e "$HOME/public_html/rental-live" || -L "$HOME/public_html/rental-live" ]]
mkdir -p apps/{api,web}/tmp
ln -s "$release" "$root/current.next.$$"
mv -Tf "$root/current.next.$$" "$root/current"
touch "$root/current/apps/"{api,web}/tmp/restart.txt
ln -s "$landing" "$public/.next.$$"
mv -Tf "$public/.next.$$" "$HOME/public_html/rental-live"
for url in https://api.rent.dsmpride.com/api/v1/health/ready https://app.rent.dsmpride.com https://rent.dsmpride.com; do
  ok=0
  for attempt in 1 2 3 4 5; do
    if curl --silent --show-error --fail --max-time 20 --output /dev/null "$url"; then
      ok=1
      break
    fi
    sleep 3
  done
  [[ "$ok" -eq 1 ]]
done
