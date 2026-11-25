-- Phase 7 LP-28–LP-33. Cash recording, funds, allocations, deposits, financial closure, provider contract.
ALTER TABLE membership_grants DROP CONSTRAINT membership_grants_permission_code_check;
ALTER TABLE membership_grants ADD CONSTRAINT membership_grants_permission_code_check CHECK(permission_code IN(
'files.read','files.upload','files.identity','audit.read','foundation.read','ownership.read','ownership.manage','properties.read','properties.manage','ownership.activate',
'tenants.read','tenants.manage','tenants.identity','tenants.verify','tenants.invite','leases.read','leases.manage','leases.activate','leases.documents','moveouts.manage',
'invoices.read','invoices.generate','invoices.manage','invoices.correct',
'payments.read','payments.record','payments.refund','deposits.read','deposits.record','deposits.refund','moveouts.close'));

CREATE TABLE payment_counters(
 account_id uuid PRIMARY KEY REFERENCES landlord_accounts,
 next_number bigint NOT NULL CHECK(next_number>0)
);

CREATE TABLE payments(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid NOT NULL REFERENCES landlord_accounts,
 tenant_id uuid NOT NULL,
 lease_id uuid NOT NULL,
 property_id uuid NOT NULL,
 amount_received numeric(20,4) NOT NULL CHECK(amount_received>0),
 currency char(3) NOT NULL REFERENCES currencies,
 received_at timestamptz NOT NULL,
 method text NOT NULL CHECK(method IN('cash')),
 receipt_number varchar(60) NOT NULL,
 reference varchar(150),
 provider_event_id uuid,
 state text NOT NULL DEFAULT 'posted' CHECK(state IN('posted','reversed')),
 notes varchar(1000) NOT NULL DEFAULT '',
 recorded_by uuid NOT NULL REFERENCES users,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 UNIQUE(account_id,id),
 UNIQUE(account_id,receipt_number),
 UNIQUE(account_id,id,currency),
 FOREIGN KEY(account_id,tenant_id) REFERENCES tenants(account_id,id),
 FOREIGN KEY(account_id,lease_id,currency) REFERENCES leases(account_id,id,currency),
 FOREIGN KEY(account_id,property_id,currency) REFERENCES properties(account_id,id,currency)
);

