# Build a clean, zero-Node.js cPanel deployment archive for Ndaru Rentals
# Output:
#   - dist/ndaru-app.tar.gz          -> extract into /home/ndaruluxury/ndaru-app
#   - dist/ndaru-public_html.tar.gz  -> extract into /home/ndaruluxury/public_html/rent.ndaruluxurysuites.com
# Zero Node.js, zero .env, zero tests, zero logs/caches.

param(
    [switch]$SkipFrontendBuild
)

$ErrorActionPreference = "Stop"

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$WebDir = Join-Path $RepoRoot "apps\web"
$ApiDir = Join-Path $RepoRoot "apps\api-laravel"
$DistDir = Join-Path $RepoRoot "dist"
$PubStage = Join-Path $DistDir "public_html-stage"
$AppTar = Join-Path $DistDir "ndaru-app.tar.gz"
$PubTar = Join-Path $DistDir "ndaru-public_html.tar.gz"

if (-not $SkipFrontendBuild) {
    Write-Host "==> 1. Building Static React SPA (apps/web/out)..." -ForegroundColor Cyan
    Push-Location $WebDir
    $env:NEXT_PUBLIC_API_BASE_URL = ""
    npm run build:static
    if ($LASTEXITCODE -ne 0) { throw "Static React SPA build failed." }
    Pop-Location
} else {
    Write-Host "==> 1. Reusing existing apps/web/out/ (-SkipFrontendBuild)..." -ForegroundColor Cyan
    if (-not (Test-Path (Join-Path $WebDir "out\index.html"))) { throw "apps/web/out/index.html missing." }
}

New-Item -ItemType Directory -Path $DistDir -Force | Out-Null
if (Test-Path $AppTar) { Remove-Item -Force $AppTar }
if (Test-Path $PubTar) { Remove-Item -Force $PubTar }
if (Test-Path $PubStage) { Remove-Item -Recurse -Force $PubStage }

Write-Host "==> 2. Packaging ndaru-app.tar.gz directly (excluding .env, tests, logs, caches, private files)..." -ForegroundColor Cyan
Push-Location $ApiDir
tar -czf "..\..\dist\ndaru-app.tar.gz" `
    --exclude=".env" `
    --exclude=".env.*" `
    --exclude="storage/logs/*.log" `
    --exclude="storage/app/private-ndaru/*" `
    --exclude="storage/framework/cache/data/*" `
    --exclude="storage/framework/sessions/*" `
    --exclude="storage/framework/views/*.php" `
    app bootstrap config database resources routes storage vendor artisan composer.json composer.lock .env.cpanel.example
if ($LASTEXITCODE -ne 0) { throw "Failed to create $AppTar" }
Pop-Location

Write-Host "==> 3. Packaging ndaru-public_html.tar.gz (Static React SPA + Laravel index.php & .htaccess)..." -ForegroundColor Cyan
New-Item -ItemType Directory -Path $PubStage -Force | Out-Null
Copy-Item -Recurse -Force (Join-Path $WebDir "out\*") $PubStage
Copy-Item -Force (Join-Path $ApiDir "public\.htaccess") (Join-Path $PubStage ".htaccess")

$cpanelIndex = @'
<?php

use Illuminate\Foundation\Application;
use Illuminate\Http\Request;

define('LARAVEL_START', microtime(true));

// Path to ndaru-app outside public_html (two levels up from /home/<user>/public_html/rent.ndaruluxurysuites.com)
$appBase = dirname(__DIR__, 2) . '/ndaru-app';

if (file_exists($maintenance = $appBase . '/storage/framework/maintenance.php')) {
    require $maintenance;
}

require $appBase . '/vendor/autoload.php';

/** @var Application $app */
$app = require_once $appBase . '/bootstrap/app.php';

$app->handleRequest(Request::capture());
'@
Set-Content -Path (Join-Path $PubStage "index.php") -Value $cpanelIndex -Encoding UTF8

Push-Location $PubStage
tar -czf "..\ndaru-public_html.tar.gz" .
if ($LASTEXITCODE -ne 0) { throw "Failed to create $PubTar" }
Pop-Location
Remove-Item -Recurse -Force $PubStage

$appMB = [math]::Round((Get-Item $AppTar).Length / 1MB, 2)
$pubMB = [math]::Round((Get-Item $PubTar).Length / 1MB, 2)
Write-Host "==> DONE! Created:" -ForegroundColor Green
Write-Host "    - $AppTar ($appMB MB)" -ForegroundColor Green
Write-Host "    - $PubTar ($pubMB MB)" -ForegroundColor Green
