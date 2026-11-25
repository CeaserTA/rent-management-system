-- Phase 6 LP-25–LP-27. Canonical posting, immutable financial sources and durable local/queue work.
ALTER TABLE membership_grants DROP CONSTRAINT membership_grants_permission_code_check;
ALTER TABLE membership_grants ADD CONSTRAINT membership_grants_permission_code_check CHECK(permission_code IN(
'files.read','files.upload','files.identity','audit.read','foundation.read','ownership.read','ownership.manage','properties.read','properties.manage','ownership.activate',
'tenants.read','tenants.manage','tenants.identity','tenants.verify','tenants.invite','leases.read','leases.manage','leases.activate','leases.documents','moveouts.manage',
'invoices.read','invoices.generate','invoices.manage','invoices.correct'));

CREATE TABLE invoice_counters(account_id uuid PRIMARY KEY REFERENCES landlord_accounts,next_number bigint NOT NULL CHECK(next_number>0));
CREATE TABLE billing_periods(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,lease_id uuid NOT NULL,terms_version_id uuid NOT NULL,
 period_index integer NOT NULL CHECK(period_index>=0),period_start date NOT NULL,end_exclusive date NOT NULL,full_end_exclusive date NOT NULL,
 scheduled_issue_on date NOT NULL,due_on date NOT NULL,grace_end_on date NOT NULL,currency char(3) NOT NULL,rent_amount numeric(20,4) NOT NULL CHECK(rent_amount>=0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),UNIQUE(account_id,id),UNIQUE(account_id,lease_id,period_index),UNIQUE(account_id,lease_id,period_start),
 UNIQUE(account_id,id,lease_id),FOREIGN KEY(account_id,lease_id,terms_version_id) REFERENCES lease_terms_versions(account_id,lease_id,id),
 FOREIGN KEY(account_id,lease_id,currency) REFERENCES leases(account_id,id,currency),
 CHECK(isfinite(period_start) AND isfinite(end_exclusive) AND isfinite(full_end_exclusive) AND end_exclusive>period_start AND full_end_exclusive>=end_exclusive)
);
CREATE TABLE rent_invoices(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,billing_period_id uuid NOT NULL,lease_id uuid NOT NULL,tenant_id uuid NOT NULL,unit_id uuid NOT NULL,property_id uuid NOT NULL,
 currency char(3) NOT NULL,invoice_number varchar(60) NOT NULL,issue_on date NOT NULL,due_on date NOT NULL,grace_end_on date NOT NULL,
 document_state text NOT NULL DEFAULT 'issued' CHECK(document_state IN('issued','void','waived')),calculation_snapshot jsonb NOT NULL CHECK(jsonb_typeof(calculation_snapshot)='object'),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(account_id,id),UNIQUE(account_id,invoice_number),UNIQUE(account_id,billing_period_id),UNIQUE(account_id,id,currency),
 FOREIGN KEY(account_id,billing_period_id,lease_id) REFERENCES billing_periods(account_id,id,lease_id),
 FOREIGN KEY(account_id,lease_id) REFERENCES leases(account_id,id),FOREIGN KEY(account_id,tenant_id) REFERENCES tenants(account_id,id),
 FOREIGN KEY(account_id,unit_id,property_id) REFERENCES units(account_id,id,property_id),FOREIGN KEY(account_id,property_id,currency) REFERENCES properties(account_id,id,currency)
);
CREATE TABLE invoice_lines(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,invoice_id uuid NOT NULL,line_number integer NOT NULL CHECK(line_number>0),
 component text NOT NULL CHECK(component IN('rent','additional_charge','late_fee')),description varchar(255) NOT NULL CHECK(length(trim(description))>0),
 amount numeric(20,4) NOT NULL CHECK(amount>=0),currency char(3) NOT NULL,source_id uuid,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),UNIQUE(account_id,id),UNIQUE(account_id,invoice_id,id),UNIQUE(account_id,invoice_id,line_number),
 FOREIGN KEY(account_id,invoice_id,currency) REFERENCES rent_invoices(account_id,id,currency)
);
CREATE UNIQUE INDEX one_invoice_rent ON invoice_lines(account_id,invoice_id) WHERE component='rent';
CREATE UNIQUE INDEX one_invoice_fee_line ON invoice_lines(account_id,invoice_id) WHERE component='late_fee';
CREATE TABLE invoice_correction_requests(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,invoice_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN('void','waive','adjustment','fee_waiver')),line_id uuid,signed_amount numeric(20,4),
 reason varchar(1000) NOT NULL CHECK(length(trim(reason))>=3),expected_invoice_version integer NOT NULL CHECK(expected_invoice_version>0),
 requested_by uuid NOT NULL REFERENCES users,requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN('pending','applied','rejected')),approved_by uuid REFERENCES users,approved_at timestamptz,
 UNIQUE(account_id,id),UNIQUE(account_id,invoice_id,id),FOREIGN KEY(account_id,invoice_id) REFERENCES rent_invoices(account_id,id),
 FOREIGN KEY(account_id,invoice_id,line_id) REFERENCES invoice_lines(account_id,invoice_id,id),
 CHECK((kind='adjustment' AND line_id IS NOT NULL AND signed_amount IS NOT NULL AND signed_amount<>0) OR (kind<>'adjustment' AND signed_amount IS NULL)),
 CHECK((state='pending' AND approved_by IS NULL AND approved_at IS NULL) OR(state<>'pending' AND approved_by IS NOT NULL AND approved_at IS NOT NULL))
);
CREATE TABLE invoice_adjustments(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,invoice_id uuid NOT NULL,line_id uuid NOT NULL,currency char(3) NOT NULL,
 signed_amount numeric(20,4) NOT NULL CHECK(signed_amount<>0),authorization_request_id uuid NOT NULL,posting_date date NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(account_id,authorization_request_id,line_id),FOREIGN KEY(account_id,invoice_id,line_id) REFERENCES invoice_lines(account_id,invoice_id,id),
 FOREIGN KEY(account_id,invoice_id,authorization_request_id) REFERENCES invoice_correction_requests(account_id,invoice_id,id),
 FOREIGN KEY(account_id,invoice_id,currency) REFERENCES rent_invoices(account_id,id,currency)
);
CREATE TABLE late_fee_assessments(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,invoice_id uuid NOT NULL,line_id uuid NOT NULL,terms_version_id uuid NOT NULL,
 applied_on date NOT NULL,rule_type text NOT NULL CHECK(rule_type IN('fixed','percentage')),rule_value numeric(20,4) NOT NULL CHECK(rule_value>0),
 unpaid_rent_base numeric(20,4) NOT NULL CHECK(unpaid_rent_base>0),fee_amount numeric(20,4) NOT NULL CHECK(fee_amount>=0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),UNIQUE(account_id,id),UNIQUE(account_id,invoice_id),
 FOREIGN KEY(account_id,invoice_id,line_id) REFERENCES invoice_lines(account_id,invoice_id,id) DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(account_id,terms_version_id) REFERENCES lease_terms_versions(account_id,id)
);
CREATE TABLE invoice_events(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,invoice_id uuid NOT NULL,event_type text NOT NULL,
 actor_user_id uuid REFERENCES users,process_identity text,reason text NOT NULL,safe_change jsonb NOT NULL DEFAULT '{}',
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),FOREIGN KEY(account_id,invoice_id) REFERENCES rent_invoices(account_id,id),
 CHECK((actor_user_id IS NULL)<>(process_identity IS NULL))
);
CREATE TABLE billing_work(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,lease_id uuid NOT NULL,
 requested_revision integer NOT NULL DEFAULT 1,state text NOT NULL DEFAULT 'pending' CHECK(state IN('pending','idle','working','failed')),
 next_run_at timestamptz NOT NULL DEFAULT clock_timestamp(),lease_owner uuid,leased_until timestamptz,attempts integer NOT NULL DEFAULT 0,
 last_completed_at timestamptz,last_error_code text,UNIQUE(account_id,id),UNIQUE(account_id,lease_id),
 FOREIGN KEY(account_id,lease_id) REFERENCES leases(account_id,id)
);
CREATE INDEX billing_claim_due ON billing_work(next_run_at,id);
CREATE INDEX invoice_scope ON rent_invoices(account_id,lease_id,document_state,id);
CREATE INDEX invoice_tenant ON rent_invoices(account_id,tenant_id,id);
CREATE VIEW invoice_balance_projection WITH(security_invoker=true) AS
 SELECT i.account_id,i.id AS invoice_id,COALESCE(sum(n.net),0)::numeric(20,4) AS net_charges,0::numeric(20,4) AS net_allocated,
 COALESCE(sum(n.net),0)::numeric(20,4) AS balance,
 COALESCE(sum(n.net) FILTER(WHERE n.component='rent'),0)::numeric(20,4) AS unpaid_rent,
 COALESCE(sum(n.net) FILTER(WHERE n.component='additional_charge'),0)::numeric(20,4) AS other_charges,
 COALESCE(sum(n.net) FILTER(WHERE n.component='late_fee'),0)::numeric(20,4) AS late_fees
 FROM rent_invoices i LEFT JOIN(
 SELECT l.account_id,l.invoice_id,l.component,l.amount+COALESCE((SELECT sum(a.signed_amount) FROM invoice_adjustments a WHERE a.account_id=l.account_id AND a.line_id=l.id),0) AS net
 FROM invoice_lines l) n ON n.account_id=i.account_id AND n.invoice_id=i.id GROUP BY i.account_id,i.id;

