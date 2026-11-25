-- Phase 3 LP-16–LP-17: assets, immutable committed ownership and reservation blocks.
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE membership_grants DROP CONSTRAINT membership_grants_permission_code_check;
ALTER TABLE membership_grants ADD CONSTRAINT membership_grants_permission_code_check CHECK(permission_code IN('files.read','files.upload','files.identity','audit.read','foundation.read','ownership.read','ownership.manage','properties.read','properties.manage','ownership.activate'));

CREATE TABLE properties(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL REFERENCES landlord_accounts,
 name varchar(200) NOT NULL CHECK(length(trim(name))>0),
 property_type text NOT NULL CHECK(property_type IN('apartment_building','single_family','commercial','compound','other')),
 address_line1 varchar(255) NOT NULL CHECK(length(trim(address_line1))>0),city varchar(120) NOT NULL,
 district varchar(120) NOT NULL DEFAULT '',country_code char(2) NOT NULL CHECK(country_code~'^[A-Z]{2}$'),
 currency char(3) NOT NULL REFERENCES currencies,timezone text NOT NULL,
 state text NOT NULL DEFAULT 'draft' CHECK(state IN('draft','active','archived')),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(account_id,id),UNIQUE(account_id,id,currency),
 FOREIGN KEY(account_id,id) REFERENCES protected_resources(account_id,id)
);
CREATE TABLE ownership_arrangements(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,
 property_id uuid NOT NULL,effective_from date NOT NULL,effective_to date,
 state text NOT NULL DEFAULT 'draft' CHECK(state IN('draft','active','retired')),
 version integer NOT NULL DEFAULT 1,activated_by uuid REFERENCES users,activated_at timestamptz,
 FOREIGN KEY(account_id,property_id) REFERENCES properties(account_id,id),
 UNIQUE(account_id,id),CHECK(effective_to IS NULL OR effective_to>effective_from),
 CHECK(isfinite(effective_from) AND (effective_to IS NULL OR isfinite(effective_to))),
 EXCLUDE USING gist(account_id WITH =,property_id WITH =,daterange(effective_from,effective_to,'[)') WITH &&)
 WHERE(state IN('active','retired')) DEFERRABLE INITIALLY IMMEDIATE
);
CREATE TABLE ownership_shares(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,arrangement_id uuid NOT NULL,
 party_id uuid NOT NULL,percentage numeric(9,6) NOT NULL CHECK(percentage>0 AND percentage<=100),
 FOREIGN KEY(account_id,arrangement_id) REFERENCES ownership_arrangements(account_id,id),
 FOREIGN KEY(account_id,party_id) REFERENCES ownership_parties(account_id,id),
 UNIQUE(account_id,arrangement_id,party_id)
);
CREATE TABLE units(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,property_id uuid NOT NULL,
 name varchar(100) NOT NULL CHECK(length(trim(name))>0),floor_wing varchar(100) NOT NULL DEFAULT '',
 bedrooms integer CHECK(bedrooms>=0),bathrooms numeric(4,1) CHECK(bathrooms>=0 AND bathrooms<=999.9),
 base_rent numeric(20,4) NOT NULL CHECK(base_rent>=0 AND base_rent<=9999999999999999.9999),
 default_deposit numeric(20,4) NOT NULL CHECK(default_deposit>=0 AND default_deposit<=9999999999999999.9999),
 currency char(3) NOT NULL,state text NOT NULL DEFAULT 'active' CHECK(state IN('active','archived')),
 version integer NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(account_id,property_id,currency) REFERENCES properties(account_id,id,currency),
 UNIQUE(account_id,id),UNIQUE(account_id,id,property_id)
);
CREATE UNIQUE INDEX unit_normalized_name ON units(account_id,property_id,lower(btrim(name)));
CREATE TABLE unit_reservations(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,property_id uuid NOT NULL,unit_id uuid NOT NULL,
 start_on date NOT NULL,end_exclusive date NOT NULL,expires_at timestamptz NOT NULL,
 state text NOT NULL DEFAULT 'active' CHECK(state IN('active','cancelled','expired')),
 reason varchar(500) NOT NULL CHECK(length(trim(reason))>=3),version integer NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(account_id,unit_id,property_id) REFERENCES units(account_id,id,property_id),
 UNIQUE(account_id,id),UNIQUE(account_id,id,unit_id),
 CHECK(end_exclusive>start_on AND isfinite(start_on) AND isfinite(end_exclusive)),CHECK(isfinite(expires_at))
);
CREATE TABLE occupancy_blocks(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,unit_id uuid NOT NULL,
 reservation_id uuid NOT NULL,start_on date NOT NULL,end_exclusive date NOT NULL,
 block_state text NOT NULL DEFAULT 'committed' CHECK(block_state IN('committed','cancelled')),
 FOREIGN KEY(account_id,reservation_id,unit_id) REFERENCES unit_reservations(account_id,id,unit_id),
 FOREIGN KEY(account_id,unit_id) REFERENCES units(account_id,id),UNIQUE(account_id,reservation_id),
 CHECK(end_exclusive>start_on AND isfinite(start_on) AND isfinite(end_exclusive)),
 EXCLUDE USING gist(account_id WITH =,unit_id WITH =,daterange(start_on,end_exclusive,'[)') WITH &&) WHERE(block_state='committed')
);
CREATE INDEX property_scope ON properties(account_id,state,id);
CREATE INDEX unit_scope ON units(account_id,property_id,state,id);
CREATE INDEX arrangement_property ON ownership_arrangements(account_id,property_id,effective_from);
CREATE INDEX share_party ON ownership_shares(account_id,party_id,arrangement_id);
CREATE INDEX reservation_unit ON unit_reservations(account_id,unit_id,state,expires_at);

