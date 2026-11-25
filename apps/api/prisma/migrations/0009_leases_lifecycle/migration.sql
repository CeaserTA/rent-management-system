-- Phase 5 LP-21–LP-24. Existing applied migrations are immutable.
ALTER TABLE membership_grants DROP CONSTRAINT membership_grants_permission_code_check;
ALTER TABLE membership_grants ADD CONSTRAINT membership_grants_permission_code_check CHECK(permission_code IN(
'files.read','files.upload','files.identity','audit.read','foundation.read','ownership.read','ownership.manage','properties.read','properties.manage','ownership.activate',
'tenants.read','tenants.manage','tenants.identity','tenants.verify','tenants.invite','leases.read','leases.manage','leases.activate','leases.documents','moveouts.manage'));

CREATE TABLE leases(
 id uuid PRIMARY KEY,account_id uuid NOT NULL REFERENCES landlord_accounts,tenant_id uuid NOT NULL,unit_id uuid NOT NULL,property_id uuid NOT NULL,
 currency char(3) NOT NULL,start_on date NOT NULL,end_exclusive date,
 state text NOT NULL DEFAULT 'draft' CHECK(state IN('draft','active','cancelled','terminated')),
 previous_lease_id uuid,current_terms_id uuid,base_terms_id uuid,
 activated_by uuid REFERENCES users,activated_at timestamptz,closed_at timestamptz,
 version integer NOT NULL DEFAULT 1 CHECK(version>0),created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(account_id,id),UNIQUE(account_id,id,unit_id),UNIQUE(account_id,id,currency),
 FOREIGN KEY(account_id,id) REFERENCES protected_resources(account_id,id),
 FOREIGN KEY(account_id,tenant_id) REFERENCES tenants(account_id,id),
 FOREIGN KEY(account_id,unit_id,property_id) REFERENCES units(account_id,id,property_id),
 FOREIGN KEY(account_id,property_id,currency) REFERENCES properties(account_id,id,currency),
 FOREIGN KEY(account_id,previous_lease_id) REFERENCES leases(account_id,id),
 CHECK(end_exclusive IS NULL OR end_exclusive>start_on),
 CHECK(isfinite(start_on) AND (end_exclusive IS NULL OR isfinite(end_exclusive))),
 CHECK(previous_lease_id IS NULL OR previous_lease_id<>id),
 CHECK((state IN('draft','cancelled') AND activated_at IS NULL AND base_terms_id IS NULL) OR (state IN('active','terminated') AND activated_at IS NOT NULL AND activated_by IS NOT NULL AND base_terms_id IS NOT NULL))
);
CREATE UNIQUE INDEX one_committed_renewal ON leases(account_id,previous_lease_id) WHERE state IN('active','terminated');
CREATE INDEX lease_scope ON leases(account_id,tenant_id,start_on,id);
CREATE INDEX lease_unit ON leases(account_id,unit_id,state,start_on);
CREATE TABLE lease_terms_versions(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,lease_id uuid NOT NULL,version_number integer NOT NULL CHECK(version_number>0),
 source_kind text NOT NULL CHECK(source_kind IN('draft','amendment')),effective_from date NOT NULL,original_anchor date NOT NULL,
 billing_cycle text NOT NULL CHECK(billing_cycle IN('weekly','monthly','quarterly','semi_annual','annual')),
 rent numeric(20,4) NOT NULL CHECK(rent>=0 AND rent<=9999999999999999.9999),
 deposit numeric(20,4) NOT NULL CHECK(deposit>=0 AND deposit<=9999999999999999.9999),
 currency char(3) NOT NULL,due_day smallint,due_offset smallint,grace_days integer NOT NULL CHECK(grace_days BETWEEN 0 AND 365),
 fee_enabled boolean NOT NULL,fee_type text,fee_value numeric(20,4) NOT NULL CHECK(fee_value>=0 AND fee_value<=9999999999999999.9999),
 proration_rule text NOT NULL CHECK(proration_rule IN('none','actual_days')),advance_periods integer NOT NULL CHECK(advance_periods BETWEEN 0 AND 120),
 reason varchar(500) NOT NULL CHECK(length(trim(reason))>=3),created_by uuid NOT NULL REFERENCES users,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(account_id,lease_id,currency) REFERENCES leases(account_id,id,currency),UNIQUE(account_id,id),UNIQUE(account_id,lease_id,id),UNIQUE(account_id,lease_id,version_number),
 CHECK((billing_cycle='weekly' AND due_day IS NULL AND due_offset=0) OR (billing_cycle<>'weekly' AND due_day BETWEEN 1 AND 31 AND due_offset IS NULL)),
 CHECK((NOT fee_enabled AND fee_type IS NULL AND fee_value=0) OR (fee_enabled AND fee_type IN('fixed','percentage') AND fee_value>0 AND (fee_type<>'percentage' OR fee_value<=100))),
 CHECK(isfinite(effective_from) AND isfinite(original_anchor))
);
CREATE UNIQUE INDEX amendment_effective_date ON lease_terms_versions(account_id,lease_id,effective_from) WHERE source_kind='amendment';
ALTER TABLE leases ADD FOREIGN KEY(account_id,id,current_terms_id) REFERENCES lease_terms_versions(account_id,lease_id,id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE leases ADD FOREIGN KEY(account_id,id,base_terms_id) REFERENCES lease_terms_versions(account_id,lease_id,id) DEFERRABLE INITIALLY DEFERRED;
CREATE TABLE lease_events(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,lease_id uuid NOT NULL,event_type text NOT NULL,
 terms_version_id uuid,actor uuid NOT NULL REFERENCES users,occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),reason varchar(500) NOT NULL,snapshot jsonb NOT NULL DEFAULT '{}',
 FOREIGN KEY(account_id,lease_id) REFERENCES leases(account_id,id),FOREIGN KEY(account_id,lease_id,terms_version_id) REFERENCES lease_terms_versions(account_id,lease_id,id)
);
CREATE TABLE lease_attachments(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,lease_id uuid NOT NULL,file_id uuid NOT NULL,attached_by uuid NOT NULL REFERENCES users,
 attached_at timestamptz NOT NULL DEFAULT clock_timestamp(),UNIQUE(account_id,lease_id,file_id),
 FOREIGN KEY(account_id,lease_id) REFERENCES leases(account_id,id),FOREIGN KEY(account_id,file_id) REFERENCES files(account_id,id)
);
CREATE TABLE deposit_accounts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,lease_id uuid NOT NULL,currency char(3) NOT NULL,
 initial_expected_amount numeric(20,4) NOT NULL CHECK(initial_expected_amount>=0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),UNIQUE(account_id,lease_id),UNIQUE(account_id,id),
 FOREIGN KEY(account_id,lease_id,currency) REFERENCES leases(account_id,id,currency)
);
CREATE TABLE move_outs(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,lease_id uuid NOT NULL,
 notice_on date NOT NULL,intended_vacating_on date NOT NULL,actual_vacating_on date,
 inspection_state text NOT NULL DEFAULT 'required' CHECK(inspection_state IN('required','ready')),
 keys_returned boolean NOT NULL DEFAULT false,notes varchar(1000) NOT NULL DEFAULT '',
 state text NOT NULL DEFAULT 'awaiting_financial_modules' CHECK(state IN('awaiting_financial_modules','completed')),
 completed_by uuid REFERENCES users,completed_at timestamptz,outcome text,
 version integer NOT NULL DEFAULT 1,UNIQUE(account_id,id),UNIQUE(account_id,lease_id),
 FOREIGN KEY(account_id,lease_id) REFERENCES leases(account_id,id),
 CHECK(isfinite(notice_on) AND isfinite(intended_vacating_on) AND (actual_vacating_on IS NULL OR isfinite(actual_vacating_on))),
 CHECK(intended_vacating_on>=notice_on),CHECK(actual_vacating_on IS NULL OR actual_vacating_on>=notice_on)
);
CREATE TABLE move_out_checks(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,move_out_id uuid NOT NULL,
 check_code text NOT NULL CHECK(check_code IN('final_rent','credit','advance','deposit','authorization','remaining_debt','availability')),
 state text NOT NULL CHECK(state IN('blocked','pending','reviewed')),source_version integer NOT NULL,notes varchar(1000) NOT NULL DEFAULT '',
 reviewed_by uuid REFERENCES users,reviewed_at timestamptz,UNIQUE(account_id,move_out_id,check_code),
 FOREIGN KEY(account_id,move_out_id) REFERENCES move_outs(account_id,id)
);