CREATE FUNCTION billing_period_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE l leases%ROWTYPE;t lease_terms_versions%ROWTYPE;selected uuid;next_date date;start_date date;due date;month_count integer;precision smallint;amount numeric;today date;
BEGIN
 PERFORM 1 FROM landlord_accounts WHERE id=NEW.account_id AND state='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'active account required' USING ERRCODE='23514';END IF;
 SELECT * INTO l FROM leases WHERE account_id=NEW.account_id AND id=NEW.lease_id;
 IF l.state<>'active' THEN RAISE EXCEPTION 'committed billable lease required' USING ERRCODE='23514';END IF;
 SELECT * INTO t FROM lease_terms_versions WHERE account_id=l.account_id AND id=l.base_terms_id;
 month_count:=CASE t.billing_cycle WHEN 'monthly' THEN 1 WHEN 'quarterly' THEN 3 WHEN 'semi_annual' THEN 6 WHEN 'annual' THEN 12 ELSE 0 END;
 IF t.billing_cycle='weekly' THEN start_date:=l.start_on+7*NEW.period_index;next_date:=l.start_on+7*(NEW.period_index+1);
 ELSE start_date:=(l.start_on+make_interval(months=>month_count*NEW.period_index))::date;next_date:=(l.start_on+make_interval(months=>month_count*(NEW.period_index+1)))::date;END IF;
 SELECT id INTO selected FROM lease_terms_versions WHERE account_id=l.account_id AND lease_id=l.id AND (id=l.base_terms_id OR source_kind='amendment') AND effective_from<=start_date ORDER BY effective_from DESC,version_number DESC LIMIT 1;
 SELECT * INTO t FROM lease_terms_versions WHERE account_id=l.account_id AND id=selected;
 SELECT (clock_timestamp() AT TIME ZONE timezone)::date INTO today FROM properties WHERE account_id=l.account_id AND id=l.property_id;
 IF selected IS NULL OR NEW.terms_version_id<>selected OR NEW.period_start<>start_date OR NEW.full_end_exclusive<>next_date OR NEW.end_exclusive<>LEAST(COALESCE(l.end_exclusive,next_date),next_date)
  OR NEW.period_start>=COALESCE(l.end_exclusive,'infinity'::date) OR NEW.scheduled_issue_on<>start_date-7 OR NEW.scheduled_issue_on>today
 THEN RAISE EXCEPTION 'canonical eligible billing period/terms required' USING ERRCODE='23514';END IF;
 IF t.billing_cycle='weekly' THEN due:=start_date;
 ELSE due:=date_trunc('month',start_date)::date+LEAST(t.due_day,extract(day from(date_trunc('month',start_date)+interval '1 month - 1 day'))::integer)-1;END IF;
 SELECT minor_units INTO precision FROM currencies WHERE code=NEW.currency;
 amount:=t.rent;
 IF t.proration_rule='actual_days' THEN amount:=round(t.rent*(NEW.end_exclusive-start_date)::numeric/(next_date-start_date),precision);END IF;
 IF NEW.currency<>l.currency OR NEW.due_on<>due OR NEW.grace_end_on<>due+t.grace_days OR NEW.rent_amount<>amount
 THEN RAISE EXCEPTION 'billing calculation mismatch' USING ERRCODE='23514';END IF;RETURN NEW;
