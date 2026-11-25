-- Phase 4 LP-18–LP-20. Profiles, protected immutable identity history, exceptions and tenant-only links.
ALTER TABLE membership_grants DROP CONSTRAINT membership_grants_permission_code_check;
ALTER TABLE membership_grants ADD CONSTRAINT membership_grants_permission_code_check CHECK(permission_code IN('files.read','files.upload','files.identity','audit.read','foundation.read','ownership.read','ownership.manage','properties.read','properties.manage','ownership.activate','tenants.read','tenants.manage','tenants.identity','tenants.verify','tenants.invite'));
CREATE TABLE tenants(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL REFERENCES landlord_accounts,resource_id uuid NOT NULL,
 full_name varchar(200) NOT NULL CHECK(length(trim(full_name))>0),phone varchar(30),email varchar(254),
 preferred_channel text NOT NULL CHECK(preferred_channel IN('sms','email')),language varchar(35) NOT NULL,
 state text NOT NULL DEFAULT 'prospect' CHECK(state IN('prospect','active','notice_given','past','blacklisted')),
 current_identity_id uuid,version integer NOT NULL DEFAULT 1 CHECK(version>0),
 archived_at timestamptz,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(account_id,resource_id) REFERENCES protected_resources(account_id,id),
 CHECK(resource_id=id),CHECK(phone IS NOT NULL OR email IS NOT NULL),
 CHECK(phone IS NULL OR phone~'^\+[1-9][0-9]{6,14}$'),CHECK(email IS NULL OR email~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
 CHECK((preferred_channel='sms' AND phone IS NOT NULL) OR(preferred_channel='email' AND email IS NOT NULL)),
 UNIQUE(account_id,id)
);
CREATE TABLE tenant_identity_documents(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,tenant_id uuid NOT NULL,
 document_type text NOT NULL CHECK(document_type IN('national_id','passport')),issuing_country char(2) NOT NULL CHECK(issuing_country~'^[A-Z]{2}$'),
 identifier_ciphertext text NOT NULL CHECK(length(identifier_ciphertext)>40),blind_index char(64) NOT NULL CHECK(blind_index~'^[a-f0-9]{64}$'),
 key_version integer NOT NULL CHECK(key_version=1),created_by uuid NOT NULL REFERENCES users,created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(account_id,tenant_id) REFERENCES tenants(account_id,id),UNIQUE(account_id,id),UNIQUE(account_id,tenant_id,id),
 UNIQUE(account_id,document_type,issuing_country,blind_index)
);
ALTER TABLE tenants ADD CONSTRAINT current_tenant_identity FOREIGN KEY(account_id,id,current_identity_id) REFERENCES tenant_identity_documents(account_id,tenant_id,id) DEFERRABLE INITIALLY DEFERRED;
CREATE TABLE identity_verifications(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,tenant_id uuid NOT NULL,identity_document_id uuid NOT NULL,
 sequence bigint GENERATED ALWAYS AS IDENTITY,result text NOT NULL CHECK(result IN('pending','verified','rejected')),
 verified_by uuid NOT NULL REFERENCES users,verified_at timestamptz NOT NULL DEFAULT now(),notes_ciphertext text,key_version integer NOT NULL CHECK(key_version=1),
 FOREIGN KEY(account_id,tenant_id,identity_document_id) REFERENCES tenant_identity_documents(account_id,tenant_id,id),UNIQUE(account_id,id)
);
CREATE TABLE identity_exceptions(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,tenant_id uuid NOT NULL,reason_ciphertext text NOT NULL,
 authorized_by uuid NOT NULL REFERENCES users,authorized_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz,
 revoked_at timestamptz,revoked_by uuid REFERENCES users,revoke_reason_ciphertext text,version integer NOT NULL DEFAULT 1,key_version integer NOT NULL CHECK(key_version=1),
 FOREIGN KEY(account_id,tenant_id) REFERENCES tenants(account_id,id),UNIQUE(account_id,id),
 CHECK(expires_at IS NULL OR (isfinite(expires_at) AND expires_at>authorized_at)),
 CHECK((revoked_at IS NULL AND revoked_by IS NULL AND revoke_reason_ciphertext IS NULL) OR (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revoke_reason_ciphertext IS NOT NULL))
);
CREATE TABLE tenant_identity_attachments(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,tenant_id uuid NOT NULL,identity_document_id uuid NOT NULL,file_id uuid NOT NULL,
 attached_by uuid NOT NULL REFERENCES users,attached_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(account_id,tenant_id,identity_document_id) REFERENCES tenant_identity_documents(account_id,tenant_id,id),
 FOREIGN KEY(account_id,file_id) REFERENCES files(account_id,id),UNIQUE(account_id,identity_document_id,file_id)
);
ALTER TABLE tenant_links ADD COLUMN tenant_id uuid;
ALTER TABLE tenant_links DROP CONSTRAINT tenant_links_state_check;
ALTER TABLE tenant_links ADD CONSTRAINT tenant_links_state_check CHECK(state IN('invited','active','revoked'));
ALTER TABLE tenant_links ADD CONSTRAINT actual_tenant_link FOREIGN KEY(account_id,tenant_id) REFERENCES tenants(account_id,id);
ALTER TABLE tenant_links ADD CONSTRAINT actual_tenant_parent CHECK(tenant_id IS NULL OR resource_id=tenant_id);
ALTER TABLE tenant_links ADD UNIQUE(account_id,id,user_id);
CREATE UNIQUE INDEX one_live_tenant_identity ON tenant_links(account_id,tenant_id) WHERE tenant_id IS NOT NULL AND state IN('invited','active');
ALTER TABLE unit_reservations ADD COLUMN tenant_id uuid;
ALTER TABLE unit_reservations ADD CONSTRAINT reservation_tenant_scope FOREIGN KEY(account_id,tenant_id) REFERENCES tenants(account_id,id);
CREATE TABLE tenant_portal_invitations(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,tenant_id uuid NOT NULL,link_id uuid NOT NULL,to_user_id uuid NOT NULL,
 token_hash char(64) NOT NULL UNIQUE,email_ciphertext text NOT NULL,expires_at timestamptz NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN('pending','accepted','revoked')),accepted_at timestamptz,revoked_at timestamptz,
 invited_by uuid NOT NULL REFERENCES users,version integer NOT NULL DEFAULT 1,
 FOREIGN KEY(account_id,tenant_id) REFERENCES tenants(account_id,id),
 FOREIGN KEY(account_id,link_id,to_user_id) REFERENCES tenant_links(account_id,id,user_id),UNIQUE(account_id,id)
);
CREATE UNIQUE INDEX one_pending_tenant_invitation ON tenant_portal_invitations(account_id,tenant_id) WHERE state='pending';
CREATE TABLE tenant_portal_deliveries(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,invitation_id uuid NOT NULL,encrypted_payload text NOT NULL,
 transport_code text NOT NULL CHECK(transport_code IN('dev-spool','smtp')),state text NOT NULL DEFAULT 'queued' CHECK(state IN('queued','delivered','expired')),
 attempts integer NOT NULL DEFAULT 0,leased_until timestamptz,created_at timestamptz NOT NULL DEFAULT now(),delivered_at timestamptz,last_error_code text,
 FOREIGN KEY(account_id,invitation_id) REFERENCES tenant_portal_invitations(account_id,id),UNIQUE(invitation_id)
);
CREATE INDEX tenant_list_scope ON tenants(account_id,archived_at,state,id);
CREATE INDEX verification_current ON identity_verifications(account_id,tenant_id,identity_document_id,sequence DESC);
CREATE INDEX exception_current ON identity_exceptions(account_id,tenant_id,revoked_at,expires_at);
CREATE INDEX attachment_tenant ON tenant_identity_attachments(account_id,tenant_id,identity_document_id);
CREATE FUNCTION tenant_identity_ready(a uuid,t uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM tenants p WHERE p.account_id=a AND p.id=t AND p.archived_at IS NULL AND (
  (SELECT v.result FROM identity_verifications v WHERE v.account_id=a AND v.tenant_id=t AND v.identity_document_id=p.current_identity_id ORDER BY v.sequence DESC LIMIT 1)='verified'
  OR EXISTS(SELECT 1 FROM identity_exceptions e WHERE e.account_id=a AND e.tenant_id=t AND e.revoked_at IS NULL AND (e.expires_at IS NULL OR e.expires_at>now()))
 ));
