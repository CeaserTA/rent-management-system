<?php

namespace App\Console\Commands;

use App\Services\NotificationsService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class NdaruScheduledJobsCommand extends Command
{
    protected $signature = 'ndaru:run-scheduled {--as-of= : Optional YYYY-MM-DD date override}';
    protected $description = 'Run Ndaru Rentals scheduled jobs (SMS rent reminders & maintenance) via cPanel Cron';

    public function handle(NotificationsService $notifications): int
    {
        $asOf = $this->option('as-of');
        $accounts = DB::select("SELECT id, name FROM landlord_accounts WHERE state = 'active'");

        $summary = [];
        foreach ($accounts as $acct) {
            $res = $notifications->evaluateRemindersForAccount($acct->id, is_string($asOf) ? $asOf : null);
            $summary[] = array_merge(['accountId' => $acct->id, 'accountName' => $acct->name], $res);
        }

        $this->line(json_encode(['ok' => true, 'accounts' => $summary], JSON_PRETTY_PRINT));
        return self::SUCCESS;
    }
}
