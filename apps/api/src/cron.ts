import 'reflect-metadata';
import { config } from './config.js';
import { AccountsService } from './accounts.js';
import { AuthService } from './auth.js';
import { BillingService } from './billing.js';
import { Database } from './database.js';
import { Outbox } from './jobs.js';
import { LeasesService } from './leases.js';
import { NotificationsService } from './notifications.js';
import { PropertiesService } from './properties.js';
import { SmtpRecovery, DevelopmentSpool } from './recovery.js';
import { TenantsService } from './tenants.js';

async function main() {
  const c = config();
  const db = new Database(c);
  const delivery = c.RECOVERY_TRANSPORT === 'smtp' ? new SmtpRecovery(c) : new DevelopmentSpool(c);
  const auth = new AuthService(db, c, delivery);
  const accounts = new AccountsService(c, auth);
  const tenants = new TenantsService(c, accounts, auth);
  const properties = new PropertiesService(db);
  const leases = new LeasesService(db, tenants, properties);
  const billing = new BillingService(db, leases);
  const notifications = new NotificationsService(db);
  const outbox = new Outbox(db, undefined, (tx, account, lease, work) =>
    billing.queued(tx, account, lease, work),
  );
  let failed = false;
  try {
    await db.query('SELECT 1');
    const results: Record<string, unknown> = {};
    const run = async (name: string, operation: () => Promise<unknown>) => {
      try {
        results[name] = await operation();
      } catch {
        failed = true;
        results[name] = 'failed; work remains available for a later retry';
      }
    };
    await run('outbox', () => outbox.runCronBatch(10));
    if (c.BILLING_ENGINE === 'native') await run('billing', () => billing.poll());
    await run('reminders', () => notifications.runScheduledReminders());
    await run('recoveryDelivery', () => auth.deliverRecovery());
    await run('accountInvitations', () => accounts.deliverInvitations());
    await run('tenantInvitations', () => tenants.deliverInvitations());
    console.log(JSON.stringify(results));
  } finally {
    if ('transport' in delivery) delivery.transport.close();
    await accounts.close();
    await db.close();
  }
  if (failed) process.exitCode = 1;
}

void main().catch(() => {
  console.error('Scheduled processing failed; durable work remains queued for retry.');
  process.exitCode = 1;
});