$$;
REVOKE ALL ON FUNCTION tenant_identity_ready(uuid,uuid) FROM PUBLIC;
CREATE FUNCTION tenant_profile_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM protected_resources WHERE account_id=NEW.account_id AND id=NEW.resource_id AND parent_kind='tenant' AND access_class='staff' AND owner_user_id IS NULL)
 THEN RAISE EXCEPTION 'typed private tenant parent required' USING ERRCODE='23514';END IF;
 IF TG_OP='UPDATE' AND ((NEW.id,NEW.account_id,NEW.resource_id) IS DISTINCT FROM(OLD.id,OLD.account_id,OLD.resource_id) OR OLD.archived_at IS NOT NULL)
 THEN RAISE EXCEPTION 'immutable tenant scope/archive' USING ERRCODE='23514';END IF;
 IF NEW.state IN('active','notice_given') AND (TG_OP='INSERT' OR NEW.state IS DISTINCT FROM OLD.state) AND NOT (COALESCE((SELECT v.result FROM identity_verifications v WHERE v.account_id=NEW.account_id AND v.tenant_id=NEW.id AND v.identity_document_id=NEW.current_identity_id ORDER BY v.sequence DESC LIMIT 1)='verified',false) OR EXISTS(SELECT 1 FROM identity_exceptions e WHERE e.account_id=NEW.account_id AND e.tenant_id=NEW.id AND e.revoked_at IS NULL AND (e.expires_at IS NULL OR e.expires_at>now())))
 THEN RAISE EXCEPTION 'verified identity or authorized live exception required' USING ERRCODE='23514';END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER tenant_profile_write BEFORE INSERT OR UPDATE ON tenants FOR EACH ROW EXECUTE FUNCTION tenant_profile_guard();