CREATE FUNCTION check_property_write() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE local_today date;
BEGIN
 PERFORM 1 FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=NEW.timezone) THEN RAISE EXCEPTION 'invalid timezone' USING ERRCODE='23514';END IF;
 IF NOT EXISTS(SELECT 1 FROM protected_resources WHERE account_id=NEW.account_id AND id=NEW.id AND parent_kind='property') THEN RAISE EXCEPTION 'property requires typed parent' USING ERRCODE='23514';END IF;
 IF TG_OP='UPDATE' THEN
  IF (NEW.id,NEW.account_id) IS DISTINCT FROM(OLD.id,OLD.account_id) THEN RAISE EXCEPTION 'immutable property scope' USING ERRCODE='23514';END IF;
  IF (NEW.currency,NEW.timezone) IS DISTINCT FROM(OLD.currency,OLD.timezone) AND
    (EXISTS(SELECT 1 FROM units WHERE account_id=OLD.account_id AND property_id=OLD.id) OR EXISTS(SELECT 1 FROM ownership_arrangements WHERE account_id=OLD.account_id AND property_id=OLD.id AND state<>'draft'))
  THEN RAISE EXCEPTION 'currency/timezone history cannot be reinterpreted' USING ERRCODE='23514';END IF;
  IF OLD.state='archived' AND NEW.state<>'archived' THEN RAISE EXCEPTION 'archival is final' USING ERRCODE='23514';END IF;
 END IF;
 local_today:=(now() AT TIME ZONE NEW.timezone)::date;
 IF NEW.state='active' AND NOT EXISTS(SELECT 1 FROM ownership_arrangements WHERE account_id=NEW.account_id AND property_id=NEW.id AND state IN('active','retired') AND effective_from<=local_today AND (effective_to IS NULL OR effective_to>local_today))
 THEN RAISE EXCEPTION 'active property needs current ownership' USING ERRCODE='23514';END IF;
 IF NEW.state='archived' AND EXISTS(SELECT 1 FROM unit_reservations WHERE account_id=NEW.account_id AND property_id=NEW.id AND state='active' AND expires_at>now())
 THEN RAISE EXCEPTION 'property has live reservations' USING ERRCODE='23514';END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER property_write_guard BEFORE INSERT OR UPDATE ON properties FOR EACH ROW EXECUTE FUNCTION check_property_write();