ALTER TABLE occupancy_blocks ALTER COLUMN reservation_id DROP NOT NULL;
ALTER TABLE occupancy_blocks ALTER COLUMN end_exclusive DROP NOT NULL;
ALTER TABLE occupancy_blocks ADD COLUMN lease_id uuid;
ALTER TABLE occupancy_blocks ADD FOREIGN KEY(account_id,lease_id,unit_id) REFERENCES leases(account_id,id,unit_id);
ALTER TABLE occupancy_blocks ADD CONSTRAINT one_occupancy_source CHECK((reservation_id IS NULL)<>(lease_id IS NULL));
CREATE UNIQUE INDEX one_lease_block ON occupancy_blocks(account_id,lease_id) WHERE lease_id IS NOT NULL;
-- The original half-open exclusion and date checks also support a NULL open end.

CREATE FUNCTION phase5_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'immutable lease history' USING ERRCODE='23514';END;$$;
CREATE TRIGGER terms_immutable BEFORE UPDATE OR DELETE ON lease_terms_versions FOR EACH ROW EXECUTE FUNCTION phase5_immutable();
CREATE TRIGGER lease_event_immutable BEFORE UPDATE OR DELETE ON lease_events FOR EACH ROW EXECUTE FUNCTION phase5_immutable();
CREATE TRIGGER lease_attachment_immutable BEFORE UPDATE OR DELETE ON lease_attachments FOR EACH ROW EXECUTE FUNCTION phase5_immutable();
CREATE TRIGGER deposit_account_immutable BEFORE UPDATE OR DELETE ON deposit_accounts FOR EACH ROW EXECUTE FUNCTION phase5_immutable();