CREATE TABLE payment_funds(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid NOT NULL,
 payment_id uuid NOT NULL,
 tenant_id uuid NOT NULL,
 property_id uuid NOT NULL,
 currency char(3) NOT NULL,
 purpose text NOT NULL CHECK(purpose IN('ordinary','advance')),
 original_amount numeric(20,4) NOT NULL CHECK(original_amount>0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(account_id,id),
 UNIQUE(account_id,id,currency),
 FOREIGN KEY(account_id,payment_id,currency) REFERENCES payments(account_id,id,currency),
 FOREIGN KEY(account_id,tenant_id) REFERENCES tenants(account_id,id),
 FOREIGN KEY(account_id,property_id,currency) REFERENCES properties(account_id,id,currency)
);

CREATE TABLE advance_period_reservations(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid NOT NULL,
 fund_id uuid NOT NULL,
 lease_id uuid NOT NULL,
 period_start date NOT NULL,
 end_exclusive date NOT NULL,
 reserved_amount numeric(20,4) NOT NULL CHECK(reserved_amount>0),
 state text NOT NULL DEFAULT 'active' CHECK(state IN('active','consumed','released')),
 release_authorization_id uuid,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(account_id,id),
 FOREIGN KEY(account_id,fund_id) REFERENCES payment_funds(account_id,id),
 FOREIGN KEY(account_id,lease_id) REFERENCES leases(account_id,id),
 CHECK(end_exclusive>period_start AND isfinite(period_start) AND isfinite(end_exclusive))
);

CREATE TABLE payment_allocations(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid NOT NULL,
 fund_id uuid NOT NULL,
 invoice_id uuid NOT NULL,
 invoice_line_id uuid NOT NULL,
 reservation_id uuid,
 amount numeric(20,4) NOT NULL CHECK(amount>0),
 direction smallint NOT NULL CHECK(direction IN(1,-1)),
 allocated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 recognition_date date NOT NULL,
 override_reason text,
 authorization_request_id uuid,
 reversal_of_id uuid,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(account_id,id),
 UNIQUE(account_id,reversal_of_id),
 FOREIGN KEY(account_id,fund_id) REFERENCES payment_funds(account_id,id),
 FOREIGN KEY(account_id,invoice_id,invoice_line_id) REFERENCES invoice_lines(account_id,invoice_id,id),
 FOREIGN KEY(account_id,reservation_id) REFERENCES advance_period_reservations(account_id,id),
 FOREIGN KEY(account_id,reversal_of_id) REFERENCES payment_allocations(account_id,id)
);

CREATE TABLE payment_refunds(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid NOT NULL,
 fund_id uuid NOT NULL,
 amount numeric(20,4) NOT NULL CHECK(amount>0),
 currency char(3) NOT NULL,
 refunded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 method text NOT NULL DEFAULT 'cash' CHECK(method IN('cash')),
 reference text,
 reason varchar(1000) NOT NULL CHECK(length(trim(reason))>=3),
 authorization_request_id uuid,
 reversal_of_id uuid,
 evidence_file_id uuid,
 state text NOT NULL DEFAULT 'posted' CHECK(state IN('posted','reversed')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(account_id,id),
 UNIQUE(account_id,reversal_of_id),
 FOREIGN KEY(account_id,fund_id,currency) REFERENCES payment_funds(account_id,id,currency),
 FOREIGN KEY(account_id,reversal_of_id) REFERENCES payment_refunds(account_id,id),
 FOREIGN KEY(account_id,evidence_file_id) REFERENCES files(account_id,id)
);

CREATE TABLE financial_correction_requests(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid NOT NULL,
 target_kind text NOT NULL CHECK(target_kind IN('payment','refund','deposit','write_off')),
 target_id uuid NOT NULL,
 action_kind text NOT NULL CHECK(action_kind IN('reversal','refund','write_off','override')),
 reason varchar(1000) NOT NULL CHECK(length(trim(reason))>=3),
 expected_version integer NOT NULL CHECK(expected_version>0),
 payload jsonb NOT NULL DEFAULT '{}',
 requested_by uuid NOT NULL REFERENCES users,
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN('pending','applied','rejected')),
 approved_by uuid REFERENCES users,
 approved_at timestamptz,
 decision_reason text,
 UNIQUE(account_id,id)
);

CREATE TABLE deposit_entries(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid NOT NULL,
 deposit_account_id uuid NOT NULL,
 type text NOT NULL CHECK(type IN('receipt','deduction','refund','transfer_in','transfer_out')),
 amount numeric(20,4) NOT NULL CHECK(amount>0),
 direction smallint NOT NULL CHECK(direction IN(1,-1)),
 effective_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 receipt_method text CHECK(receipt_method IS NULL OR receipt_method IN('cash')),
 reference varchar(150),
 reason varchar(1000) NOT NULL DEFAULT '',
 authorization_request_id uuid,
 move_out_id uuid,
 transfer_pair_id uuid,
 reversal_of_id uuid,
 evidence_file_id uuid,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(account_id,id),
 UNIQUE(account_id,reversal_of_id),
 FOREIGN KEY(account_id,deposit_account_id) REFERENCES deposit_accounts(account_id,id),
 FOREIGN KEY(account_id,move_out_id) REFERENCES move_outs(account_id,id),
 FOREIGN KEY(account_id,transfer_pair_id) REFERENCES deposit_entries(account_id,id),
 FOREIGN KEY(account_id,reversal_of_id) REFERENCES deposit_entries(account_id,id),
 FOREIGN KEY(account_id,evidence_file_id) REFERENCES files(account_id,id),
 CHECK((type IN('receipt','transfer_in') AND direction=1) OR (type IN('deduction','refund','transfer_out') AND direction=-1))
);

CREATE TABLE receipts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid NOT NULL REFERENCES landlord_accounts,
 receipt_number varchar(60) NOT NULL,
 payment_id uuid,
 deposit_entry_id uuid,
 snapshot jsonb NOT NULL CHECK(jsonb_typeof(snapshot)='object'),
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(account_id,id),
 UNIQUE(account_id,receipt_number),
 UNIQUE(account_id,payment_id),
 UNIQUE(account_id,deposit_entry_id),
 FOREIGN KEY(account_id,payment_id) REFERENCES payments(account_id,id),
 FOREIGN KEY(account_id,deposit_entry_id) REFERENCES deposit_entries(account_id,id),
 CHECK((payment_id IS NOT NULL AND deposit_entry_id IS NULL) OR (payment_id IS NULL AND deposit_entry_id IS NOT NULL))
);

