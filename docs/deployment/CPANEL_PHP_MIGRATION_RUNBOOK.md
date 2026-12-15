# Ndaru Rentals — Verpex to PHP-Only cPanel Migration & Cutover Runbook

**Target Environment:** PHP-only cPanel (`ndaruluxury`, IP `92.205.130.125`, PHP 8.2, MariaDB, Cron Jobs, SSH/Terminal — **zero Node.js required on the server**)  
**Target Domain:** `https://rent.ndaruluxurysuites.com`  
**Document Root:** `/home/ndaruluxury/public_html/rent.ndaruluxurysuites.com`  
**Laravel App Root (outside `public_html`):** `/home/ndaruluxury/ndaru-app`  
**Private File Storage (outside `public_html`):** `/home/ndaruluxury/ndaru-private-files`

---

## 1. Prerequisites Before Cutover

1. **Cloudflare DNS (`ndaruluxurysuites.com`):**
   - Add an `A` record in Cloudflare:
     - **Type:** `A`
     - **Name:** `rent`
     - **IPv4 address:** `92.205.130.125`
     - **Proxy status:** DNS only (grey cloud) first so cPanel AutoSSL can issue the TLS certificate; you may enable orange-cloud proxy afterwards with SSL mode **Full (strict)**.
   - Verify DNS propagation: `nslookup rent.ndaruluxurysuites.com` returns `92.205.130.125`.
2. **cPanel PHP Version:**
   - In cPanel → **MultiPHP Manager**, confirm `rent.ndaruluxurysuites.com` is set to **PHP 8.2** (`ea-php82`).
3. **cPanel MariaDB Database:**
   - In cPanel → **Manage My Databases** (or Database Wizard):
     - Create database (e.g. `ndaruluxury_ndarurentals`)
     - Create database user (e.g. `ndaruluxury_dbuser`) with a strong password and grant **ALL PRIVILEGES** on `ndaruluxury_ndarurentals`.

---

## 2. Build the Zero-Node.js Deployment Package (Locally)

From the repository root on Windows PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/deployment/build-cpanel-package.ps1
```

This builds the static React SPA (`apps/web/out/`), bundles Laravel 11 + `vendor/` (without `.env`, tests, logs, or caches), and produces two clean archives:
- `dist/ndaru-app.tar.gz` → extract into `/home/ndaruluxury/ndaru-app`
- `dist/ndaru-public_html.tar.gz` → extract into `/home/ndaruluxury/public_html/rent.ndaruluxurysuites.com`

---

## 3. Migrate Data from Verpex (Read-Only Until Cutover)

Keep `app.rent.dsmpride.com` running on Verpex untouched until Step 6 passes.

1. **Export MariaDB from Verpex** (via Verpex SSH or phpMyAdmin):
   ```bash
   mysqldump --single-transaction --routines --triggers --events \
     -u <verpex_db_user> -p <verpex_db_name> > ndaru_verpex_backup.sql
   ```
   *(If importing to a fresh empty database instead of migrating Verpex data, run the schema migrations `0001`–`0028` from `apps/api/migrations-mariadb/` and bootstrap the first Super Admin with `php artisan ndaru:bootstrap --create ...`.)*
2. **Import into `ndaruluxury` cPanel MariaDB:**
   ```bash
   mysql -u ndaruluxury_dbuser -p ndaruluxury_ndarurentals < ndaru_verpex_backup.sql
   mysql -u ndaruluxury_dbuser -p ndaruluxury_ndarurentals < apps/api/migrations-mariadb/0029_email_notifications.sql
   ```
   *(Note: If the dump contains `DEFINER=...` clauses from Verpex, strip them before import with `sed -E 's/DEFINER=`[^`]+`@`[^`]+`//g' ndaru_verpex_backup.sql > ndaru_clean.sql`.)*
3. **Copy Private Uploaded Files (if any exist on Verpex):**
   - Copy Verpex private files into `/home/ndaruluxury/ndaru-private-files` with `chmod 750 /home/ndaruluxury/ndaru-private-files`.

---

## 4. Deploy onto `ndaruluxury` cPanel

1. Upload `dist/ndaru-app.tar.gz` and `dist/ndaru-public_html.tar.gz` to `/home/ndaruluxury/` via cPanel File Manager or SCP.
2. Open cPanel **Terminal** (or SSH) and extract:
   ```bash
   cd /home/ndaruluxury
   mkdir -p ndaru-app ndaru-private-files
   chmod 750 ndaru-private-files

   tar -xzf ndaru-app.tar.gz -C /home/ndaruluxury/ndaru-app
   tar -xzf ndaru-public_html.tar.gz -C /home/ndaruluxury/public_html/rent.ndaruluxurysuites.com
   ```
3. **Create Production `.env` (never commit to Git):**
   ```bash
   cp /home/ndaruluxury/ndaru-app/.env.cpanel.example /home/ndaruluxury/ndaru-app/.env
   chmod 600 /home/ndaruluxury/ndaru-app/.env
   ```
   Edit `/home/ndaruluxury/ndaru-app/.env` and set:
   - `APP_KEY` (generate via `php /home/ndaruluxury/ndaru-app/artisan key:generate --show`)
   - `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`
   - `AUTH_JWT_SECRET` and `AUTH_TOKEN_PEPPER` (two distinct 64-char hex strings via `openssl rand -hex 32`)
   - `MAIL_*` SMTP credentials
4. **Optimize Laravel Caches & Permissions:**
   ```bash
   cd /home/ndaruluxury/ndaru-app
   chmod -R 775 storage bootstrap/cache
   /usr/local/bin/php artisan config:cache
   /usr/local/bin/php artisan route:cache
   ```

---

## 5. Configure cPanel Cron Job (Automated Reminders & Jobs)

In cPanel → **Advanced → Cron Jobs**, add one cron job running **Once Per Minute (`* * * * *`)**:

```bash
/usr/local/bin/php /home/ndaruluxury/ndaru-app/artisan schedule:run >> /dev/null 2>&1
```

Laravel's scheduler (`routes/console.php`) executes `ndaru:run-scheduled` hourly in `Africa/Kampala` timezone with `withoutOverlapping()` and `schedule_key` deduplication.

---

## 6. Post-Cutover Verification Checklist

1. `curl -s https://rent.ndaruluxurysuites.com/api/v1/health/ready` → returns `{"data":{"status":"ready","database":"ok"}}`.
2. Open `https://rent.ndaruluxurysuites.com/login` → Ndaru Rentals sign-in page renders over HTTPS with zero console errors.
3. Sign in as Super Admin → verify **Dashboard**, **Buildings**, **Rooms**, **Tenants**, **Leases**, **Invoices**, **Payments**, **Expenses**, **Reports**, **Notifications**, and **Users**.
4. Verify retired SaaS endpoints return `410 Gone`: `POST /api/v1/auth/signup`, `GET /api/v1/public/billing`, `GET /api/v1/platform/accounts`.
5. Confirm private files are NOT directly reachable via URL under `public_html` and only download via signed `/api/v1/accounts/{id}/files/{fileId}/content?ticket=...`.
6. Only after all checks pass, decommission the legacy Verpex instance.

---

## 7. Rollback Plan

Because `main` and Verpex (`app.rent.dsmpride.com`) remain untouched during migration, rolling back requires zero data risk: keep users on `app.rent.dsmpride.com` until `rent.ndaruluxurysuites.com` passes every item in Section 6.