CREATE FUNCTION guard_lease_write() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE local_today date;parent properties%ROWTYPE;prior leases%ROWTYPE;
BEGIN
 PERFORM 1 FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
 SELECT * INTO parent FROM properties WHERE account_id=NEW.account_id AND id=NEW.property_id;
 local_today:=(clock_timestamp() AT TIME ZONE parent.timezone)::date;
 IF NOT EXISTS(SELECT 1 FROM protected_resources WHERE account_id=NEW.account_id AND id=NEW.id AND parent_kind='lease' AND access_class='staff' AND owner_user_id IS NULL)
 THEN RAISE EXCEPTION 'typed lease parent required' USING ERRCODE='23514';END IF;
 IF TG_OP='INSERT' AND NEW.state<>'draft' THEN RAISE EXCEPTION 'create draft first' USING ERRCODE='23514';END IF;
 IF NEW.closed_at IS NOT NULL OR NEW.state='terminated' THEN RAISE EXCEPTION 'financial closure not available in phase 5' USING ERRCODE='23514';END IF;
 IF TG_OP='UPDATE' THEN
  IF (NEW.id,NEW.account_id,NEW.tenant_id,NEW.unit_id,NEW.property_id,NEW.currency,NEW.previous_lease_id) IS DISTINCT FROM(OLD.id,OLD.account_id,OLD.tenant_id,OLD.unit_id,OLD.property_id,OLD.currency,OLD.previous_lease_id)
  THEN RAISE EXCEPTION 'immutable lease binding' USING ERRCODE='23514';END IF;
  IF OLD.state='cancelled' THEN RAISE EXCEPTION 'cancelled draft immutable' USING ERRCODE='23514';END IF;
  IF OLD.state='active' AND ((NEW.start_on,NEW.end_exclusive,NEW.state,NEW.activated_by,NEW.activated_at,NEW.base_terms_id) IS DISTINCT FROM(OLD.start_on,OLD.end_exclusive,OLD.state,OLD.activated_by,OLD.activated_at,OLD.base_terms_id))
  THEN RAISE EXCEPTION 'committed lease terms/lifecycle require controlled versions' USING ERRCODE='23514';END IF;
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
   THEN RAISE EXCEPTION 'linked same tenant/unit adjacent renewal required' USING ERRCODE='23514';END IF;
  END IF;
  -- Existing physical possession cannot be released by a contractual expiry.
  IF EXISTS(SELECT 1 FROM leases l WHERE l.account_id=NEW.account_id AND l.unit_id=NEW.unit_id AND l.state='active' AND l.closed_at IS NULL
    AND l.id IS DISTINCT FROM NEW.previous_lease_id
    AND NOT EXISTS(SELECT 1 FROM leases successor WHERE successor.account_id=l.account_id AND successor.previous_lease_id=l.id AND successor.state='active'))
  THEN RAISE EXCEPTION 'existing occupancy needs actual closure or linked renewal' USING ERRCODE='23514';END IF;
 END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER lease_write_guard BEFORE INSERT OR UPDATE ON leases FOR EACH ROW EXECUTE FUNCTION guard_lease_write();

