-- CR-004 LP-18/22: tenant administration uses rental_accounts, not the general API role.
GRANT SELECT,INSERT ON tenant_identifier_revisions TO rental_accounts;
GRANT USAGE ON SEQUENCE tenant_identifier_revisions_sequence_seq TO rental_accounts;
REVOKE INSERT ON tenant_identifier_revisions FROM rental_api;
REVOKE USAGE ON SEQUENCE tenant_identifier_revisions_sequence_seq FROM rental_api;
-- Restore the physical-possession guard lost in the earlier financial-closure guard replacement.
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
  IF NOT EXISTS(SELECT 1 FROM ownership_arrangements WHERE account_id=NEW.account_id AND property_id=NEW.property_id AND state IN('active','retired') AND effective_from<=NEW.start_on AND (effective_to IS NULL OR effective_to>NEW.start_on))
  THEN RAISE EXCEPTION 'ownership coverage required' USING ERRCODE='23514';END IF;
  IF NEW.current_terms_id IS NULL OR NEW.base_terms_id IS DISTINCT FROM NEW.current_terms_id THEN RAISE EXCEPTION 'reviewed terms required' USING ERRCODE='23514';END IF;
  IF NEW.previous_lease_id IS NOT NULL THEN
   SELECT * INTO prior FROM leases WHERE account_id=NEW.account_id AND id=NEW.previous_lease_id;
   IF prior.state<>'active' OR prior.end_exclusive IS NULL OR prior.end_exclusive<>NEW.start_on OR
     (prior.tenant_id,prior.unit_id,prior.property_id,prior.currency) IS DISTINCT FROM(NEW.tenant_id,NEW.unit_id,NEW.property_id,NEW.currency)
   THEN RAISE EXCEPTION 'renewal must match predecessor continuity' USING ERRCODE='23514';END IF;
  END IF;
  -- Contractual expiry cannot release actual physical possession.
  IF EXISTS(SELECT 1 FROM leases l WHERE l.account_id=NEW.account_id AND l.unit_id=NEW.unit_id AND l.state='active' AND l.closed_at IS NULL
    AND l.id IS DISTINCT FROM NEW.previous_lease_id
    AND NOT EXISTS(SELECT 1 FROM leases successor WHERE successor.account_id=l.account_id AND successor.previous_lease_id=l.id AND successor.state='active'))
  THEN RAISE EXCEPTION 'existing occupancy needs actual closure or linked renewal' USING ERRCODE='23514';END IF;
 END IF;
 RETURN NEW;
END;$$;