CREATE FUNCTION guard_arrangement_write() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a uuid;p uuid;local_today date;
BEGIN
 IF TG_OP='DELETE' THEN a:=OLD.account_id;p:=OLD.property_id;ELSE a:=NEW.account_id;p:=NEW.property_id;END IF;
 PERFORM 1 FROM landlord_accounts WHERE id=a FOR UPDATE;
 PERFORM 1 FROM properties WHERE account_id=a AND id=p FOR UPDATE;
 IF TG_OP<>'INSERT' AND OLD.state<>'draft' THEN
  SELECT (now() AT TIME ZONE timezone)::date INTO local_today FROM properties WHERE account_id=a AND id=p;
  IF TG_OP='DELETE' OR OLD.state<>'active' THEN RAISE EXCEPTION 'committed ownership is immutable' USING ERRCODE='23514';END IF;
  IF NEW.state<>'retired' OR NEW.effective_to IS NULL OR NEW.effective_to<=OLD.effective_from OR NEW.effective_to<local_today
   OR (OLD.effective_to IS NOT NULL AND NEW.effective_to>OLD.effective_to)
   OR (NEW.id,NEW.account_id,NEW.property_id,NEW.effective_from,NEW.activated_by,NEW.activated_at)
      IS DISTINCT FROM(OLD.id,OLD.account_id,OLD.property_id,OLD.effective_from,OLD.activated_by,OLD.activated_at)
  THEN RAISE EXCEPTION 'only linked prospective closure is allowed' USING ERRCODE='23514';END IF;
 END IF;
 IF TG_OP='UPDATE' AND (NEW.id,NEW.account_id,NEW.property_id) IS DISTINCT FROM(OLD.id,OLD.account_id,OLD.property_id) THEN RAISE EXCEPTION 'immutable arrangement scope' USING ERRCODE='23514';END IF;
 IF TG_OP='DELETE' THEN RETURN OLD;END IF;RETURN NEW;
END;$$;
CREATE TRIGGER arrangement_write_guard BEFORE INSERT OR UPDATE OR DELETE ON ownership_arrangements FOR EACH ROW EXECUTE FUNCTION guard_arrangement_write();
CREATE FUNCTION guard_share_write() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a uuid;r uuid;
BEGIN
 IF TG_OP='DELETE' THEN a:=OLD.account_id;r:=OLD.arrangement_id;ELSE a:=NEW.account_id;r:=NEW.arrangement_id;END IF;
 PERFORM 1 FROM landlord_accounts WHERE id=a FOR UPDATE;
 IF EXISTS(SELECT 1 FROM ownership_arrangements WHERE account_id=a AND id=r AND state<>'draft')
 THEN RAISE EXCEPTION 'committed shares are immutable' USING ERRCODE='23514';END IF;
 IF TG_OP='UPDATE' AND (NEW.id,NEW.account_id,NEW.arrangement_id) IS DISTINCT FROM(OLD.id,OLD.account_id,OLD.arrangement_id) THEN RAISE EXCEPTION 'immutable share scope' USING ERRCODE='23514';END IF;
 IF TG_OP='DELETE' THEN RETURN OLD;END IF;RETURN NEW;