CREATE FUNCTION guard_lease_terms() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE l leases%ROWTYPE;p smallint;local_today date;prior lease_terms_versions%ROWTYPE;months integer;delta integer;boundary date;
BEGIN
 PERFORM 1 FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
 SELECT * INTO l FROM leases WHERE account_id=NEW.account_id AND id=NEW.lease_id;
 SELECT minor_units INTO p FROM currencies WHERE code=NEW.currency;
 IF NEW.rent<>round(NEW.rent,p) OR NEW.deposit<>round(NEW.deposit,p) OR (NEW.fee_type='fixed' AND NEW.fee_value<>round(NEW.fee_value,p))
 THEN RAISE EXCEPTION 'currency precision' USING ERRCODE='23514';END IF;
 IF NEW.original_anchor<>l.start_on OR NEW.effective_from<l.start_on OR (l.end_exclusive IS NOT NULL AND NEW.effective_from>=l.end_exclusive)
 THEN RAISE EXCEPTION 'terms dates outside lease' USING ERRCODE='23514';END IF;
 IF l.state='draft' AND (NEW.source_kind<>'draft' OR NEW.effective_from<>l.start_on)
 THEN RAISE EXCEPTION 'draft terms must start with lease' USING ERRCODE='23514';END IF;
 IF l.state='active' THEN
  SELECT * INTO prior FROM lease_terms_versions WHERE account_id=l.account_id AND id=l.current_terms_id;
  SELECT (clock_timestamp() AT TIME ZONE timezone)::date INTO local_today FROM properties WHERE account_id=l.account_id AND id=l.property_id;
  IF NEW.source_kind<>'amendment' OR NEW.billing_cycle<>prior.billing_cycle OR NEW.effective_from<=local_today OR NEW.effective_from<=prior.effective_from
  THEN RAISE EXCEPTION 'prospective amendment with stable cycle/anchor required' USING ERRCODE='23514';END IF;
  IF NEW.billing_cycle='weekly' THEN
   IF (NEW.effective_from-NEW.original_anchor)%7<>0 THEN RAISE EXCEPTION 'canonical boundary required' USING ERRCODE='23514';END IF;
  ELSE
   months:=CASE NEW.billing_cycle WHEN 'monthly' THEN 1 WHEN 'quarterly' THEN 3 WHEN 'semi_annual' THEN 6 ELSE 12 END;
   delta:=(extract(year from NEW.effective_from)::int-extract(year from NEW.original_anchor)::int)*12+extract(month from NEW.effective_from)::int-extract(month from NEW.original_anchor)::int;
   boundary:=(NEW.original_anchor+make_interval(months=>delta))::date;
   IF delta<=0 OR delta%months<>0 OR boundary<>NEW.effective_from THEN RAISE EXCEPTION 'canonical boundary required' USING ERRCODE='23514';END IF;
  END IF;
 ELSIF l.state<>'draft' THEN RAISE EXCEPTION 'closed terms immutable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER terms_write_guard BEFORE INSERT ON lease_terms_versions FOR EACH ROW EXECUTE FUNCTION guard_lease_terms();

CREATE OR REPLACE FUNCTION guard_block_write() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND ((NEW.id,NEW.account_id,NEW.unit_id,NEW.reservation_id,NEW.lease_id,NEW.start_on,NEW.end_exclusive) IS DISTINCT FROM(OLD.id,OLD.account_id,OLD.unit_id,OLD.reservation_id,OLD.lease_id,OLD.start_on,OLD.end_exclusive) OR OLD.block_state<>'committed' OR NEW.block_state<>'cancelled')
 THEN RAISE EXCEPTION 'occupancy block source is immutable' USING ERRCODE='23514';END IF;RETURN NEW;