CREATE TABLE provider_configs(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid NOT NULL REFERENCES landlord_accounts,
 provider_code varchar(50) NOT NULL,
 is_active boolean NOT NULL DEFAULT false,
 config jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 version integer NOT NULL DEFAULT 1,
 UNIQUE(account_id,id),
 UNIQUE(account_id,provider_code)
);

CREATE TABLE provider_events(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid NOT NULL REFERENCES landlord_accounts,
 provider_config_id uuid NOT NULL,
 event_reference varchar(150) NOT NULL,
 transaction_reference varchar(150) NOT NULL,
 verification_state text NOT NULL CHECK(verification_state IN('verified','duplicate','rejected')),
 payload_hash text NOT NULL,
 amount numeric(20,4),
 currency char(3),
 payment_id uuid,
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 processed_at timestamptz,
 UNIQUE(account_id,id),
 FOREIGN KEY(account_id,provider_config_id) REFERENCES provider_configs(account_id,id),
 UNIQUE(account_id,provider_config_id,event_reference),
 UNIQUE(account_id,provider_config_id,transaction_reference)
);

CREATE INDEX payment_scope ON payments(account_id,lease_id,tenant_id,state,id);
CREATE INDEX payment_fund_scope ON payment_funds(account_id,payment_id,purpose,id);
CREATE INDEX payment_allocation_scope ON payment_allocations(account_id,invoice_id,invoice_line_id,fund_id);
CREATE INDEX deposit_entry_scope ON deposit_entries(account_id,deposit_account_id,type,effective_at);

CREATE OR REPLACE VIEW deposit_balance_projection WITH(security_invoker=true) AS
SELECT da.account_id, da.id AS deposit_account_id, da.lease_id, da.currency,
 da.initial_expected_amount,
 COALESCE(sum(CASE WHEN e.type='receipt' THEN e.amount ELSE 0 END),0)::numeric(20,4) AS net_received,
 COALESCE(sum(CASE WHEN e.type='deduction' THEN e.amount ELSE 0 END),0)::numeric(20,4) AS net_deducted,
 COALESCE(sum(CASE WHEN e.type='refund' THEN e.amount ELSE 0 END),0)::numeric(20,4) AS net_refunded,
 COALESCE(sum(CASE WHEN e.type='transfer_in' THEN e.amount ELSE 0 END),0)::numeric(20,4) AS net_transferred_in,
 COALESCE(sum(CASE WHEN e.type='transfer_out' THEN e.amount ELSE 0 END),0)::numeric(20,4) AS net_transferred_out,
 COALESCE(sum(e.direction * e.amount),0)::numeric(20,4) AS held_balance,
 GREATEST(0, da.initial_expected_amount - COALESCE(sum(CASE WHEN e.type IN('receipt','transfer_in') THEN e.amount ELSE 0 END),0))::numeric(20,4) AS expected_outstanding
FROM deposit_accounts da
LEFT JOIN deposit_entries e ON e.account_id=da.account_id AND e.deposit_account_id=da.id
GROUP BY da.account_id, da.id, da.lease_id, da.currency, da.initial_expected_amount;

