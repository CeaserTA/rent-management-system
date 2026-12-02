import 'reflect-metadata';
import { config } from './config.js';
import { createApplication } from './http.js';
async function main() {
  const c = config(),
    { app, services } = await createApplication(c);
  await services.db.query('SELECT 1');
  await app.listen(c.API_PORT, c.API_HOST);
  console.log('Rental foundation API listening on ' + c.API_HOST + ':' + c.API_PORT);
  const billingTimer =
    c.BACKGROUND_JOBS !== 'database-cron' && c.BILLING_ENGINE === 'native'
      ? setInterval(
          () =>
            void services.billing
              .poll()
              .catch(() => console.error('Native billing unavailable; durable work retained.')),
          c.BILLING_POLL_MS,
        )
      : undefined;
  if (c.BACKGROUND_JOBS !== 'database-cron' && c.BILLING_ENGINE === 'native')
    void services.billing.poll().catch(() => {});
  const recoveryTimer =
    c.BACKGROUND_JOBS !== 'database-cron'
      ? setInterval(() => {
          void services.auth.deliverRecovery().catch(() => {});
          void services.accounts.deliverInvitations().catch(() => {});
          void services.tenants.deliverInvitations().catch(() => {});
        }, 5000)
      : undefined;
  const close = async () => {
    if (recoveryTimer) clearInterval(recoveryTimer);
    if (billingTimer) clearInterval(billingTimer);
    await services.queue.close();
    await app.close();
    await services.db.close();
    await services.accounts.close();
  };
  process.once('SIGINT', () => void close());
  process.once('SIGTERM', () => void close());
}
void main().catch((e) => {
  console.error(
    'API startup failed:',
    e instanceof Error ? e.message : 'configuration or service unavailable',
  );
  process.exitCode = 1;
});