END;$$;
CREATE OR REPLACE FUNCTION validate_reservation_block() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a uuid;r uuid;v unit_reservations%ROWTYPE;n integer;
BEGIN
 a:=NEW.account_id;
 IF TG_TABLE_NAME='unit_reservations' THEN r:=NEW.id;ELSE r:=NEW.reservation_id;END IF;
 IF r IS NULL THEN RETURN NULL;END IF;
 SELECT * INTO v FROM unit_reservations WHERE account_id=a AND id=r;
 SELECT count(*) INTO n FROM occupancy_blocks WHERE account_id=a AND reservation_id=r AND unit_id=v.unit_id AND start_on=v.start_on AND end_exclusive=v.end_exclusive AND block_state=CASE WHEN v.state='active' THEN 'committed' ELSE 'cancelled' END;
 IF n<>1 THEN RAISE EXCEPTION 'reservation and blocking interval must match' USING ERRCODE='23514';END IF;RETURN NULL;
END;$$;
CREATE FUNCTION validate_lease_dependencies() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a uuid;lease uuid;l leases%ROWTYPE;n integer;deposit numeric;latest uuid;
BEGIN
 a:=NEW.account_id;
 IF TG_TABLE_NAME='leases' THEN lease:=NEW.id;ELSE lease:=NEW.lease_id;END IF;
 IF lease IS NULL THEN RETURN NULL;END IF;
 SELECT * INTO l FROM leases WHERE account_id=a AND id=lease;
 SELECT id INTO latest FROM lease_terms_versions WHERE account_id=a AND lease_id=lease ORDER BY version_number DESC LIMIT 1;
 IF latest IS NULL OR l.current_terms_id IS DISTINCT FROM latest THEN RAISE EXCEPTION 'latest immutable terms pointer required' USING ERRCODE='23514';END IF;
 IF l.state='active' THEN
  SELECT count(*) INTO n FROM occupancy_blocks WHERE account_id=a AND lease_id=lease AND unit_id=l.unit_id AND start_on=l.start_on AND end_exclusive IS NOT DISTINCT FROM l.end_exclusive AND block_state='committed';
  IF n<>1 THEN RAISE EXCEPTION 'lease blocking interval required' USING ERRCODE='23514';END IF;
  SELECT t.deposit INTO deposit FROM lease_terms_versions t WHERE t.account_id=a AND t.id=l.base_terms_id;
  IF NOT EXISTS(SELECT 1 FROM deposit_accounts d WHERE d.account_id=a AND d.lease_id=lease AND d.currency=l.currency AND d.initial_expected_amount=deposit)
  THEN RAISE EXCEPTION 'contractual expected deposit account required' USING ERRCODE='23514';END IF;
 END IF;RETURN NULL;
END;$$;
CREATE CONSTRAINT TRIGGER lease_dependencies AFTER INSERT OR UPDATE ON leases DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_lease_dependencies();
CREATE CONSTRAINT TRIGGER lease_block_dependency AFTER INSERT OR UPDATE ON occupancy_blocks DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_lease_dependencies();
CREATE CONSTRAINT TRIGGER lease_terms_dependency AFTER INSERT ON lease_terms_versions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_lease_dependencies();

CREATE FUNCTION guard_lease_attachment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM files f JOIN document_links d ON d.account_id=f.account_id AND d.file_id=f.id WHERE f.account_id=NEW.account_id AND f.id=NEW.file_id AND f.parent_id=NEW.lease_id AND f.sensitivity='standard' AND f.scan_state='clean' AND d.parent_id=NEW.lease_id)
 THEN RAISE EXCEPTION 'clean private lease document required' USING ERRCODE='23514';END IF;RETURN NEW;
END;$$;
CREATE TRIGGER lease_attachment_guard BEFORE INSERT ON lease_attachments FOR EACH ROW EXECUTE FUNCTION guard_lease_attachment();

