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
# Prune old releases (keep only the currently active release and this new release) and npm cache before installing to prevent disk quota exhaustion (EDQUOT -122).
active_release=""
if [[ -L "$root/current" || -d "$root/current" ]]; then
  active_release="$(realpath "$root/current" 2>/dev/null || true)"
fi
for dir in "$root/releases"/*; do
  [[ -d "$dir" ]] || continue
  dir_real="$(realpath "$dir" 2>/dev/null || continue)"
  if [[ "$dir_real" != "$release" && "$dir_real" != "$active_release" ]]; then
    rm -rf "$dir"
  fi
done
rm -rf "$HOME/.npm/_cacache" "$HOME/.npm/_logs" 2>/dev/null || true
# Keep the 10 most recent database backups
mapfile -t old_backups < <(ls -1t "$root/backups"/*.sql.gz 2>/dev/null | tail -n +11 || true)
if [[ "${#old_backups[@]}" -gt 0 ]]; then
  rm -f "${old_backups[@]}"
fi
test -r "$root/shared/backup.cnf"
mysqldump --defaults-extra-file="$root/shared/backup.cnf" --single-transaction --routines --triggers \
  --databases "$VERPEX_DATABASE" | gzip > "$root/backups/$(basename "$release").sql.gz"
gzip -t "$root/backups/$(basename "$release").sql.gz"
npm ci --omit=dev --no-audit --no-fund
node apps/api/scripts/migrate-mariadb.cjs
mkdir -p apps/{api,web}/tmp
ln -s "$release" "$root/current.next.$$"
mv -Tf "$root/current.next.$$" "$root/current"
touch "$root/current/apps/"{api,web}/tmp/restart.txt
# CR-012: Retire old SaaS landing page on rent.dsmpride.com while preserving .well-known for AutoSSL
if [[ -d "$HOME/public_html/rental-live" ]]; then
  find "$HOME/public_html/rental-live" -mindepth 1 -maxdepth 1 ! -name '.well-known' ! -name '.htaccess' -exec rm -rf {} +
  cat > "$HOME/public_html/rental-live/.htaccess" <<'EOF'
RewriteEngine On
RewriteCond %{REQUEST_URI} !^/\.well-known/
RewriteRule ^ https://app.rent.dsmpride.com/ [R=301,L]
EOF
fi
for url in https://api.rent.dsmpride.com/api/v1/health/ready https://app.rent.dsmpride.com; do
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
