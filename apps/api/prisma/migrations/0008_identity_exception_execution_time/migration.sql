-- LP-19: check exception expiry at actual execution after lock contention, not frozen transaction start.
CREATE OR REPLACE FUNCTION tenant_identity_ready(a uuid,t uuid) RETURNS boolean LANGUAGE sql VOLATILE AS $$
 SELECT EXISTS(SELECT 1 FROM tenants p WHERE p.account_id=a AND p.id=t AND p.archived_at IS NULL AND (
  (SELECT v.result FROM identity_verifications v WHERE v.account_id=a AND v.tenant_id=t AND v.identity_document_id=p.current_identity_id ORDER BY v.sequence DESC LIMIT 1)='verified'
  OR EXISTS(SELECT 1 FROM identity_exceptions e WHERE e.account_id=a AND e.tenant_id=t AND e.revoked_at IS NULL AND (e.expires_at IS NULL OR e.expires_at>clock_timestamp()))
 ));
$$;

CREATE OR REPLACE FUNCTION tenant_profile_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM protected_resources WHERE account_id=NEW.account_id AND id=NEW.resource_id AND parent_kind='tenant' AND access_class='staff' AND owner_user_id IS NULL)
 THEN RAISE EXCEPTION 'typed private tenant parent required' USING ERRCODE='23514';END IF;
 IF TG_OP='UPDATE' AND ((NEW.id,NEW.account_id,NEW.resource_id) IS DISTINCT FROM(OLD.id,OLD.account_id,OLD.resource_id) OR OLD.archived_at IS NOT NULL)
 THEN RAISE EXCEPTION 'immutable tenant scope/archive' USING ERRCODE='23514';END IF;
 IF NEW.state IN('active','notice_given') AND (TG_OP='INSERT' OR NEW.state IS DISTINCT FROM OLD.state) AND NOT (COALESCE((SELECT v.result FROM identity_verifications v WHERE v.account_id=NEW.account_id AND v.tenant_id=NEW.id AND v.identity_document_id=NEW.current_identity_id ORDER BY v.sequence DESC LIMIT 1)='verified',false) OR EXISTS(SELECT 1 FROM identity_exceptions e WHERE e.account_id=NEW.account_id AND e.tenant_id=NEW.id AND e.revoked_at IS NULL AND (e.expires_at IS NULL OR e.expires_at>clock_timestamp())))
 THEN RAISE EXCEPTION 'verified identity or authorized live exception required' USING ERRCODE='23514';END IF;
 RETURN NEW;
END;$$;

CREATE OR REPLACE FUNCTION tenant_exception_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE principal uuid;
BEGIN
 SELECT principal_user_id INTO principal FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
 IF TG_OP='INSERT' AND NEW.expires_at IS NOT NULL AND NEW.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'exception already expired' USING ERRCODE='23514';END IF;
 IF principal IS NULL OR NEW.authorized_by<>principal OR (NEW.revoked_by IS NOT NULL AND NEW.revoked_by<>principal)
 THEN RAISE EXCEPTION 'landlord exception authority required' USING ERRCODE='23514';END IF;
 IF TG_OP='UPDATE' AND ((NEW.id,NEW.account_id,NEW.tenant_id,NEW.reason_ciphertext,NEW.authorized_by,NEW.authorized_at,NEW.expires_at,NEW.key_version) IS DISTINCT FROM(OLD.id,OLD.account_id,OLD.tenant_id,OLD.reason_ciphertext,OLD.authorized_by,OLD.authorized_at,OLD.expires_at,OLD.key_version) OR OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL)
 THEN RAISE EXCEPTION 'exception can only be revoked once' USING ERRCODE='23514';END IF;RETURN NEW;
END;$$;

ALTER TABLE identity_exceptions ALTER COLUMN authorized_at SET DEFAULT clock_timestamp();
ALTER TABLE identity_verifications ALTER COLUMN verified_at SET DEFAULT clock_timestamp();