CREATE FUNCTION tenant_exception_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE principal uuid;
BEGIN
 SELECT principal_user_id INTO principal FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
 IF principal IS NULL OR NEW.authorized_by<>principal OR (NEW.revoked_by IS NOT NULL AND NEW.revoked_by<>principal)
 THEN RAISE EXCEPTION 'landlord exception authority required' USING ERRCODE='23514';END IF;
 IF TG_OP='UPDATE' AND ((NEW.id,NEW.account_id,NEW.tenant_id,NEW.reason_ciphertext,NEW.authorized_by,NEW.authorized_at,NEW.expires_at,NEW.key_version) IS DISTINCT FROM(OLD.id,OLD.account_id,OLD.tenant_id,OLD.reason_ciphertext,OLD.authorized_by,OLD.authorized_at,OLD.expires_at,OLD.key_version) OR OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL)
 THEN RAISE EXCEPTION 'exception can only be revoked once' USING ERRCODE='23514';END IF;RETURN NEW;
END;$$;
CREATE TRIGGER tenant_exception_write BEFORE INSERT OR UPDATE ON identity_exceptions FOR EACH ROW EXECUTE FUNCTION tenant_exception_guard();
CREATE FUNCTION tenant_attachment_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM files f JOIN document_links d ON d.account_id=f.account_id AND d.file_id=f.id AND d.parent_id=f.parent_id WHERE f.account_id=NEW.account_id AND f.id=NEW.file_id AND f.parent_id=NEW.tenant_id AND f.sensitivity='identity' AND f.scan_state='clean')
 THEN RAISE EXCEPTION 'verified clean private tenant file required' USING ERRCODE='23514';END IF;RETURN NEW;
END;$$;
CREATE TRIGGER tenant_attachment_write BEFORE INSERT ON tenant_identity_attachments FOR EACH ROW EXECUTE FUNCTION tenant_attachment_guard();
CREATE FUNCTION actual_tenant_link_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.tenant_id IS NOT NULL THEN
  PERFORM 1 FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
  IF NEW.state<>'revoked' AND NOT EXISTS(SELECT 1 FROM tenants WHERE account_id=NEW.account_id AND id=NEW.tenant_id AND archived_at IS NULL) THEN RAISE EXCEPTION 'tenant unavailable' USING ERRCODE='23514';END IF;
  IF TG_OP='UPDATE' AND (NEW.id,NEW.account_id,NEW.user_id,NEW.resource_id,NEW.tenant_id) IS DISTINCT FROM(OLD.id,OLD.account_id,OLD.user_id,OLD.resource_id,OLD.tenant_id) THEN RAISE EXCEPTION 'portal identity binding is immutable' USING ERRCODE='23514';END IF;
 END IF;RETURN NEW;
END;$$;
CREATE TRIGGER actual_tenant_link_write BEFORE INSERT OR UPDATE ON tenant_links FOR EACH ROW EXECUTE FUNCTION actual_tenant_link_guard();
CREATE FUNCTION tenant_archive_links() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.archived_at IS NOT NULL AND OLD.archived_at IS NULL THEN
  UPDATE tenant_links SET state='revoked',grant_version=grant_version+1 WHERE account_id=NEW.account_id AND tenant_id=NEW.id AND state<>'revoked';
  UPDATE tenant_portal_invitations SET state='revoked',revoked_at=now(),version=version+1 WHERE account_id=NEW.account_id AND tenant_id=NEW.id AND state='pending';
  UPDATE protected_resources SET state='archived',version=version+1 WHERE account_id=NEW.account_id AND id=NEW.id;
 END IF;RETURN NEW;