END;$$;
CREATE TRIGGER share_write_guard BEFORE INSERT OR UPDATE OR DELETE ON ownership_shares FOR EACH ROW EXECUTE FUNCTION guard_share_write();
CREATE FUNCTION validate_committed_ownership() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a uuid;r uuid;p uuid;owner_party uuid;total numeric;rows_count integer;st text;ends date;
BEGIN
 IF TG_TABLE_NAME='ownership_arrangements' THEN a:=NEW.account_id;r:=NEW.id;ELSE
  IF TG_OP='DELETE' THEN a:=OLD.account_id;r:=OLD.arrangement_id;ELSE a:=NEW.account_id;r:=NEW.arrangement_id;END IF;
 END IF;
 SELECT property_id,state,effective_to INTO p,st,ends FROM ownership_arrangements WHERE account_id=a AND id=r;
 IF st IS NULL OR st='draft' THEN RETURN NULL;END IF;
 SELECT landlord_party_id INTO owner_party FROM landlord_accounts WHERE id=a FOR UPDATE;
 SELECT sum(percentage),count(*) INTO total,rows_count FROM ownership_shares WHERE account_id=a AND arrangement_id=r;
 IF total IS DISTINCT FROM 100 OR rows_count=0 OR NOT EXISTS(SELECT 1 FROM ownership_shares WHERE account_id=a AND arrangement_id=r AND party_id=owner_party)
 THEN RAISE EXCEPTION 'positive shares must total 100 including operating landlord' USING ERRCODE='23514';END IF;
 IF EXISTS(SELECT 1 FROM ownership_shares s JOIN ownership_parties o ON o.account_id=s.account_id AND o.id=s.party_id WHERE s.account_id=a AND s.arrangement_id=r AND o.state<>'active')
 THEN RAISE EXCEPTION 'archived ownership party' USING ERRCODE='23514';END IF;
 IF st='retired' AND NOT EXISTS(SELECT 1 FROM ownership_arrangements WHERE account_id=a AND property_id=p AND id<>r AND state IN('active','retired') AND effective_from=ends)
 THEN RAISE EXCEPTION 'retirement requires linked successor' USING ERRCODE='23514';END IF;
 RETURN NULL;
END;$$;
CREATE CONSTRAINT TRIGGER arrangement_total AFTER INSERT OR UPDATE ON ownership_arrangements DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_committed_ownership();
CREATE CONSTRAINT TRIGGER share_total AFTER INSERT OR UPDATE OR DELETE ON ownership_shares DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_committed_ownership();
CREATE FUNCTION guard_party_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
 IF NEW.state='archived' AND EXISTS(SELECT 1 FROM ownership_shares s JOIN ownership_arrangements a ON a.account_id=s.account_id AND a.id=s.arrangement_id WHERE s.account_id=NEW.account_id AND s.party_id=NEW.id AND a.state IN('active','retired'))
 THEN RAISE EXCEPTION 'party has committed ownership history' USING ERRCODE='23514';END IF;RETURN NEW;
END;$$;
CREATE TRIGGER party_history_guard BEFORE UPDATE ON ownership_parties FOR EACH ROW EXECUTE FUNCTION guard_party_history();
CREATE FUNCTION guard_unit_write() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE precision smallint;
BEGIN
 PERFORM 1 FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
 SELECT minor_units INTO precision FROM currencies WHERE code=NEW.currency;
 IF NEW.base_rent<>round(NEW.base_rent,precision) OR NEW.default_deposit<>round(NEW.default_deposit,precision) THEN RAISE EXCEPTION 'currency precision' USING ERRCODE='23514';END IF;
 IF TG_OP='UPDATE' AND (NEW.id,NEW.account_id,NEW.property_id,NEW.currency) IS DISTINCT FROM(OLD.id,OLD.account_id,OLD.property_id,OLD.currency) THEN RAISE EXCEPTION 'immutable unit scope/currency' USING ERRCODE='23514';END IF;
 IF NEW.state='archived' AND EXISTS(SELECT 1 FROM unit_reservations WHERE account_id=NEW.account_id AND unit_id=NEW.id AND state='active' AND expires_at>now()) THEN RAISE EXCEPTION 'unit has live reservations' USING ERRCODE='23514';END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER unit_write_guard BEFORE INSERT OR UPDATE ON units FOR EACH ROW EXECUTE FUNCTION guard_unit_write();

