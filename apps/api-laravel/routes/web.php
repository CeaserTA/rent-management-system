<?php

use Illuminate\Support\Facades\Route;

// Local dev fallback for php artisan serve (in cPanel/Apache, public/.htaccess serves static SPA directly)
Route::fallback(function () {
    $path = trim(request()->path(), '/');
    $candidates = [];
    if ($path !== '') {
        $candidates[] = public_path($path . '.html');
        $candidates[] = public_path($path . '/index.html');
    }
    $candidates[] = public_path('index.html');

    foreach ($candidates as $file) {
        if (is_file($file)) {
            return response()->file($file, ['Content-Type' => 'text/html; charset=UTF-8']);
        }
    }
    return response()->json(['status' => 'Ndaru Rentals Laravel API (build static frontend into public/ to serve UI)']);
});
