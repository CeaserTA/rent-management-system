import { randomUUID, createHash } from 'node:crypto';
import { isoString, localDate, parseJson, type SqlClient } from './sql.js';
import type { DatabaseAdapter } from './database.js';
import type { Context } from './auth.js';
import { bad, denied, missing } from './errors.js';
import {accountPlan,requirePlanWrite} from './plan-features.js';
import type {
  updateSmsConfigInput,
  manualNotificationInput,
  notificationPageInput,
  callbackInput,
} from './notifications-contracts.js';
import type { z } from 'zod';
import {
  type SmsProvider,
  type SmsProviderConfig,
  type SendSmsResponse,
  type SendSmsRequest,
  type DeliveryStatusWebhook,
  SmsProviderRegistry,
  createDefaultSmsRegistry,
  MockSmsProvider,
  GenericHttpSmsProvider,
  DisabledSmsProvider,
} from './sms-provider.js';

export {
  type SmsProvider,
  type SmsProviderConfig,
  type SendSmsResponse,
  type SendSmsRequest,
  type DeliveryStatusWebhook,
  SmsProviderRegistry,
  createDefaultSmsRegistry,
  MockSmsProvider,
  GenericHttpSmsProvider,
  DisabledSmsProvider,
};

export type UpdateSmsConfig = z.infer<typeof updateSmsConfigInput>;
export type ManualNotification = z.infer<typeof manualNotificationInput>;
export type NotificationPage = z.infer<typeof notificationPageInput>;
export type CallbackData = z.infer<typeof callbackInput>;

export type SmsSendResult = SendSmsResponse;
export type SmsConfig = SmsProviderConfig;

export class NotificationsService {
  constructor(
    private readonly db: DatabaseAdapter,
    private readonly providerRegistry: SmsProviderRegistry = createDefaultSmsRegistry(),
  ) {}

  get providers(): SmsProviderRegistry {
    return this.providerRegistry;
  }