END;$$;
CREATE TRIGGER period_guard BEFORE INSERT ON billing_periods FOR EACH ROW EXECUTE FUNCTION billing_period_guard();
CREATE TRIGGER period_immutable BEFORE UPDATE OR DELETE ON billing_periods FOR EACH ROW EXECUTE FUNCTION phase5_immutable();
CREATE TRIGGER invoice_line_immutable BEFORE UPDATE OR DELETE ON invoice_lines FOR EACH ROW EXECUTE FUNCTION phase5_immutable();
CREATE TRIGGER adjustment_immutable BEFORE UPDATE OR DELETE ON invoice_adjustments FOR EACH ROW EXECUTE FUNCTION phase5_immutable();
CREATE TRIGGER assessment_immutable BEFORE UPDATE OR DELETE ON late_fee_assessments FOR EACH ROW EXECUTE FUNCTION phase5_immutable();
CREATE TRIGGER invoice_event_immutable BEFORE UPDATE OR DELETE ON invoice_events FOR EACH ROW EXECUTE FUNCTION phase5_immutable();

CREATE FUNCTION invoice_request_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE principal uuid;p uuid;l uuid;
BEGIN
 SELECT principal_user_id INTO principal FROM landlord_accounts WHERE id=NEW.account_id AND state='active' FOR UPDATE;
 IF principal IS NULL THEN RAISE EXCEPTION 'active principal required' USING ERRCODE='23514';END IF;
 SELECT property_id,lease_id INTO p,l FROM rent_invoices WHERE account_id=NEW.account_id AND id=NEW.invoice_id;
 IF TG_OP='INSERT' THEN
  IF NEW.state<>'pending' OR NOT EXISTS(SELECT 1 FROM memberships m WHERE m.account_id=NEW.account_id AND m.user_id=NEW.requested_by AND m.state='active' AND m.role_code<>'coowner' AND
   ((m.role_code='landlord' AND m.user_id=principal) OR EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=m.account_id AND g.membership_id=m.id AND g.permission_code='invoices.correct' AND (g.resource_id IS NULL OR g.resource_id=NEW.invoice_id OR g.resource_id=l OR g.resource_id=p))))
  THEN RAISE EXCEPTION 'current correction request authority required' USING ERRCODE='23514';END IF;
 ELSE
  IF OLD.state<>'pending' OR NEW.state='pending' OR NEW.approved_by<>principal OR
    (NEW.id,NEW.account_id,NEW.invoice_id,NEW.kind,NEW.line_id,NEW.signed_amount,NEW.reason,NEW.expected_invoice_version,NEW.requested_by,NEW.requested_at) IS DISTINCT FROM
    (OLD.id,OLD.account_id,OLD.invoice_id,OLD.kind,OLD.line_id,OLD.signed_amount,OLD.reason,OLD.expected_invoice_version,OLD.requested_by,OLD.requested_at)
  THEN RAISE EXCEPTION 'principal-only one-way correction decision' USING ERRCODE='23514';END IF;
 END IF;RETURN NEW;