CREATE OR REPLACE VIEW invoice_balance_projection WITH(security_invoker=true) AS
 SELECT i.account_id,i.id AS invoice_id,
  b.net_charges::numeric(20,4),
  COALESCE(al.net_allocated,0)::numeric(20,4) AS net_allocated,
  GREATEST(0, b.net_charges - COALESCE(al.net_allocated,0))::numeric(20,4) AS balance,
  GREATEST(0, b.unpaid_rent - COALESCE(al.rent_allocated,0))::numeric(20,4) AS unpaid_rent,
  GREATEST(0, b.other_charges - COALESCE(al.other_allocated,0))::numeric(20,4) AS other_charges,
  GREATEST(0, b.late_fees - COALESCE(al.fee_allocated,0))::numeric(20,4) AS late_fees
 FROM rent_invoices i
 CROSS JOIN LATERAL(
  SELECT COALESCE(sum(l.amount+COALESCE(a.adjusted,0)),0) AS net_charges,
   COALESCE(sum(l.amount+COALESCE(a.adjusted,0)) FILTER(WHERE l.component='rent'),0) AS unpaid_rent,
   COALESCE(sum(l.amount+COALESCE(a.adjusted,0)) FILTER(WHERE l.component='additional_charge'),0) AS other_charges,
   COALESCE(sum(l.amount+COALESCE(a.adjusted,0)) FILTER(WHERE l.component='late_fee'),0) AS late_fees
  FROM invoice_lines l LEFT JOIN LATERAL(
   SELECT sum(signed_amount) AS adjusted FROM invoice_adjustments a WHERE a.account_id=l.account_id AND a.line_id=l.id
  ) a ON true WHERE l.account_id=i.account_id AND l.invoice_id=i.id
 ) b
 LEFT JOIN LATERAL(
  SELECT
   sum(pa.direction * pa.amount) AS net_allocated,
   sum(pa.direction * pa.amount) FILTER(WHERE il.component='rent') AS rent_allocated,
   sum(pa.direction * pa.amount) FILTER(WHERE il.component='additional_charge') AS other_allocated,
   sum(pa.direction * pa.amount) FILTER(WHERE il.component='late_fee') AS fee_allocated
  FROM payment_allocations pa
  JOIN invoice_lines il ON il.account_id=pa.account_id AND il.id=pa.invoice_line_id
  WHERE pa.account_id=i.account_id AND pa.invoice_id=i.id
 ) al ON true;

CREATE FUNCTION phase7_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'immutable financial history' USING ERRCODE='23514';END;$$;

CREATE TRIGGER receipt_immutable BEFORE UPDATE OR DELETE ON receipts FOR EACH ROW EXECUTE FUNCTION phase7_immutable();
CREATE TRIGGER allocation_immutable BEFORE UPDATE OR DELETE ON payment_allocations FOR EACH ROW EXECUTE FUNCTION phase7_immutable();
CREATE TRIGGER fund_immutable BEFORE UPDATE OR DELETE ON payment_funds FOR EACH ROW EXECUTE FUNCTION phase7_immutable();
CREATE TRIGGER deposit_entry_immutable BEFORE UPDATE OR DELETE ON deposit_entries FOR EACH ROW EXECUTE FUNCTION phase7_immutable();

CREATE FUNCTION guard_deposit_entry() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE held numeric(20,4);
BEGIN
  SELECT COALESCE(sum(direction * amount),0) + (NEW.direction * NEW.amount)
  INTO held FROM deposit_entries WHERE account_id=NEW.account_id AND deposit_account_id=NEW.deposit_account_id;
  IF held < 0 THEN RAISE EXCEPTION 'deposit held balance cannot be negative' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END;$$;
CREATE TRIGGER deposit_entry_balance_guard BEFORE INSERT ON deposit_entries FOR EACH ROW EXECUTE FUNCTION guard_deposit_entry();