  private async audit(
    tx: SqlClient,
    accountId: string,
    userId: string | null | undefined,
    action: string,
    targetType: string,
    targetId: string,
    requestId: string,
    details?: unknown,
  ) {
    const isUuid = typeof userId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId);
    const actorUserId = isUuid ? userId : null;
    const processIdentity = isUuid ? null : (userId || 'notifications-service');
    await tx.query(
      `INSERT INTO audit_events(account_id, actor_user_id, process_identity, action_code, target_type, target_id, request_id, safe_change)
       VALUES($1, $2, $3, $4, $5, $6, $7, $8)`,
      [accountId, actorUserId, processIdentity, action, targetType, targetId, requestId, details ? JSON.stringify(details) : null],
    );
  }

  async getConfig(ctx: Context) {
    if (!ctx.accountId || (!ctx.isSuperAdmin && ctx.role !== 'landlord' && ctx.role !== 'accountant')) throw denied();
    return this.db.tx(async (tx) => {
      const [cfgRes, lastRunRes] = await Promise.all([
        tx.query('SELECT * FROM sms_configs WHERE account_id = $1', [ctx.accountId]),
        tx.query(
          `SELECT MAX(occurred_at) AS last_run
           FROM audit_events
           WHERE account_id = $1 AND action_code = 'reminders_evaluated'`,
          [ctx.accountId],
        ),
      ]);
      const row = cfgRes.rows[0];
      const lastReminderRunAt = lastRunRes.rows[0]?.last_run
        ? isoString(lastRunRes.rows[0].last_run)
        : null;

      if (!row) {
        return {
          accountId: ctx.accountId,
          providerDriver: 'mock',
          senderId: null,
          apiEndpoint: null,
          testAllowlist: [],
          isActive: true,
          automaticRemindersEnabled: true,
          lastReminderRunAt,
        };
      }

      const isActive = Boolean(row.is_active);
      return {
        id: row.id,
        accountId: row.account_id,
        providerDriver: row.provider_driver,
        senderId: row.sender_id,
        apiEndpoint: row.api_endpoint,
        testAllowlist: row.test_allowlist || [],
        isActive,
        automaticRemindersEnabled: isActive && row.provider_driver !== 'disabled',
        lastReminderRunAt,
        updatedAt: row.updated_at,
      };
    }, ctx.accountId);
  }

  async updateConfig(ctx: Context, input: UpdateSmsConfig, key: string, requestId: string) {
    if (!ctx.accountId) throw denied();
    if (!ctx.isSuperAdmin && ctx.role !== 'landlord' && ctx.role !== 'accountant') throw denied();
    if (!this.providerRegistry.has(input.providerDriver)) {
      throw bad(`Unregistered SMS provider: ${input.providerDriver}. Available: ${this.providerRegistry.registeredNames().join(', ')}`);
    }

    return this.db.tx(async (tx) => {
      const apiKeyHash = input.apiKey ? createHash('sha256').update(input.apiKey).digest('hex') : null;

      let res;
      if (tx.dialect === 'mariadb') {
        await tx.query(
          `INSERT INTO sms_configs(account_id, provider_driver, sender_id, api_endpoint, api_key_hash, test_allowlist, is_active, updated_at)
           VALUES($1, $2, $3, $4, $5, $6, $7, UTC_TIMESTAMP(6))
           ON DUPLICATE KEY UPDATE
             provider_driver = VALUES(provider_driver),
             sender_id = VALUES(sender_id),
             api_endpoint = COALESCE(VALUES(api_endpoint), api_endpoint),
             api_key_hash = COALESCE(VALUES(api_key_hash), api_key_hash),
             test_allowlist = VALUES(test_allowlist),
             is_active = VALUES(is_active),
             version = version + 1,
             updated_at = UTC_TIMESTAMP(6)`,
          [
            ctx.accountId,
            input.providerDriver,
            input.senderId || null,
            input.apiEndpoint || null,
            apiKeyHash,
            JSON.stringify(input.testAllowlist || []),
            input.isActive,
          ],
        );
        res = await tx.query('SELECT * FROM sms_configs WHERE account_id=$1', [ctx.accountId]);
        if (res.rows[0]) res.rows[0].test_allowlist = parseJson(res.rows[0].test_allowlist);
      } else {
        res = await tx.query(
          `INSERT INTO sms_configs(account_id, provider_driver, sender_id, api_endpoint, api_key_hash, test_allowlist, is_active, updated_at)
           VALUES($1, $2, $3, $4, $5, $6, $7, now())
           ON CONFLICT (account_id) DO UPDATE
           SET provider_driver = EXCLUDED.provider_driver,
               sender_id = EXCLUDED.sender_id,
               api_endpoint = EXCLUDED.api_endpoint,
               api_key_hash = COALESCE(EXCLUDED.api_key_hash, sms_configs.api_key_hash),
               test_allowlist = EXCLUDED.test_allowlist,
               is_active = EXCLUDED.is_active,
               version = sms_configs.version + 1,
               updated_at = now()
           RETURNING *`,
          [
            ctx.accountId,
            input.providerDriver,
            input.senderId || null,
            input.apiEndpoint || null,
            apiKeyHash,
            input.testAllowlist || [],
            input.isActive,
          ],
        );
      }

      const saved = res.rows[0];
      await this.audit(tx, ctx.accountId!, ctx.userId, 'sms_config.updated', 'sms_config', saved.id, requestId, {
        providerDriver: input.providerDriver,
        senderId: input.senderId,
      });

      return {
        id: saved.id,
        accountId: saved.account_id,
        providerDriver: saved.provider_driver,
        senderId: saved.sender_id,
        apiEndpoint: saved.api_endpoint,
        testAllowlist: saved.test_allowlist,
        isActive: saved.is_active,
      };
    }, ctx.accountId);
  }

  async list(ctx: Context, page: NotificationPage) {
    if (!ctx.accountId) throw denied();
    return this.db.tx(async (tx) => {
      const params: unknown[] = [ctx.accountId];
      let where = 'WHERE n.account_id = $1';

      let tenantScopeId: string | null = null;
      if (ctx.contextType === 'tenant') {
        const link = (
          await tx.query(
            "SELECT tenant_id FROM tenant_links WHERE account_id=$1 AND id=$2 AND user_id=$3 AND state='active'",
            [ctx.accountId, ctx.contextId, ctx.userId],
          )
        ).rows[0];
        if (!link) throw denied();
        tenantScopeId = link.tenant_id;
      }

      if (tenantScopeId) {
        params.push(tenantScopeId);
        where += ` AND n.tenant_id = $${params.length}`;
      } else if (page.tenantId) {
        params.push(page.tenantId);
        where += ` AND n.tenant_id = $${params.length}`;
      }

      if (page.status) {
        params.push(page.status);
        where += ` AND n.status = $${params.length}`;
      }

      if (page.eventType) {
        params.push(page.eventType);
        where += ` AND n.event_type = $${params.length}`;
      }

      if (page.invoiceId) {
        params.push(page.invoiceId);
        where += ` AND n.invoice_id = $${params.length}`;
      }

      if (page.after) {
        params.push(page.after);
        where += ` AND n.id < $${params.length}`;
      }

      params.push(51);
      const limitIdx = params.length;

      const rows = (
        await tx.query(
          `SELECT n.*,
                  t.full_name AS tenant_name,
                  i.invoice_number
           FROM notifications n
           LEFT JOIN tenants t ON t.account_id = n.account_id AND t.id = n.tenant_id
           LEFT JOIN rent_invoices i ON i.account_id = n.account_id AND i.id = n.invoice_id
           ${where}
           ORDER BY n.created_at DESC, n.id DESC
           LIMIT $${limitIdx}`,
          params,
        )
      ).rows;

      const hasMore = rows.length > 50;
      const items = hasMore ? rows.slice(0, 50) : rows;
      const nextAfter = hasMore ? items[items.length - 1].id : null;

      return {
        items: items.map((r) => ({
          id: r.id,
          channel: r.channel,
          eventType: r.event_type,
          recipientPhone: r.recipient_phone,
          messageBody: r.message_body,
          status: r.status,
          suppressReason: r.suppress_reason,
          tenantId: r.tenant_id,
          tenantName: r.tenant_name,
          invoiceId: r.invoice_id,
          invoiceNumber: r.invoice_number,
          scheduledAt: r.scheduled_at,
          createdAt: r.created_at,
        })),
        nextAfter,
      };
    }, ctx.accountId);
  }

  async getById(ctx: Context, id: string) {
    if (!ctx.accountId) throw denied();
    return this.db.tx(async (tx) => {
      const n = (
        await tx.query(
          `SELECT n.*, t.full_name AS tenant_name, i.invoice_number
           FROM notifications n
           LEFT JOIN tenants t ON t.account_id = n.account_id AND t.id = n.tenant_id
           LEFT JOIN rent_invoices i ON i.account_id = n.account_id AND i.id = n.invoice_id
           WHERE n.account_id = $1 AND n.id = $2`,
          [ctx.accountId, id],
        )
      ).rows[0];

      if (!n) throw missing();
      if (ctx.contextType === 'tenant') {
        const link = (
          await tx.query(
            "SELECT tenant_id FROM tenant_links WHERE account_id=$1 AND id=$2 AND user_id=$3 AND state='active'",
            [ctx.accountId, ctx.contextId, ctx.userId],
          )
        ).rows[0];
        if (!link || n.tenant_id !== link.tenant_id) throw denied();
      }

      const attempts = (
        await tx.query(
          `SELECT * FROM notification_attempts
           WHERE account_id = $1 AND notification_id = $2
           ORDER BY attempt_number ASC`,
          [ctx.accountId, id],
        )
      ).rows;

      return {
        id: n.id,
        channel: n.channel,
        eventType: n.event_type,
        recipientPhone: n.recipient_phone,
        messageBody: n.message_body,
        status: n.status,
        suppressReason: n.suppress_reason,
        tenantId: n.tenant_id,
        tenantName: n.tenant_name,
        invoiceId: n.invoice_id,
        invoiceNumber: n.invoice_number,
        scheduledAt: n.scheduled_at,
        createdAt: n.created_at,
        attempts: attempts.map((a) => ({
          id: a.id,
          attemptNumber: a.attempt_number,
          channel: a.channel,
          recipient: a.recipient,
          providerDriver: a.provider_driver,
          providerReference: a.provider_reference,
          status: a.status,
          errorCode: a.error_code,
          errorMessage: a.error_message,
          sentAt: a.sent_at,
          deliveredAt: a.delivered_at,
        })),
      };
    }, ctx.accountId);
  }

  async sendManual(ctx: Context, input: ManualNotification, key: string, requestId: string) {
    if (!ctx.accountId) throw denied();
    if (ctx.role !== 'landlord' && ctx.role !== 'accountant' && ctx.role !== 'assistant') throw denied();

    return this.db.tx(async (tx) => {
      const tenant = (
        await tx.query(
          'SELECT id, phone, state, archived_at FROM tenants WHERE account_id = $1 AND id = $2',
          [ctx.accountId, input.tenantId],
        )
      ).rows[0];
      if (!tenant || tenant.archived_at || tenant.state === 'blacklisted') {
        throw bad('Eligible tenant required for notification');
      }

      const scheduleKey = 'manual:' + randomUUID();
      const res = await tx.query(
        `INSERT INTO notifications(account_id, tenant_id, lease_id, invoice_id, channel, event_type, recipient_phone, message_body, schedule_key, status)
         VALUES($1, $2, $3, $4, 'sms', 'manual_notice', $5, $6, $7, 'queued')
         RETURNING *`,
        [
          ctx.accountId,
          input.tenantId,
          input.leaseId || null,
          input.invoiceId || null,
          input.recipientPhone,
          input.messageBody,
          scheduleKey,
        ],
      );

      const notif = res.rows[0];
      await this.dispatchNotificationTx(tx, ctx.accountId!, notif.id, requestId);

      const finalNotif = (
        await tx.query('SELECT * FROM notifications WHERE account_id = $1 AND id = $2', [
          ctx.accountId,
          notif.id,
        ])
      ).rows[0];

      return {
        id: finalNotif.id,
        status: finalNotif.status,
        recipientPhone: finalNotif.recipient_phone,
        messageBody: finalNotif.message_body,
      };
    }, ctx.accountId);
  }

  async evaluateReminders(
    ctx: Context,
    asOfDateStr: string | null | undefined,
    _key: string,
    requestId: string,
  ) {
    if (!ctx.accountId) throw denied();
    if (!ctx.isSuperAdmin && ctx.role !== 'landlord' && ctx.role !== 'accountant') throw denied();

    return this.db.tx(async (tx) => {
      await requirePlanWrite(tx, ctx.accountId!);
      return this.evaluateRemindersForAccountTx(
        tx,
        ctx.accountId!,
        asOfDateStr || null,
        requestId,
        ctx.userId,
      );
    }, ctx.accountId);
  }

  /**
   * Scheduled reminder runner for cron.ts.
   * Evaluates due rent reminders across active landlord accounts with reminders enabled,
   * reusing the exact same per-invoice/event/day schedule_key deduplication constraint.
   */
  async runScheduledReminders(asOfDateStr: string | null = null) {
    const accounts = (
      await this.db.query("SELECT id FROM landlord_accounts WHERE state = 'active' ORDER BY id")
    ).rows as { id: string }[];

    let accountsChecked = 0;
    let accountsSkipped = 0;
    let generated = 0;
    let sent = 0;
    let suppressed = 0;
    let failed = 0;

    for (const acct of accounts) {
      const outcome = await this.db.tx(async (tx) => {
        let plan;
        try {
          plan = await accountPlan(tx, acct.id);
        } catch {
          return { skipped: true as const };
        }
        if (plan.blocked || plan.readOnly || !plan.features.includes('reminders')) {
          return { skipped: true as const };
        }
        const cfg = (
          await tx.query('SELECT provider_driver, is_active FROM sms_configs WHERE account_id = $1', [
            acct.id,
          ])
        ).rows[0];
        if (cfg && (!cfg.is_active || cfg.provider_driver === 'disabled')) {
          return { skipped: true as const };
        }
        const res = await this.evaluateRemindersForAccountTx(
          tx,
          acct.id,
          asOfDateStr,
          randomUUID(),
          'scheduled-reminders',
        );
        return { skipped: false as const, ...res };
      }, acct.id);

      if (outcome.skipped) {
        accountsSkipped++;
      } else {
        accountsChecked++;
        generated += outcome.generated;
        sent += outcome.sent;
        suppressed += outcome.suppressed;
        failed += outcome.failed;
      }
    }

    return { accountsChecked, accountsSkipped, generated, sent, suppressed, failed };
  }

  private async evaluateRemindersForAccountTx(
    tx: SqlClient,
    accountId: string,
    asOf: string | null,
    requestId: string,
    actor: string | null | undefined,
  ) {
    const invoices =
      tx.dialect === 'mariadb'
        ? (
            await tx.query(
              `SELECT i.id, i.invoice_number, i.lease_id, i.tenant_id, i.due_on, i.grace_end_on, i.currency,
                      l.unit_id, u.name AS unit_name,
                      t.full_name AS tenant_name, t.phone AS tenant_phone, t.state AS tenant_state, t.archived_at AS tenant_archived_at,
                      p.timezone,
                      bp.balance, bp.unpaid_rent,
                      i.grace_end_on AS grace_end
               FROM rent_invoices i
               JOIN leases l ON l.account_id = i.account_id AND l.id = i.lease_id
               JOIN units u ON u.account_id = l.account_id AND u.id = l.unit_id
               JOIN properties p ON p.account_id = l.account_id AND p.id = l.property_id
               JOIN tenants t ON t.account_id = i.account_id AND t.id = i.tenant_id
               JOIN invoice_balance_projection bp ON bp.account_id = i.account_id AND bp.invoice_id = i.id
               WHERE i.account_id = $1 AND i.document_state = 'issued' AND bp.balance > 0 AND l.state = 'active'`,
              [accountId],
            )
          ).rows.map((r) => {
            const today = asOf ?? localDate(r.timezone);
            const dueStr = String(r.due_on).slice(0, 10);
            const graceStr = String(r.grace_end_on).slice(0, 10);
            const current_delinquency =
              today < dueStr
                ? 'upcoming'
                : today === dueStr
                  ? 'due_today'
                  : today <= graceStr
                    ? 'within_grace'
                    : 'overdue';
            return { ...r, local_today: today, current_delinquency };
          })
        : (
            await tx.query(
              `SELECT i.id, i.invoice_number, i.lease_id, i.tenant_id, i.due_on, i.grace_end_on, i.currency,
                      l.unit_id, u.name AS unit_name,
                      t.full_name AS tenant_name, t.phone AS tenant_phone, t.state AS tenant_state, t.archived_at AS tenant_archived_at,
                      p.timezone,
                      bp.balance, bp.unpaid_rent,
                      CASE
                        WHEN COALESCE($2::date, (clock_timestamp() AT TIME ZONE p.timezone)::date) < i.due_on THEN 'upcoming'
                        WHEN COALESCE($2::date, (clock_timestamp() AT TIME ZONE p.timezone)::date) = i.due_on THEN 'due_today'
                        WHEN COALESCE($2::date, (clock_timestamp() AT TIME ZONE p.timezone)::date) <= i.grace_end_on THEN 'within_grace'
                        ELSE 'overdue'
                      END AS current_delinquency,
                      COALESCE($2::date, (clock_timestamp() AT TIME ZONE p.timezone)::date) AS local_today,
                      i.grace_end_on AS grace_end
               FROM rent_invoices i
               JOIN leases l ON l.account_id = i.account_id AND l.id = i.lease_id
               JOIN units u ON u.account_id = l.account_id AND u.id = l.unit_id
               JOIN properties p ON p.account_id = l.account_id AND p.id = l.property_id
               JOIN tenants t ON t.account_id = i.account_id AND t.id = i.tenant_id
               JOIN invoice_balance_projection bp ON bp.account_id = i.account_id AND bp.invoice_id = i.id
               WHERE i.account_id = $1 AND i.document_state = 'issued' AND bp.balance > 0 AND l.state = 'active'`,
              [accountId, asOf],
            )
          ).rows;

    let generated = 0;
    let sent = 0;
    let suppressed = 0;
    let failed = 0;
    const dateStr = (v: unknown) =>
      v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);

    for (const inv of invoices) {
      if (!inv.tenant_phone || inv.tenant_archived_at || inv.tenant_state === 'blacklisted') {
        continue;
      }

      const todayStr = asOf || dateStr(inv.local_today);
      let eventType: string | null = null;
      let text = '';

      if (inv.current_delinquency === 'upcoming') {
        eventType = 'upcoming_rent_reminder';
        text = `Rent reminder: ${inv.currency} ${inv.balance} for room ${inv.unit_name} is due on ${dateStr(inv.due_on)}.`;
      } else if (inv.current_delinquency === 'due_today') {
        eventType = 'due_date_reminder';
        text = `Rent notice: ${inv.currency} ${inv.balance} for room ${inv.unit_name} is due today.`;
      } else if (inv.current_delinquency === 'within_grace') {
        eventType = 'grace_period_notice';
        const graceStr = dateStr(inv.grace_end);
        text = `Reminder: Rent of ${inv.currency} ${inv.balance} for room ${inv.unit_name} is in grace period ending ${graceStr}.`;
      } else if (inv.current_delinquency === 'overdue') {
        eventType = 'overdue_notice';
        text = `Overdue notice: Rent of ${inv.currency} ${inv.balance} for room ${inv.unit_name} is overdue. Please settle promptly.`;
      }

      if (!eventType) continue;

      const scheduleKey = `inv:${inv.id}:${eventType}:${todayStr}`;

      let insertedId: string | null = null;
      if (tx.dialect === 'mariadb') {
        const nid = randomUUID();
        const ins = await tx.query(
          `INSERT IGNORE INTO notifications(id, account_id, tenant_id, lease_id, invoice_id, channel, event_type, recipient_phone, message_body, schedule_key, status)
           VALUES($1, $2, $3, $4, $5, 'sms', $6, $7, $8, $9, 'queued')`,
          [nid, accountId, inv.tenant_id, inv.lease_id, inv.id, eventType, inv.tenant_phone, text, scheduleKey],
        );
        if (ins.rowCount) insertedId = nid;
      } else {
        const inserted = await tx.query(
          `INSERT INTO notifications(account_id, tenant_id, lease_id, invoice_id, channel, event_type, recipient_phone, message_body, schedule_key, status)
           VALUES($1, $2, $3, $4, 'sms', $5, $6, $7, $8, 'queued')
           ON CONFLICT (account_id, schedule_key) DO NOTHING
           RETURNING id`,
          [accountId, inv.tenant_id, inv.lease_id, inv.id, eventType, inv.tenant_phone, text, scheduleKey],
        );
        if (inserted.rowCount) insertedId = inserted.rows[0].id;
      }

      if (insertedId) {
        generated++;
        await this.dispatchNotificationTx(tx, accountId, insertedId, requestId);
        const finalStatus = (
          await tx.query('SELECT status FROM notifications WHERE account_id = $1 AND id = $2', [
            accountId,
            insertedId,
          ])
        ).rows[0]?.status;
        if (finalStatus === 'sent' || finalStatus === 'delivered') sent++;
        else if (finalStatus === 'suppressed') suppressed++;
        else if (finalStatus === 'failed') failed++;
      }
    }

    await this.audit(tx, accountId, actor, 'reminders_evaluated', 'sms_config', accountId, requestId, {
      generated,
      sent,
      suppressed,
      failed,
    });

    return { generated, sent, suppressed, failed };
  }

  async dispatchNotificationTx(
    tx: SqlClient,
    accountId: string,
    notificationId: string,
    requestId: string,
  ) {
    const notif = (
      await tx.query('SELECT * FROM notifications WHERE account_id = $1 AND id = $2 FOR UPDATE', [
        accountId,
        notificationId,
      ])
    ).rows[0];
    if (!notif) return;
    const plan=await accountPlan(tx,accountId);
    if(plan.readOnly||plan.blocked)return;

    if (notif.invoice_id && notif.event_type !== 'payment_receipt' && notif.event_type !== 'manual_notice') {
      const bp = (
        await tx.query(
          'SELECT balance, unpaid_rent FROM invoice_balance_projection WHERE account_id = $1 AND invoice_id = $2',
          [accountId, notif.invoice_id],
        )
      ).rows[0];

      if (bp && (Number(bp.balance) <= 0 || Number(bp.unpaid_rent) <= 0)) {
        await tx.query(
          `UPDATE notifications SET status = 'suppressed', suppress_reason = 'already_paid_or_settled', updated_at = now()
           WHERE account_id = $1 AND id = $2`,
          [accountId, notificationId],
        );
        return;
      }
    }

    const cfgRow = (
      await tx.query('SELECT * FROM sms_configs WHERE account_id = $1', [accountId])
    ).rows[0];

    const config: SmsConfig = {
      providerDriver: cfgRow?.is_active === false ? 'disabled' : cfgRow?.provider_driver || 'mock',
      senderId: cfgRow?.sender_id || null,
      apiEndpoint: cfgRow?.api_endpoint || null,
      apiKey: null,
      testAllowlist: cfgRow?.test_allowlist || [],
      isActive: cfgRow ? cfgRow.is_active : true,
    };

    const driver = this.providerRegistry.get(config.providerDriver);
    const sendResult = await driver.send({
      accountId,
      to: notif.recipient_phone,
      text: notif.message_body,
      senderId: config.senderId,
      config,
    });

    const attemptCount = (
      await tx.query(
        'SELECT COALESCE(max(attempt_number), 0) + 1 AS next_num FROM notification_attempts WHERE account_id = $1 AND notification_id = $2',
        [accountId, notificationId],
      )
    ).rows[0].next_num;

    const attemptStatus = sendResult.success ? 'sent' : 'failed';

    await tx.query(
      `INSERT INTO notification_attempts(account_id, notification_id, attempt_number, channel, recipient, provider_driver, provider_reference, status, error_code, error_message, sent_at)
       VALUES($1, $2, $3, 'sms', $4, $5, $6, $7, $8, $9, $10)`,
      [
        accountId,
        notificationId,
        attemptCount,
        notif.recipient_phone,
        config.providerDriver,
        sendResult.providerReference || null,
        attemptStatus,
        sendResult.errorCode || null,
        sendResult.errorMessage || null,
        sendResult.success ? new Date() : null,
      ],
    );

    const newNotifStatus = sendResult.success ? 'sent' : 'failed';
    await tx.query(
      `UPDATE notifications SET status = $3, updated_at = now()
       WHERE account_id = $1 AND id = $2`,
      [accountId, notificationId, newNotifStatus],
    );

    await this.audit(tx, accountId, 'system', 'notification.attempted', 'notification', notificationId, requestId, {
      attempt: attemptCount,
      status: attemptStatus,
      providerReference: sendResult.providerReference,
    });
  }

  async retry(ctx: Context, id: string, key: string, requestId: string) {
    if (!ctx.accountId) throw denied();
    if (!ctx.isSuperAdmin && ctx.role !== 'landlord' && ctx.role !== 'accountant') throw denied();

    return this.db.tx(async (tx) => {
      const notif = (
        await tx.query('SELECT * FROM notifications WHERE account_id = $1 AND id = $2 FOR UPDATE', [
          ctx.accountId,
          id,
        ])
      ).rows[0];
      if (!notif) throw missing();
      if (notif.status !== 'failed') {
        throw bad('Only failed notifications can be retried');
      }

      await this.dispatchNotificationTx(tx, ctx.accountId!, id, requestId);

      const updated = (
        await tx.query('SELECT * FROM notifications WHERE account_id = $1 AND id = $2', [
          ctx.accountId,
          id,
        ])
      ).rows[0];

      return {
        id: updated.id,
        status: updated.status,
      };
    }, ctx.accountId);
  }

  async handleCallback(ctx: Context, input: CallbackData) {
    if (!ctx.accountId) throw denied();
    return this.db.tx(async (tx) => {
      const attempt = (
        await tx.query(
          'SELECT * FROM notification_attempts WHERE account_id = $1 AND provider_reference = $2 FOR UPDATE',
          [ctx.accountId, input.providerReference],
        )
      ).rows[0];
      if (!attempt) throw missing();

      await tx.query(
        `UPDATE notification_attempts
         SET status = $2, error_code = $3, error_message = $4, delivered_at = CASE WHEN $2 = 'delivered' THEN now() ELSE delivered_at END
         WHERE account_id = $5 AND id = $1`,
        [attempt.id, input.status, input.errorCode || null, input.errorMessage || null, ctx.accountId],
      );

      const notifStatus = input.status === 'delivered' ? 'delivered' : 'failed';
      await tx.query(
        `UPDATE notifications SET status = $2, updated_at = now() WHERE account_id = $3 AND id = $1`,
        [attempt.notification_id, notifStatus, ctx.accountId],
      );

      return { success: true, notificationId: attempt.notification_id, status: notifStatus };
    }, ctx.accountId);
  }

  async dispatchPaymentReceipt(
    tx: SqlClient,
    accountId: string,
    paymentId: string,
    tenantId: string,
    leaseId: string,
    amount: string,
    currency: string,
    receiptNumber: string,
    requestId: string,
  ) {
    const tenant = (
      await tx.query(
        'SELECT phone, state, archived_at FROM tenants WHERE account_id = $1 AND id = $2',
        [accountId, tenantId],
      )
    ).rows[0];

    if (!tenant || !tenant.phone || tenant.archived_at || tenant.state === 'blacklisted') {
      return;
    }

    const scheduleKey = `pay:${paymentId}:receipt`;
    const text = `Payment confirmed: ${currency} ${amount} received. Receipt #${receiptNumber}. Thank you.`;

    let insertedId: string | null = null;
    if (tx.dialect === 'mariadb') {
      const nid = randomUUID();
      const ins = await tx.query(
        `INSERT IGNORE INTO notifications(id, account_id, tenant_id, lease_id, payment_id, channel, event_type, recipient_phone, message_body, schedule_key, status)
         VALUES($1, $2, $3, $4, $5, 'sms', 'payment_receipt', $6, $7, $8, 'queued')`,
        [nid, accountId, tenantId, leaseId, paymentId, tenant.phone, text, scheduleKey],
      );
      if (ins.rowCount) insertedId = nid;
    } else {
      const inserted = await tx.query(
        `INSERT INTO notifications(account_id, tenant_id, lease_id, payment_id, channel, event_type, recipient_phone, message_body, schedule_key, status)
         VALUES($1, $2, $3, $4, 'sms', 'payment_receipt', $5, $6, $7, 'queued')
         ON CONFLICT (account_id, schedule_key) DO NOTHING
         RETURNING id`,
        [accountId, tenantId, leaseId, paymentId, tenant.phone, text, scheduleKey],
      );
      if (inserted.rowCount) insertedId = inserted.rows[0].id;
    }

    if (insertedId) {
      await this.dispatchNotificationTx(tx, accountId, insertedId, requestId);
    }
  }
}