END;$$;
CREATE TRIGGER correction_request_guard BEFORE INSERT OR UPDATE ON invoice_correction_requests FOR EACH ROW EXECUTE FUNCTION invoice_request_guard();
CREATE TRIGGER correction_request_no_delete BEFORE DELETE ON invoice_correction_requests FOR EACH ROW EXECUTE FUNCTION phase5_immutable();

CREATE FUNCTION invoice_header_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE l leases%ROWTYPE;b billing_periods%ROWTYPE;today date;
BEGIN
 PERFORM 1 FROM landlord_accounts WHERE id=NEW.account_id AND state='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'active account required' USING ERRCODE='23514';END IF;
 SELECT * INTO l FROM leases WHERE account_id=NEW.account_id AND id=NEW.lease_id;
 SELECT * INTO b FROM billing_periods WHERE account_id=NEW.account_id AND id=NEW.billing_period_id;
 SELECT(clock_timestamp() AT TIME ZONE timezone)::date INTO today FROM properties WHERE account_id=NEW.account_id AND id=l.property_id;
 IF (NEW.tenant_id,NEW.unit_id,NEW.property_id,NEW.currency,NEW.due_on,NEW.grace_end_on) IS DISTINCT FROM(l.tenant_id,l.unit_id,l.property_id,l.currency,b.due_on,b.grace_end_on)
 THEN RAISE EXCEPTION 'invoice context mismatch' USING ERRCODE='23514';END IF;
 IF TG_OP='INSERT' AND (NEW.document_state<>'issued' OR NEW.issue_on<>today OR (NEW.calculation_snapshot->>'rentAmount')::numeric IS DISTINCT FROM b.rent_amount OR NEW.calculation_snapshot->>'termsVersionId' IS DISTINCT FROM b.terms_version_id::text)
 THEN RAISE EXCEPTION 'immutable calculation and actual issue date required' USING ERRCODE='23514';END IF;
 IF TG_OP='UPDATE' THEN
  IF (NEW.id,NEW.account_id,NEW.billing_period_id,NEW.lease_id,NEW.tenant_id,NEW.unit_id,NEW.property_id,NEW.currency,NEW.invoice_number,NEW.issue_on,NEW.due_on,NEW.grace_end_on,NEW.calculation_snapshot,NEW.created_at)
   IS DISTINCT FROM(OLD.id,OLD.account_id,OLD.billing_period_id,OLD.lease_id,OLD.tenant_id,OLD.unit_id,OLD.property_id,OLD.currency,OLD.invoice_number,OLD.issue_on,OLD.due_on,OLD.grace_end_on,OLD.calculation_snapshot,OLD.created_at)
  THEN RAISE EXCEPTION 'issued invoice source is immutable' USING ERRCODE='23514';END IF;
  IF OLD.document_state<>'issued' OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'terminal invoice/version history is immutable' USING ERRCODE='23514';END IF;
  IF NEW.document_state<>OLD.document_state AND NOT EXISTS(SELECT 1 FROM invoice_correction_requests r WHERE r.account_id=NEW.account_id AND r.invoice_id=NEW.id AND r.state='applied' AND r.expected_invoice_version=OLD.version AND r.kind=CASE NEW.document_state WHEN 'void' THEN 'void' ELSE 'waive' END)
  THEN RAISE EXCEPTION 'authorized correction required' USING ERRCODE='23514';END IF;
 END IF;RETURN NEW;
