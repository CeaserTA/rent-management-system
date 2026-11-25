-- Phase 10 refinement: Allow rental_api to delete unused properties (zero units/leases/reservations/financials/files)
-- while preserving committed ownership immutability for all normal operations.

GRANT DELETE ON properties, ownership_arrangements, ownership_shares, protected_resources TO rental_api;

CREATE OR REPLACE FUNCTION guard_arrangement_write() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a uuid; p uuid; local_today date;
BEGIN
  IF TG_OP = 'DELETE' THEN a := OLD.account_id; p := OLD.property_id; ELSE a := NEW.account_id; p := NEW.property_id; END IF;
  PERFORM 1 FROM landlord_accounts WHERE id = a FOR UPDATE;
  PERFORM 1 FROM properties WHERE account_id = a AND id = p FOR UPDATE;
  IF TG_OP = 'DELETE' AND current_setting('app.deleting_unused_property', true) = 'true' THEN
    RETURN OLD;
  END IF;
  IF TG_OP <> 'INSERT' AND OLD.state <> 'draft' THEN
    SELECT (now() AT TIME ZONE timezone)::date INTO local_today FROM properties WHERE account_id = a AND id = p;
    IF TG_OP = 'DELETE' OR OLD.state <> 'active' THEN RAISE EXCEPTION 'committed ownership is immutable' USING ERRCODE = '23514'; END IF;
    IF NEW.state <> 'retired' OR NEW.effective_to IS NULL OR NEW.effective_to <= OLD.effective_from OR NEW.effective_to < local_today
      OR (OLD.effective_to IS NOT NULL AND NEW.effective_to > OLD.effective_to)
      OR (NEW.id, NEW.account_id, NEW.property_id, NEW.effective_from, NEW.activated_by, NEW.activated_at)
         IS DISTINCT FROM (OLD.id, OLD.account_id, OLD.property_id, OLD.effective_from, OLD.activated_by, OLD.activated_at)
    THEN RAISE EXCEPTION 'only linked prospective closure is allowed' USING ERRCODE = '23514'; END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW.id, NEW.account_id, NEW.property_id) IS DISTINCT FROM (OLD.id, OLD.account_id, OLD.property_id) THEN RAISE EXCEPTION 'immutable arrangement scope' USING ERRCODE = '23514'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION guard_share_write() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a uuid; r uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN a := OLD.account_id; r := OLD.arrangement_id; ELSE a := NEW.account_id; r := NEW.arrangement_id; END IF;
  PERFORM 1 FROM landlord_accounts WHERE id = a FOR UPDATE;
  IF TG_OP = 'DELETE' AND current_setting('app.deleting_unused_property', true) = 'true' THEN
    RETURN OLD;
  END IF;
  IF EXISTS(SELECT 1 FROM ownership_arrangements WHERE account_id = a AND id = r AND state <> 'draft') THEN
    RAISE EXCEPTION 'committed shares are immutable' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW.id, NEW.account_id, NEW.arrangement_id) IS DISTINCT FROM (OLD.id, OLD.account_id, OLD.arrangement_id) THEN
    RAISE EXCEPTION 'immutable share scope' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
