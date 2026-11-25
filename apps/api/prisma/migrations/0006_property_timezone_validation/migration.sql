-- LP-16: validate one timezone without enumerating the full timezone catalog on every property write.
CREATE OR REPLACE FUNCTION check_property_write() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE local_today date;
BEGIN
 PERFORM 1 FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
 PERFORM timezone(NEW.timezone,now());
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