END;$$;
CREATE TRIGGER invoice_header_guard BEFORE INSERT OR UPDATE ON rent_invoices FOR EACH ROW EXECUTE FUNCTION invoice_header_guard();
CREATE TRIGGER invoice_no_delete BEFORE DELETE ON rent_invoices FOR EACH ROW EXECUTE FUNCTION phase5_immutable();

CREATE FUNCTION invoice_line_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE i rent_invoices%ROWTYPE;b billing_periods%ROWTYPE;p smallint;
BEGIN
 SELECT * INTO i FROM rent_invoices WHERE account_id=NEW.account_id AND id=NEW.invoice_id FOR UPDATE;
 SELECT minor_units INTO p FROM currencies WHERE code=NEW.currency;
 IF i.document_state<>'issued' OR NEW.amount<>round(NEW.amount,p) THEN RAISE EXCEPTION 'issued invoice and currency precision required' USING ERRCODE='23514';END IF;
 IF NEW.component='rent' THEN
  SELECT * INTO b FROM billing_periods WHERE account_id=NEW.account_id AND id=i.billing_period_id;
  IF NEW.amount<>b.rent_amount OR NEW.source_id IS DISTINCT FROM b.id OR NEW.line_number<>1 THEN RAISE EXCEPTION 'canonical rent line required' USING ERRCODE='23514';END IF;
 ELSIF NEW.component='late_fee' AND NOT EXISTS(SELECT 1 FROM late_fee_assessments a WHERE a.account_id=NEW.account_id AND a.invoice_id=NEW.invoice_id AND a.line_id=NEW.id AND a.fee_amount=NEW.amount AND a.id=NEW.source_id)
 THEN RAISE EXCEPTION 'permanent fee assessment required' USING ERRCODE='23514';END IF;RETURN NEW;
