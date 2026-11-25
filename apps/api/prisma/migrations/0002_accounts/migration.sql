-- Phase 2 LP-13–LP-15. No properties, share arrangements or financial domain tables.
ALTER TABLE users ADD COLUMN credential_state text NOT NULL DEFAULT 'ready' CHECK(credential_state IN('ready','invited'));
ALTER TABLE memberships DROP CONSTRAINT memberships_role_code_check;
ALTER TABLE memberships ADD CONSTRAINT memberships_role_code_check CHECK(role_code IN('landlord','accountant','assistant','coowner'));
CREATE TABLE ownership_parties(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL REFERENCES landlord_accounts,
 party_type text NOT NULL CHECK(party_type IN('person','organization')),legal_name varchar(200) NOT NULL CHECK(length(trim(legal_name))>0),
 email varchar(254),phone varchar(40),address varchar(500),state text NOT NULL DEFAULT 'active' CHECK(state IN('active','archived')),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(account_id,id)
);
ALTER TABLE landlord_accounts ADD COLUMN landlord_party_id uuid;
ALTER TABLE landlord_accounts ADD FOREIGN KEY(id,landlord_party_id) REFERENCES ownership_parties(account_id,id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE memberships ADD COLUMN ownership_party_id uuid;
ALTER TABLE memberships ADD FOREIGN KEY(account_id,ownership_party_id) REFERENCES ownership_parties(account_id,id);
ALTER TABLE memberships ADD CONSTRAINT coowner_requires_party CHECK((role_code='coowner')=(ownership_party_id IS NOT NULL));
ALTER TABLE memberships ADD UNIQUE(account_id,id,user_id);
ALTER TABLE membership_grants DROP CONSTRAINT membership_grants_permission_code_check;
ALTER TABLE membership_grants ADD CONSTRAINT membership_grants_permission_code_check CHECK(permission_code IN('files.read','files.upload','files.identity','audit.read','foundation.read','ownership.read','ownership.manage'));
CREATE TABLE account_invitations(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL REFERENCES landlord_accounts,membership_id uuid NOT NULL,to_user_id uuid NOT NULL,
 role_code text NOT NULL CHECK(role_code IN('landlord','accountant','assistant','coowner')),email_ciphertext text NOT NULL,recipient_lookup text NOT NULL,
 token_hash text NOT NULL UNIQUE,grants jsonb NOT NULL CHECK(jsonb_typeof(grants)='array' AND jsonb_array_length(grants)<=64),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN('pending','accepted','revoked')),
 expires_at timestamptz NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),accepted_at timestamptz,revoked_at timestamptz,
 invited_by uuid NOT NULL REFERENCES users,version integer NOT NULL DEFAULT 1,UNIQUE(account_id,id),
 FOREIGN KEY(account_id,membership_id,to_user_id) REFERENCES memberships(account_id,id,user_id)
);
CREATE UNIQUE INDEX one_pending_invitation ON account_invitations(account_id,to_user_id) WHERE state='pending';
CREATE TABLE invitation_deliveries(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,invitation_id uuid NOT NULL,encrypted_payload text NOT NULL,
 state text NOT NULL DEFAULT 'queued' CHECK(state IN('queued','delivered','expired')),attempts integer NOT NULL DEFAULT 0,leased_until timestamptz,last_error_code text,
 created_at timestamptz NOT NULL DEFAULT now(),delivered_at timestamptz,
 FOREIGN KEY(account_id,invitation_id) REFERENCES account_invitations(account_id,id),UNIQUE(invitation_id)
);
CREATE TABLE provisioning_requests(
 actor_user_id uuid NOT NULL REFERENCES users,client_key varchar(128) NOT NULL,request_hash text NOT NULL,protected_result jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(actor_user_id,client_key)
);
CREATE TRIGGER provisioning_history_immutable BEFORE UPDATE OR DELETE ON provisioning_requests FOR EACH ROW EXECUTE FUNCTION immutable_history();
CREATE FUNCTION principal_role_binding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.role_code='landlord' AND NOT EXISTS(SELECT 1 FROM landlord_accounts a WHERE a.id=NEW.account_id AND a.principal_user_id=NEW.user_id)
 THEN RAISE EXCEPTION 'landlord membership must bind the account principal' USING ERRCODE='23514';END IF;RETURN NEW;
END;$$;
CREATE TRIGGER principal_membership_binding BEFORE INSERT OR UPDATE ON memberships FOR EACH ROW EXECUTE FUNCTION principal_role_binding();
DO $$DECLARE name text;BEGIN
 FOREACH name IN ARRAY ARRAY['ownership_parties','account_invitations','invitation_deliveries'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',name);EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',name);
 EXECUTE format('CREATE POLICY account_scope ON %I USING(account_id=NULLIF(current_setting(''app.account_id'',true),'''')::uuid) WITH CHECK(account_id=NULLIF(current_setting(''app.account_id'',true),'''')::uuid)',name);
 END LOOP;
END;$$;
CREATE INDEX invitation_recipient ON account_invitations(recipient_lookup,state,expires_at);
CREATE INDEX ownership_party_account ON ownership_parties(account_id,state,legal_name,id);
-- Narrow global lookup/claim helpers support opaque invitation tokens and durable delivery.
CREATE FUNCTION invitation_scope(lookup_hash text) RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT account_id FROM public.account_invitations WHERE token_hash=lookup_hash;
$$;
REVOKE ALL ON FUNCTION invitation_scope(text) FROM PUBLIC;
CREATE FUNCTION claim_invitation_deliveries(batch_size integer) RETURNS TABLE(id uuid,account_id uuid,encrypted_payload text)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 WITH picked AS(
 SELECT d.id FROM public.invitation_deliveries d JOIN public.account_invitations i ON i.id=d.invitation_id
 WHERE d.state='queued' AND (d.leased_until IS NULL OR d.leased_until<now()) AND i.state='pending' AND i.expires_at>now()
 ORDER BY d.created_at LIMIT greatest(1,least(batch_size,25)) FOR UPDATE OF d SKIP LOCKED
 ) UPDATE public.invitation_deliveries d SET leased_until=now()+interval '30 seconds',attempts=attempts+1 FROM picked p WHERE d.id=p.id
 RETURNING d.id,d.account_id,d.encrypted_payload;
$$;
REVOKE ALL ON FUNCTION claim_invitation_deliveries(integer) FROM PUBLIC;