CREATE FUNCTION phase5_moveout_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE l leases%ROWTYPE;today date;
BEGIN
 PERFORM 1 FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
 SELECT * INTO l FROM leases WHERE account_id=NEW.account_id AND id=NEW.lease_id;
 SELECT (clock_timestamp() AT TIME ZONE timezone)::date INTO today FROM properties WHERE account_id=l.account_id AND id=l.property_id;
 IF l.state<>'active' OR NEW.notice_on<l.start_on OR NEW.notice_on>today OR NEW.actual_vacating_on>today OR NEW.state<>'awaiting_financial_modules' OR NEW.completed_at IS NOT NULL OR NEW.completed_by IS NOT NULL OR NEW.outcome IS NOT NULL
 THEN RAISE EXCEPTION 'actual lease and controlled financial completion required' USING ERRCODE='23514';END IF;
 IF TG_OP='UPDATE' AND (NEW.id,NEW.account_id,NEW.lease_id) IS DISTINCT FROM(OLD.id,OLD.account_id,OLD.lease_id)
 THEN RAISE EXCEPTION 'immutable moveout binding' USING ERRCODE='23514';END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER moveout_guard BEFORE INSERT OR UPDATE ON move_outs FOR EACH ROW EXECUTE FUNCTION phase5_moveout_guard();
CREATE FUNCTION phase5_moveout_check_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.check_code<>'availability' AND NEW.state<>'blocked' THEN RAISE EXCEPTION 'financial review modules unavailable' USING ERRCODE='23514';END IF;RETURN NEW;
END;$$;
CREATE TRIGGER moveout_check_guard BEFORE INSERT OR UPDATE ON move_out_checks FOR EACH ROW EXECUTE FUNCTION phase5_moveout_check_guard();

CREATE FUNCTION protect_leased_parent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
 IF (TG_TABLE_NAME='tenants' AND to_jsonb(NEW)->>'archived_at' IS NOT NULL) OR (TG_TABLE_NAME<>'tenants' AND NEW.state='archived') THEN
  IF EXISTS(SELECT 1 FROM leases l WHERE l.account_id=NEW.account_id AND l.state='active' AND l.closed_at IS NULL AND
    ((TG_TABLE_NAME='properties' AND l.property_id=NEW.id) OR (TG_TABLE_NAME='units' AND l.unit_id=NEW.id) OR (TG_TABLE_NAME='tenants' AND l.tenant_id=NEW.id)))
  THEN RAISE EXCEPTION 'committed lease prevents archival' USING ERRCODE='23514';END IF;
 END IF;RETURN NEW;
END;$$;
CREATE TRIGGER leased_property_guard BEFORE UPDATE ON properties FOR EACH ROW EXECUTE FUNCTION protect_leased_parent();
CREATE TRIGGER leased_unit_guard BEFORE UPDATE ON units FOR EACH ROW EXECUTE FUNCTION protect_leased_parent();
CREATE TRIGGER leased_tenant_guard BEFORE UPDATE ON tenants FOR EACH ROW EXECUTE FUNCTION protect_leased_parent();

CREATE FUNCTION unit_occupancy(a uuid,u uuid,d date) RETURNS text LANGUAGE sql STABLE AS $$
 SELECT CASE WHEN EXISTS(SELECT 1 FROM leases l WHERE l.account_id=a AND l.unit_id=u AND l.state='active' AND l.start_on<=d AND l.closed_at IS NULL
  AND NOT EXISTS(SELECT 1 FROM leases s WHERE s.account_id=l.account_id AND s.previous_lease_id=l.id AND s.state='active' AND s.start_on<=d)) THEN 'occupied'
 WHEN EXISTS(SELECT 1 FROM unit_reservations r WHERE r.account_id=a AND r.unit_id=u AND r.state='active' AND r.expires_at>clock_timestamp() AND r.start_on<=d AND r.end_exclusive>d) THEN 'reserved'
 ELSE 'vacant' END;
$$;
REVOKE ALL ON FUNCTION unit_occupancy(uuid,uuid,date) FROM PUBLIC;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['leases','lease_terms_versions','lease_events','lease_attachments','deposit_accounts','move_outs','move_out_checks'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY account_scope ON %I USING(account_id=NULLIF(current_setting(''app.account_id'',true),'''')::uuid) WITH CHECK(account_id=NULLIF(current_setting(''app.account_id'',true),'''')::uuid)',t);
 END LOOP;
END;$$;