CREATE OR REPLACE FUNCTION phase7_moveout_check_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RETURN NEW;
END;$$;
DROP TRIGGER IF EXISTS moveout_check_guard ON move_out_checks;
CREATE TRIGGER moveout_check_guard BEFORE INSERT OR UPDATE ON move_out_checks FOR EACH ROW EXECUTE FUNCTION phase7_moveout_check_guard();

CREATE OR REPLACE FUNCTION phase7_moveout_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE l leases%ROWTYPE; today date; pending_cnt integer;
BEGIN
  PERFORM 1 FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
  SELECT * INTO l FROM leases WHERE account_id=NEW.account_id AND id=NEW.lease_id;
  SELECT (clock_timestamp() AT TIME ZONE timezone)::date INTO today FROM properties WHERE account_id=l.account_id AND id=l.property_id;
  IF l.state<>'active' OR NEW.notice_on<l.start_on OR NEW.notice_on>today OR (NEW.actual_vacating_on IS NOT NULL AND NEW.actual_vacating_on>today)
  THEN RAISE EXCEPTION 'valid notice and vacating dates required' USING ERRCODE='23514'; END IF;

  IF TG_OP='UPDATE' AND (NEW.id,NEW.account_id,NEW.lease_id) IS DISTINCT FROM(OLD.id,OLD.account_id,OLD.lease_id)
  THEN RAISE EXCEPTION 'immutable moveout binding' USING ERRCODE='23514'; END IF;

  IF NEW.state='completed' THEN
    IF NEW.actual_vacating_on IS NULL THEN RAISE EXCEPTION 'actual vacating date required for completion' USING ERRCODE='23514'; END IF;
    IF NEW.completed_by IS NULL OR NEW.completed_at IS NULL THEN RAISE EXCEPTION 'completion actor and timestamp required' USING ERRCODE='23514'; END IF;
    SELECT count(*) INTO pending_cnt FROM move_out_checks WHERE account_id=NEW.account_id AND move_out_id=NEW.id AND state<>'reviewed';
    IF pending_cnt > 0 THEN RAISE EXCEPTION 'all financial and availability checks must be reviewed before completion' USING ERRCODE='23514'; END IF;
  END IF;
  RETURN NEW;
END;$$;
DROP TRIGGER IF EXISTS moveout_guard ON move_outs;
CREATE TRIGGER moveout_guard BEFORE INSERT OR UPDATE ON move_outs FOR EACH ROW EXECUTE FUNCTION phase7_moveout_guard();

