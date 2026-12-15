<?php

use Illuminate\Support\Facades\Schedule;

// Runs via cPanel Cron: * * * * * /usr/local/bin/php /home/ndaruluxury/ndaru-app/artisan schedule:run >> /dev/null 2>&1
Schedule::command('ndaru:run-scheduled')
    ->hourly()
    ->timezone('Africa/Kampala')
    ->withoutOverlapping();
