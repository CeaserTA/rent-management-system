CREATE TABLE sms_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES landlord_accounts ON DELETE RESTRICT,
  provider_driver text NOT NULL DEFAULT 'mock' CHECK (provider_driver IN ('mock', 'generic_http', 'disabled')),
  sender_id varchar(20),
  api_endpoint text,
  api_key_hash text,
  test_allowlist text[] NOT NULL DEFAULT '{}',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1,
  UNIQUE(account_id)
);

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES landlord_accounts ON DELETE RESTRICT,
  tenant_id uuid REFERENCES tenants ON DELETE RESTRICT,
  lease_id uuid REFERENCES leases ON DELETE RESTRICT,
  invoice_id uuid REFERENCES rent_invoices ON DELETE RESTRICT,
  payment_id uuid REFERENCES payments ON DELETE RESTRICT,
  channel text NOT NULL DEFAULT 'sms' CHECK (channel IN ('sms', 'email')),
  event_type text NOT NULL CHECK (event_type IN ('upcoming_rent_reminder', 'due_date_reminder', 'grace_period_notice', 'overdue_notice', 'late_fee_notice', 'payment_receipt', 'manual_notice')),
  recipient_phone varchar(32) NOT NULL,
  message_body text NOT NULL,
  schedule_key text,
  scheduled_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'delivered', 'failed', 'suppressed')),
  suppress_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(account_id, schedule_key)
);

CREATE TABLE notification_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES landlord_accounts ON DELETE RESTRICT,
  notification_id uuid NOT NULL REFERENCES notifications ON DELETE RESTRICT,
  attempt_number integer NOT NULL DEFAULT 1,
  channel text NOT NULL DEFAULT 'sms',
  recipient varchar(64) NOT NULL,
  provider_driver text NOT NULL,
  provider_reference text,
  status text NOT NULL CHECK (status IN ('pending', 'sent', 'delivered', 'failed', 'undelivered')),
  error_code text,
  error_message text,
  sent_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- RLS policies
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['sms_configs', 'notifications', 'notification_attempts'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS account_scope ON %I', t);
    EXECUTE format('CREATE POLICY account_scope ON %I USING (account_id = NULLIF(current_setting(''app.account_id'', true), '''')::uuid) WITH CHECK (account_id = NULLIF(current_setting(''app.account_id'', true), '''')::uuid)', t);
  END LOOP;
END;$$;