CREATE OR REPLACE FUNCTION guard_lease_write() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE local_today date;parent properties%ROWTYPE;prior leases%ROWTYPE;
BEGIN
 PERFORM 1 FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
 SELECT * INTO parent FROM properties WHERE account_id=NEW.account_id AND id=NEW.property_id;
 local_today:=(clock_timestamp() AT TIME ZONE parent.timezone)::date;
 IF NOT EXISTS(SELECT 1 FROM protected_resources WHERE account_id=NEW.account_id AND id=NEW.id AND parent_kind='lease' AND access_class='staff' AND owner_user_id IS NULL)
 THEN RAISE EXCEPTION 'typed lease parent required' USING ERRCODE='23514';END IF;
 IF TG_OP='INSERT' AND NEW.state<>'draft' THEN RAISE EXCEPTION 'create draft first' USING ERRCODE='23514';END IF;
 IF TG_OP='UPDATE' THEN
  IF (NEW.id,NEW.account_id,NEW.tenant_id,NEW.unit_id,NEW.property_id,NEW.currency,NEW.previous_lease_id) IS DISTINCT FROM(OLD.id,OLD.account_id,OLD.tenant_id,OLD.unit_id,OLD.property_id,OLD.currency,OLD.previous_lease_id)
  THEN RAISE EXCEPTION 'immutable lease binding' USING ERRCODE='23514';END IF;
  IF OLD.state='cancelled' THEN RAISE EXCEPTION 'cancelled draft immutable' USING ERRCODE='23514';END IF;
  IF OLD.state='terminated' THEN RAISE EXCEPTION 'terminated lease immutable' USING ERRCODE='23514';END IF;
  IF OLD.state='active' THEN
    IF NEW.state='terminated' THEN
      IF NEW.closed_at IS NULL OR NOT EXISTS(SELECT 1 FROM move_outs WHERE account_id=NEW.account_id AND lease_id=NEW.id AND state='completed')
      THEN RAISE EXCEPTION 'authorized move-out completion required for lease termination' USING ERRCODE='23514';END IF;
      IF (NEW.start_on,NEW.end_exclusive,NEW.activated_by,NEW.activated_at,NEW.base_terms_id) IS DISTINCT FROM(OLD.start_on,OLD.end_exclusive,OLD.activated_by,OLD.activated_at,OLD.base_terms_id)
      THEN RAISE EXCEPTION 'committed lease terms immutable at termination' USING ERRCODE='23514';END IF;
    ELSIF (NEW.start_on,NEW.end_exclusive,NEW.state,NEW.activated_by,NEW.activated_at,NEW.base_terms_id) IS DISTINCT FROM(OLD.start_on,OLD.end_exclusive,OLD.state,OLD.activated_by,OLD.activated_at,OLD.base_terms_id)
    THEN RAISE EXCEPTION 'committed lease terms/lifecycle require controlled versions' USING ERRCODE='23514';END IF;
  END IF;
 END IF;
 IF NEW.state='active' AND (TG_OP='INSERT' OR OLD.state<>'active') THEN
  IF parent.state<>'active' OR NOT EXISTS(SELECT 1 FROM units WHERE account_id=NEW.account_id AND id=NEW.unit_id AND state='active')
    OR NOT EXISTS(SELECT 1 FROM tenants WHERE account_id=NEW.account_id AND id=NEW.tenant_id AND archived_at IS NULL AND state<>'blacklisted')
  THEN RAISE EXCEPTION 'active eligible property unit tenant required' USING ERRCODE='23514';END IF;
  IF NOT tenant_identity_ready(NEW.account_id,NEW.tenant_id) THEN RAISE EXCEPTION 'current identity readiness required' USING ERRCODE='23514';END IF;
  IF NOT EXISTS(SELECT 1 FROM ownership_arrangements WHERE account_id=NEW.account_id AND property_id=NEW.property_id AND state IN('active','retired') AND effective_from<=NEW.start_on AND (effective_to IS NULL OR effective_to>NEW.start_on))
  THEN RAISE EXCEPTION 'ownership coverage required' USING ERRCODE='23514';END IF;
  IF NEW.current_terms_id IS NULL OR NEW.base_terms_id IS DISTINCT FROM NEW.current_terms_id THEN RAISE EXCEPTION 'reviewed terms required' USING ERRCODE='23514';END IF;
  IF NEW.previous_lease_id IS NOT NULL THEN
   SELECT * INTO prior FROM leases WHERE account_id=NEW.account_id AND id=NEW.previous_lease_id;
   IF prior.state<>'active' OR prior.end_exclusive IS NULL OR prior.end_exclusive<>NEW.start_on OR
     (prior.tenant_id,prior.unit_id,prior.property_id,prior.currency) IS DISTINCT FROM(NEW.tenant_id,NEW.unit_id,NEW.property_id,NEW.currency)
   THEN RAISE EXCEPTION 'renewal must match predecessor continuity' USING ERRCODE='23514';END IF;
  END IF;
 END IF;
 RETURN NEW;
END;$$;



DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['payment_counters','payments','payment_funds','advance_period_reservations','payment_allocations','payment_refunds','financial_correction_requests','deposit_entries','receipts','provider_configs','provider_events'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('DROP POLICY IF EXISTS p ON %I',t);
  EXECUTE format('DROP POLICY IF EXISTS account_scope ON %I',t);
   EXECUTE format('CREATE POLICY account_scope ON %I USING (account_id=NULLIF(current_setting(''app.account_id'',true),'''')::uuid) WITH CHECK (account_id=NULLIF(current_setting(''app.account_id'',true),'''')::uuid)',t);
 END LOOP;
END;$$;