CREATE FUNCTION guard_reservation_write() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
 IF TG_OP='INSERT' AND NOT EXISTS(SELECT 1 FROM units u JOIN properties p ON p.account_id=u.account_id AND p.id=u.property_id WHERE u.account_id=NEW.account_id AND u.id=NEW.unit_id AND u.state='active' AND p.state='active')
 THEN RAISE EXCEPTION 'reservation requires active property and unit' USING ERRCODE='23514';END IF;
 IF TG_OP='INSERT' AND NOT EXISTS(SELECT 1 FROM ownership_arrangements a WHERE a.account_id=NEW.account_id AND a.property_id=NEW.property_id AND a.state IN('active','retired') AND a.effective_from<=NEW.start_on AND (a.effective_to IS NULL OR a.effective_to>NEW.start_on))
 THEN RAISE EXCEPTION 'reservation needs effective ownership' USING ERRCODE='23514';END IF;
 IF TG_OP='INSERT' AND NEW.expires_at<=now() THEN RAISE EXCEPTION 'reservation expiry must be future' USING ERRCODE='23514';END IF;
 IF TG_OP='UPDATE' AND ((NEW.id,NEW.account_id,NEW.property_id,NEW.unit_id,NEW.start_on,NEW.end_exclusive,NEW.expires_at,NEW.reason) IS DISTINCT FROM(OLD.id,OLD.account_id,OLD.property_id,OLD.unit_id,OLD.start_on,OLD.end_exclusive,OLD.expires_at,OLD.reason) OR OLD.state<>'active' OR NEW.state='active')
 THEN RAISE EXCEPTION 'reservation source is immutable; cancel or expire it' USING ERRCODE='23514';END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER reservation_write_guard BEFORE INSERT OR UPDATE ON unit_reservations FOR EACH ROW EXECUTE FUNCTION guard_reservation_write();
CREATE FUNCTION guard_block_write() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND ((NEW.id,NEW.account_id,NEW.unit_id,NEW.reservation_id,NEW.start_on,NEW.end_exclusive) IS DISTINCT FROM(OLD.id,OLD.account_id,OLD.unit_id,OLD.reservation_id,OLD.start_on,OLD.end_exclusive) OR OLD.block_state<>'committed' OR NEW.block_state<>'cancelled')
 THEN RAISE EXCEPTION 'occupancy block source is immutable' USING ERRCODE='23514';END IF;RETURN NEW;
END;$$;
CREATE TRIGGER block_write_guard BEFORE INSERT OR UPDATE ON occupancy_blocks FOR EACH ROW EXECUTE FUNCTION guard_block_write();
CREATE FUNCTION validate_reservation_block() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a uuid;r uuid;v unit_reservations%ROWTYPE;n integer;
BEGIN
 a:=NEW.account_id;
 IF TG_TABLE_NAME='unit_reservations' THEN r:=NEW.id;ELSE r:=NEW.reservation_id;END IF;
 SELECT * INTO v FROM unit_reservations WHERE account_id=a AND id=r;
 SELECT count(*) INTO n FROM occupancy_blocks WHERE account_id=a AND reservation_id=r AND unit_id=v.unit_id AND start_on=v.start_on AND end_exclusive=v.end_exclusive AND block_state=CASE WHEN v.state='active' THEN 'committed' ELSE 'cancelled' END;
 IF n<>1 THEN RAISE EXCEPTION 'reservation and blocking interval must match' USING ERRCODE='23514';END IF;RETURN NULL;
END;$$;
CREATE CONSTRAINT TRIGGER reservation_block_check AFTER INSERT OR UPDATE ON unit_reservations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_reservation_block();
CREATE CONSTRAINT TRIGGER block_source_check AFTER INSERT OR UPDATE ON occupancy_blocks DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_reservation_block();
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['properties','units','ownership_arrangements','ownership_shares','unit_reservations','occupancy_blocks'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY account_scope ON %I USING(account_id=NULLIF(current_setting(''app.account_id'',true),'''')::uuid) WITH CHECK(account_id=NULLIF(current_setting(''app.account_id'',true),'''')::uuid)',t);
 END LOOP;
END;$$;

ALTER TABLE ownership_arrangements ADD CONSTRAINT activation_metadata CHECK(state='draft' OR (activated_by IS NOT NULL AND activated_at IS NOT NULL));
CREATE FUNCTION freeze_operating_landlord() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.landlord_party_id IS DISTINCT FROM OLD.landlord_party_id AND EXISTS(SELECT 1 FROM ownership_arrangements WHERE account_id=OLD.id AND state<>'draft')
 THEN RAISE EXCEPTION 'operating landlord binding has committed history' USING ERRCODE='23514';END IF;RETURN NEW;
END;$$;
CREATE TRIGGER operating_landlord_history BEFORE UPDATE OF landlord_party_id ON landlord_accounts FOR EACH ROW EXECUTE FUNCTION freeze_operating_landlord();