END;$$;
CREATE TRIGGER invoice_line_guard BEFORE INSERT ON invoice_lines FOR EACH ROW EXECUTE FUNCTION invoice_line_guard();
CREATE FUNCTION invoice_adjustment_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE i rent_invoices%ROWTYPE;r invoice_correction_requests%ROWTYPE;l invoice_lines%ROWTYPE;net numeric;p smallint;today date;
BEGIN
 SELECT * INTO i FROM rent_invoices WHERE account_id=NEW.account_id AND id=NEW.invoice_id FOR UPDATE;
 SELECT * INTO r FROM invoice_correction_requests WHERE account_id=NEW.account_id AND id=NEW.authorization_request_id;
 SELECT * INTO l FROM invoice_lines WHERE account_id=NEW.account_id AND id=NEW.line_id;
 SELECT l.amount+COALESCE(sum(signed_amount),0) INTO net FROM invoice_adjustments WHERE account_id=NEW.account_id AND line_id=NEW.line_id;
 SELECT minor_units INTO p FROM currencies WHERE code=NEW.currency;
 SELECT(clock_timestamp() AT TIME ZONE timezone)::date INTO today FROM properties WHERE account_id=NEW.account_id AND id=i.property_id;
 IF i.document_state<>'issued' OR r.state<>'applied' OR r.expected_invoice_version<>i.version OR NEW.currency<>i.currency OR NEW.signed_amount<>round(NEW.signed_amount,p) OR NEW.posting_date<>today OR net+NEW.signed_amount<0
 THEN RAISE EXCEPTION 'authorized nonnegative invoice adjustment required' USING ERRCODE='23514';END IF;
 IF (r.kind='adjustment' AND (NEW.line_id<>r.line_id OR NEW.signed_amount<>r.signed_amount)) OR (r.kind IN('void','waive','fee_waiver') AND NEW.signed_amount<>-net) OR (r.kind='fee_waiver' AND l.component<>'late_fee')
 THEN RAISE EXCEPTION 'adjustment must match approved payload' USING ERRCODE='23514';END IF;RETURN NEW;
END;$$;
CREATE TRIGGER adjustment_guard BEFORE INSERT ON invoice_adjustments FOR EACH ROW EXECUTE FUNCTION invoice_adjustment_guard();

CREATE FUNCTION invoice_fee_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE i rent_invoices%ROWTYPE;b billing_periods%ROWTYPE;t lease_terms_versions%ROWTYPE;today date;unpaid numeric;precision smallint;fee numeric;
BEGIN
 SELECT * INTO i FROM rent_invoices WHERE account_id=NEW.account_id AND id=NEW.invoice_id FOR UPDATE;
 SELECT * INTO b FROM billing_periods WHERE account_id=NEW.account_id AND id=i.billing_period_id;
 SELECT * INTO t FROM lease_terms_versions WHERE account_id=NEW.account_id AND id=b.terms_version_id;
 SELECT(clock_timestamp() AT TIME ZONE timezone)::date INTO today FROM properties WHERE account_id=NEW.account_id AND id=i.property_id;
 SELECT unpaid_rent INTO unpaid FROM invoice_balance_projection WHERE account_id=NEW.account_id AND invoice_id=NEW.invoice_id;
 SELECT minor_units INTO precision FROM currencies WHERE code=i.currency;
 fee:=round(CASE t.fee_type WHEN 'fixed' THEN t.fee_value ELSE unpaid*t.fee_value/100 END,precision);
 IF i.document_state<>'issued' OR NOT t.fee_enabled OR today<=i.grace_end_on OR NEW.applied_on<>today OR NEW.terms_version_id<>t.id OR NEW.rule_type<>t.fee_type OR NEW.rule_value<>t.fee_value OR unpaid<=0 OR NEW.unpaid_rent_base<>unpaid OR NEW.fee_amount<>fee
 THEN RAISE EXCEPTION 'one-time after-grace unpaid-rent assessment required' USING ERRCODE='23514';END IF;RETURN NEW;
END;$$;
CREATE TRIGGER assessment_guard BEFORE INSERT ON late_fee_assessments FOR EACH ROW EXECUTE FUNCTION invoice_fee_guard();

CREATE FUNCTION invoice_dependency_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a uuid;i uuid;s text;net numeric;n integer;
BEGIN
 a:=NEW.account_id;IF TG_TABLE_NAME='rent_invoices' THEN i:=NEW.id;ELSE i:=NEW.invoice_id;END IF;
 SELECT document_state INTO s FROM rent_invoices WHERE account_id=a AND id=i;
 SELECT count(*) INTO n FROM invoice_lines WHERE account_id=a AND invoice_id=i AND component='rent';
 SELECT balance INTO net FROM invoice_balance_projection WHERE account_id=a AND invoice_id=i;
 IF n<>1 OR net<0 OR (s<>'issued' AND net<>0) THEN RAISE EXCEPTION 'invoice dependency/balance mismatch' USING ERRCODE='23514';END IF;RETURN NULL;
