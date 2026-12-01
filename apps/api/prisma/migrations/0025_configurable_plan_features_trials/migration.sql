-- CR-010. Catalog changes do not reset a subscription's original trial clock.
ALTER TABLE platform_pricing_catalog ADD COLUMN expiry_mode text NOT NULL DEFAULT 'read_only' CHECK(expiry_mode IN('read_only','blocked','notice'));
DO $$ DECLARE items jsonb='[]';p jsonb;included jsonb;starter jsonb;growth jsonb;portfolio jsonb;BEGIN
 starter='[{"key":"buildings","label":"Building and unit records"},{"key":"tenants","label":"Tenant contacts and documents"},{"key":"leases","label":"Lease management"},{"key":"invoices","label":"Rent invoices and outstanding balances"},{"key":"cash_records","label":"Cash payments and PDF receipts"},{"key":"deposits","label":"Deposit records"},{"key":"expenses","label":"Expense records"},{"key":"dashboard","label":"Dashboard and occupancy overview"},{"key":"support","label":"In-app support"}]';
 growth=starter||'[{"key":"team","label":"Accountant and assistant access"},{"key":"approvals","label":"Staff approval workflows"},{"key":"tenant_portal","label":"Tenant portal access"},{"key":"reminders","label":"Rent reminders"},{"key":"reports","label":"Detailed financial and building reports"},{"key":"exports","label":"CSV and PDF report exports"}]';
 portfolio=growth||'[{"key":"joint_ownership","label":"Joint ownership and share history"},{"key":"coowner_access","label":"Controlled co-owner access"},{"key":"ownership_reports","label":"Income and expenses by ownership share"},{"key":"accounting_tax","label":"Accounting and tax summaries"},{"key":"report_snapshots","label":"Saved issued report snapshots"},{"key":"audit","label":"Detailed activity and audit history"}]';
 FOR p IN SELECT jsonb_array_elements(plans) FROM platform_pricing_catalog WHERE singleton LOOP
  included=CASE p->>'id' WHEN 'starter' THEN starter WHEN 'growth' THEN growth ELSE portfolio END;
  p=p||jsonb_build_object('capabilities',included,'trialMonths',CASE WHEN p->>'id'='starter' THEN 1 ELSE 0 END,'ctaLabel',CASE WHEN p->>'id'='starter' THEN 'Try free' ELSE 'Start a Starter trial' END);
  IF p->>'id'='starter' THEN
   p=p||jsonb_build_object('monthly',NULL,'annually',NULL);
   IF p->>'description'='Your landlord workspace, free to get started.' THEN p=p||jsonb_build_object('description','Your rental essentials, with a one-month free trial.');END IF;
  END IF;
  items=items||jsonb_build_array(p);
 END LOOP;
 UPDATE platform_pricing_catalog SET plans=items,version=version+1,updated_at=clock_timestamp() WHERE singleton;
END $$;
CREATE TABLE account_subscriptions(
 account_id uuid PRIMARY KEY REFERENCES landlord_accounts,plan_id text NOT NULL CHECK(plan_id IN('starter','growth','portfolio')),
 access_kind text NOT NULL CHECK(access_kind IN('trial','active')),starts_at timestamptz NOT NULL,ends_at timestamptz NOT NULL CHECK(ends_at>starts_at),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),assigned_by uuid REFERENCES users,updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE account_subscription_events(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL REFERENCES landlord_accounts,
 plan_id text NOT NULL,access_kind text NOT NULL,starts_at timestamptz NOT NULL,ends_at timestamptz NOT NULL,
 actor_user_id uuid REFERENCES users,reason text NOT NULL,request_id uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER subscription_events_immutable BEFORE UPDATE OR DELETE ON account_subscription_events FOR EACH ROW EXECUTE FUNCTION immutable_history();
INSERT INTO account_subscriptions(account_id,plan_id,access_kind,starts_at,ends_at)
 SELECT account_id,'starter','trial',created_at,((created_at AT TIME ZONE 'UTC')+interval '1 month') AT TIME ZONE 'UTC' FROM public_signup_requests;
DO $$ DECLARE name text;BEGIN
 FOREACH name IN ARRAY ARRAY['account_subscriptions','account_subscription_events'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',name);EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',name);
  EXECUTE format('CREATE POLICY account_scope ON %I USING(account_id=NULLIF(current_setting(''app.account_id'',true),'''')::uuid) WITH CHECK(account_id=NULLIF(current_setting(''app.account_id'',true),'''')::uuid)',name);
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='rental_accounts') THEN
  GRANT SELECT,INSERT,UPDATE ON account_subscriptions TO rental_accounts;
  GRANT SELECT,INSERT ON account_subscription_events TO rental_accounts;
 END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='rental_api') THEN GRANT SELECT ON account_subscriptions,platform_pricing_catalog TO rental_api;END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='rental_worker') THEN GRANT SELECT ON account_subscriptions,platform_pricing_catalog TO rental_worker;END IF;
END $$;
