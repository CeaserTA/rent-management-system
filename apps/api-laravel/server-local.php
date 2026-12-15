<?php
// Local PHP built-in server router mirroring public/.htaccess for cPanel/Apache parity.
$uri = urldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?? '/');
$public = __DIR__ . '/public';

if (str_starts_with($uri, '/api/')) {
    require $public . '/index.php';
    return true;
}

if ($uri !== '/' && is_file($public . $uri)) {
    return false; // Serve static asset (_next/static/*, images, etc.) directly
}

$clean = trim($uri, '/');
if ($clean !== '' && is_file($public . '/' . $clean . '.html')) {
    header('Content-Type: text/html; charset=UTF-8');
    readfile($public . '/' . $clean . '.html');
    return true;
}

if (is_file($public . '/index.html')) {
    header('Content-Type: text/html; charset=UTF-8');
    readfile($public . '/index.html');
    return true;
}

require $public . '/index.php';
return true;