END;$$;
CREATE CONSTRAINT TRIGGER invoice_dependencies AFTER INSERT OR UPDATE ON rent_invoices DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION invoice_dependency_check();
CREATE CONSTRAINT TRIGGER line_dependencies AFTER INSERT ON invoice_lines DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION invoice_dependency_check();
CREATE CONSTRAINT TRIGGER adjustment_dependencies AFTER INSERT ON invoice_adjustments DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION invoice_dependency_check();

CREATE FUNCTION protect_posted_terms() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.source_kind='amendment' AND EXISTS(SELECT 1 FROM billing_periods WHERE account_id=NEW.account_id AND lease_id=NEW.lease_id AND period_start>=NEW.effective_from)
 THEN RAISE EXCEPTION 'posted billing terms require explicit invoice correction' USING ERRCODE='23514';END IF;RETURN NEW;
END;$$;
CREATE TRIGGER posted_terms_guard BEFORE INSERT ON lease_terms_versions FOR EACH ROW EXECUTE FUNCTION protect_posted_terms();

CREATE FUNCTION request_lease_billing() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE work billing_work%ROWTYPE;
BEGIN
 IF NEW.state='active' AND (OLD.state<>'active' OR NEW.current_terms_id IS DISTINCT FROM OLD.current_terms_id) THEN
  INSERT INTO billing_work(account_id,lease_id) VALUES(NEW.account_id,NEW.id)
   ON CONFLICT(account_id,lease_id) DO UPDATE SET requested_revision=billing_work.requested_revision+1,next_run_at=clock_timestamp(),state='pending'
   RETURNING * INTO work;
  INSERT INTO outbox_events(event_id,account_id,aggregate_type,aggregate_id,event_type,payload) VALUES(gen_random_uuid(),NEW.account_id,'lease',NEW.id,'billing.requested',jsonb_build_object('leaseId',NEW.id,'workId',work.id,'revision',work.requested_revision));
 END IF;RETURN NEW;
END;$$;
CREATE TRIGGER lease_billing_request AFTER UPDATE ON leases FOR EACH ROW EXECUTE FUNCTION request_lease_billing();
CREATE FUNCTION claim_billing_work(n integer,owner uuid) RETURNS SETOF billing_work LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
 WITH candidates AS(
 SELECT w.id FROM billing_work w JOIN landlord_accounts a ON a.id=w.account_id JOIN leases l ON l.account_id=w.account_id AND l.id=w.lease_id
 WHERE a.state='active' AND l.state='active' AND w.next_run_at<=clock_timestamp() AND (w.leased_until IS NULL OR w.leased_until<clock_timestamp())
 ORDER BY w.next_run_at,w.id LIMIT LEAST(GREATEST(n,1),20) FOR UPDATE OF w SKIP LOCKED
 ) UPDATE billing_work w SET lease_owner=owner,leased_until=clock_timestamp()+interval '120 seconds',state='working',attempts=attempts+1 FROM candidates c WHERE w.id=c.id RETURNING w.*;
$$;
REVOKE ALL ON FUNCTION claim_billing_work(integer,uuid) FROM PUBLIC;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['invoice_counters','billing_periods','rent_invoices','invoice_lines','invoice_correction_requests','invoice_adjustments','late_fee_assessments','invoice_events','billing_work'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY account_scope ON %I USING(account_id=NULLIF(current_setting(''app.account_id'',true),'''')::uuid) WITH CHECK(account_id=NULLIF(current_setting(''app.account_id'',true),'''')::uuid)',t);
 END LOOP;
END;$$;
-- Seed only durable work for existing committed software records; no receipts or opening balances are invented.
INSERT INTO billing_work(account_id,lease_id) SELECT account_id,id FROM leases WHERE state='active' ON CONFLICT DO NOTHING;

CREATE FUNCTION billing_binding_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.id,NEW.account_id,NEW.lease_id) IS DISTINCT FROM(OLD.id,OLD.account_id,OLD.lease_id) OR NEW.requested_revision<OLD.requested_revision
 THEN RAISE EXCEPTION 'immutable billing work scope' USING ERRCODE='23514';END IF;RETURN NEW;
END;$$;
CREATE TRIGGER billing_binding_guard BEFORE UPDATE ON billing_work FOR EACH ROW EXECUTE FUNCTION billing_binding_guard();