END;$$;
CREATE TRIGGER tenant_archived AFTER UPDATE ON tenants FOR EACH ROW EXECUTE FUNCTION tenant_archive_links();
CREATE FUNCTION reservation_tenant_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN RAISE EXCEPTION 'reservation tenant binding is immutable' USING ERRCODE='23514';END IF;
 IF TG_OP='INSERT' AND NEW.tenant_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM tenants WHERE account_id=NEW.account_id AND id=NEW.tenant_id AND archived_at IS NULL) THEN RAISE EXCEPTION 'tenant unavailable' USING ERRCODE='23514';END IF;RETURN NEW;
END;$$;
CREATE TRIGGER reservation_tenant_write BEFORE INSERT OR UPDATE ON unit_reservations FOR EACH ROW EXECUTE FUNCTION reservation_tenant_guard();
DO $$DECLARE t text;BEGIN
 FOREACH t IN ARRAY ARRAY['tenant_identity_documents','identity_verifications','tenant_identity_attachments'] LOOP
 EXECUTE format('CREATE TRIGGER immutable_tenant_history BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION immutable_history()',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['tenants','tenant_identity_documents','identity_verifications','identity_exceptions','tenant_identity_attachments','tenant_portal_invitations','tenant_portal_deliveries'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY account_scope ON %I USING(account_id=NULLIF(current_setting(''app.account_id'',true),'''')::uuid) WITH CHECK(account_id=NULLIF(current_setting(''app.account_id'',true),'''')::uuid)',t);
 END LOOP;
END;$$;
CREATE FUNCTION tenant_invitation_scope(h text) RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT account_id FROM public.tenant_portal_invitations WHERE token_hash=h;
$$;
REVOKE ALL ON FUNCTION tenant_invitation_scope(text) FROM PUBLIC;
CREATE FUNCTION claim_tenant_deliveries(batch_size integer,requested_transport text) RETURNS TABLE(id uuid,account_id uuid,encrypted_payload text)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 WITH picked AS(SELECT d.id FROM public.tenant_portal_deliveries d
 JOIN public.tenant_portal_invitations i ON i.account_id=d.account_id AND i.id=d.invitation_id
 JOIN public.tenants t ON t.account_id=i.account_id AND t.id=i.tenant_id
 JOIN public.landlord_accounts a ON a.id=i.account_id
 WHERE d.transport_code=requested_transport AND d.state='queued' AND (d.leased_until IS NULL OR d.leased_until<now()) AND i.state='pending' AND i.expires_at>now() AND t.archived_at IS NULL AND a.state='active'
 ORDER BY d.created_at FOR UPDATE OF d SKIP LOCKED LIMIT greatest(1,least(batch_size,25)))
 UPDATE public.tenant_portal_deliveries d SET leased_until=now()+interval '30 seconds',attempts=attempts+1 FROM picked p WHERE d.id=p.id RETURNING d.id,d.account_id,d.encrypted_payload;
$$;
REVOKE ALL ON FUNCTION claim_tenant_deliveries(integer,text) FROM PUBLIC;

CREATE FUNCTION tenant_email_invites() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.email IS DISTINCT FROM OLD.email THEN
  UPDATE tenant_portal_invitations SET state='revoked',revoked_at=now(),version=version+1 WHERE account_id=NEW.account_id AND tenant_id=NEW.id AND state='pending';
  UPDATE tenant_links SET state='revoked',grant_version=grant_version+1 WHERE account_id=NEW.account_id AND tenant_id=NEW.id AND state='invited';
 END IF;RETURN NEW;
END;$$;
CREATE TRIGGER tenant_contact_invites AFTER UPDATE OF email ON tenants FOR EACH ROW EXECUTE FUNCTION tenant_email_invites();
CREATE FUNCTION tenant_verification_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM tenants WHERE account_id=NEW.account_id AND id=NEW.tenant_id AND current_identity_id=NEW.identity_document_id AND archived_at IS NULL)
 THEN RAISE EXCEPTION 'verification must name current tenant identity' USING ERRCODE='23514';END IF;
 IF NOT EXISTS(SELECT 1 FROM memberships m JOIN landlord_accounts a ON a.id=m.account_id WHERE m.account_id=NEW.account_id AND m.user_id=NEW.verified_by AND m.state='active' AND m.role_code IN('landlord','assistant','accountant') AND ((m.role_code='landlord' AND a.principal_user_id=m.user_id) OR EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=m.account_id AND g.membership_id=m.id AND g.permission_code='tenants.verify' AND (g.resource_id IS NULL OR g.resource_id=NEW.tenant_id))))
 THEN RAISE EXCEPTION 'current verifier authority required' USING ERRCODE='23514';END IF;RETURN NEW;
END;$$;
CREATE TRIGGER current_verifier BEFORE INSERT ON identity_verifications FOR EACH ROW EXECUTE FUNCTION tenant_verification_guard();
