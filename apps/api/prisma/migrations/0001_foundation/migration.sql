-- Phase 1 LP-07–LP-10. Domain tables arrive in their own later phase migrations.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
CREATE TABLE users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), normalized_login varchar(254) NOT NULL UNIQUE,
 password_hash text NOT NULL, display_name varchar(200) NOT NULL,
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled')), auth_version integer NOT NULL DEFAULT 1 CHECK(auth_version>0),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE platform_operator_grants(
 user_id uuid REFERENCES users ON DELETE RESTRICT, permission_code text NOT NULL CHECK(permission_code='accounts.provision'),
 state text NOT NULL CHECK(state IN('active','revoked')), granted_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,permission_code)
);
CREATE TABLE currencies(code char(3) PRIMARY KEY, minor_units smallint NOT NULL CHECK(minor_units BETWEEN 0 AND 4));
INSERT INTO currencies VALUES('UGX',0),('USD',2);
CREATE TABLE landlord_accounts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), principal_user_id uuid NOT NULL REFERENCES users ON DELETE RESTRICT,
 name varchar(200) NOT NULL, state text NOT NULL DEFAULT 'draft' CHECK(state IN('draft','active','suspended')),
 default_currency char(3) NOT NULL REFERENCES currencies, timezone text NOT NULL, locale varchar(20) NOT NULL DEFAULT 'en-UG',version integer NOT NULL DEFAULT 1 CHECK(version>0)
);
CREATE TABLE memberships(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL REFERENCES landlord_accounts ON DELETE RESTRICT,
 user_id uuid NOT NULL REFERENCES users ON DELETE RESTRICT,role_code text NOT NULL CHECK(role_code IN('landlord','accountant','assistant')),
 state text NOT NULL CHECK(state IN('active','invited','revoked')),grant_version integer NOT NULL DEFAULT 1,
 revoked_at timestamptz,UNIQUE(account_id,user_id),UNIQUE(account_id,id)
);
-- Internal parent registry, never client writable. Later domain migrations register real typed parents.
-- Only synthetic Phase 1 fixtures use foundation_fixture. There is no public registry-creation route.
CREATE TABLE protected_resources(
 id uuid NOT NULL DEFAULT gen_random_uuid(),account_id uuid NOT NULL REFERENCES landlord_accounts,
 parent_kind text NOT NULL CHECK(parent_kind IN('foundation_fixture','lease','tenant','expense','property')),
 display_name varchar(200) NOT NULL, owner_user_id uuid REFERENCES users, access_class text NOT NULL CHECK(access_class IN('staff','tenant_read')),
 state text NOT NULL DEFAULT 'active' CHECK(state IN('active','archived')),version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(account_id,id)
);
CREATE TABLE membership_grants(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL, membership_id uuid NOT NULL,
 permission_code text NOT NULL CHECK(permission_code IN('files.read','files.upload','files.identity','audit.read','foundation.read')),
 resource_id uuid,
 FOREIGN KEY(account_id,membership_id) REFERENCES memberships(account_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(account_id,resource_id) REFERENCES protected_resources(account_id,id) ON DELETE RESTRICT,
 UNIQUE NULLS NOT DISTINCT(account_id,membership_id,permission_code,resource_id)
);
CREATE TABLE tenant_links(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL REFERENCES landlord_accounts,user_id uuid NOT NULL REFERENCES users,
 resource_id uuid NOT NULL, state text NOT NULL CHECK(state IN('active','revoked')),grant_version integer NOT NULL DEFAULT 1,
 FOREIGN KEY(account_id,resource_id) REFERENCES protected_resources(account_id,id),UNIQUE(account_id,user_id,resource_id),UNIQUE(account_id,id)
);
CREATE TABLE session_families(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES users,created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,revoked_at timestamptz, revoke_reason text
);
CREATE TABLE refresh_sessions(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),family_id uuid NOT NULL REFERENCES session_families,token_hash text NOT NULL UNIQUE,
 expires_at timestamptz NOT NULL,used_at timestamptz,replaced_by_id uuid REFERENCES refresh_sessions,created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE recovery_tokens(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES users,token_hash text NOT NULL UNIQUE,
 expires_at timestamptz NOT NULL,consumed_at timestamptz,created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE recovery_deliveries(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),token_id uuid NOT NULL REFERENCES recovery_tokens,user_id uuid NOT NULL REFERENCES users,
 encrypted_token text NOT NULL,state text NOT NULL DEFAULT 'queued' CHECK(state IN('queued','delivered','expired')),
 leased_until timestamptz,attempts integer NOT NULL DEFAULT 0,created_at timestamptz NOT NULL DEFAULT now(),delivered_at timestamptz,last_error_code text
);
CREATE TABLE auth_rate_limits(key_hash text PRIMARY KEY,window_start timestamptz NOT NULL,hits integer NOT NULL);
CREATE TABLE identity_audit_events(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor_user_id uuid REFERENCES users,action_code text NOT NULL,
 session_id uuid,occurred_at timestamptz NOT NULL DEFAULT now(),request_id uuid NOT NULL
);
CREATE TABLE account_policy_versions(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL REFERENCES landlord_accounts,policy_key text NOT NULL,
 value jsonb NOT NULL,effective_from timestamptz NOT NULL DEFAULT now(),version integer NOT NULL DEFAULT 1,UNIQUE(account_id,policy_key,version)
);
CREATE TABLE audit_events(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL REFERENCES landlord_accounts,
 actor_user_id uuid REFERENCES users,process_identity text,action_code text NOT NULL,target_type text NOT NULL,target_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT now(),request_id uuid NOT NULL,reason text,safe_change jsonb NOT NULL DEFAULT '{}'
);
CREATE TABLE files(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL REFERENCES landlord_accounts,parent_id uuid NOT NULL,
 opaque_object_key text NOT NULL UNIQUE,clean_object_key text UNIQUE,object_version text,
 original_name varchar(255) NOT NULL,content_type text NOT NULL CHECK(content_type IN('application/pdf','image/jpeg','image/png')),
 byte_size bigint NOT NULL CHECK(byte_size>0),sha256 text NOT NULL CHECK(sha256~'^[a-f0-9]{64}$'),
 sensitivity text NOT NULL CHECK(sensitivity IN('standard','identity')),
 scan_state text NOT NULL DEFAULT 'quarantine' CHECK(scan_state IN('quarantine','clean','infected','rejected')),
 uploader uuid NOT NULL REFERENCES users,created_at timestamptz NOT NULL DEFAULT now(),version integer NOT NULL DEFAULT 1,
 FOREIGN KEY(account_id,parent_id) REFERENCES protected_resources(account_id,id),UNIQUE(account_id,id)
);
CREATE TABLE file_tickets(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL,file_id uuid NOT NULL,
 token_hash text NOT NULL UNIQUE,mode text NOT NULL CHECK(mode IN('upload','download')),claims jsonb NOT NULL,
 expires_at timestamptz NOT NULL,FOREIGN KEY(account_id,file_id) REFERENCES files(account_id,id)
);
CREATE TABLE document_links(
 account_id uuid NOT NULL,file_id uuid NOT NULL,parent_id uuid NOT NULL,
 FOREIGN KEY(account_id,file_id) REFERENCES files(account_id,id),FOREIGN KEY(account_id,parent_id) REFERENCES protected_resources(account_id,id),
 PRIMARY KEY(account_id,file_id,parent_id)
);
CREATE TABLE idempotency_requests(
 account_id uuid NOT NULL REFERENCES landlord_accounts,principal_id uuid NOT NULL REFERENCES users,route_key text NOT NULL,client_key varchar(128) NOT NULL,
 request_hash text NOT NULL,status integer NOT NULL,protected_result jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(account_id,principal_id,route_key,client_key)
);
CREATE TABLE outbox_events(
 event_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL REFERENCES landlord_accounts,
 aggregate_type text NOT NULL,aggregate_id uuid NOT NULL,event_type text NOT NULL,payload jsonb NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT now(),published_at timestamptz,attempt_count integer NOT NULL DEFAULT 0,
 next_attempt_at timestamptz NOT NULL DEFAULT now(),lease_owner uuid,leased_until timestamptz,UNIQUE(account_id,event_id)
);
CREATE TABLE processed_events(
 account_id uuid NOT NULL,event_id uuid NOT NULL,consumer_code text NOT NULL,processed_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(account_id,event_id) REFERENCES outbox_events(account_id,event_id),PRIMARY KEY(account_id,event_id,consumer_code)
);
CREATE TABLE job_runs(
 account_id uuid NOT NULL,event_id uuid NOT NULL,consumer_code text NOT NULL,state text NOT NULL CHECK(state='completed'),
 completed_at timestamptz NOT NULL DEFAULT now(),FOREIGN KEY(account_id,event_id) REFERENCES outbox_events(account_id,event_id),
 PRIMARY KEY(account_id,event_id,consumer_code)
);
CREATE FUNCTION immutable_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'append-only history' USING ERRCODE='42501';END;$$;
CREATE TRIGGER immutable_audit BEFORE UPDATE OR DELETE ON audit_events FOR EACH ROW EXECUTE FUNCTION immutable_history();
CREATE TRIGGER immutable_identity_audit BEFORE UPDATE OR DELETE ON identity_audit_events FOR EACH ROW EXECUTE FUNCTION immutable_history();
CREATE FUNCTION immutable_outbox_content() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.event_id,NEW.account_id,NEW.aggregate_type,NEW.aggregate_id,NEW.event_type,NEW.payload,NEW.occurred_at)
 IS DISTINCT FROM (OLD.event_id,OLD.account_id,OLD.aggregate_type,OLD.aggregate_id,OLD.event_type,OLD.payload,OLD.occurred_at)
 THEN RAISE EXCEPTION 'outbox source is immutable' USING ERRCODE='42501';END IF;RETURN NEW;END;$$;
CREATE TRIGGER outbox_source_immutable BEFORE UPDATE ON outbox_events FOR EACH ROW EXECUTE FUNCTION immutable_outbox_content();
CREATE FUNCTION valid_account_principal() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE root_id uuid;
BEGIN
 IF TG_TABLE_NAME='landlord_accounts' THEN root_id=NEW.id;ELSE root_id=NEW.account_id;END IF;
 IF EXISTS(SELECT 1 FROM landlord_accounts a WHERE a.id=root_id AND a.state='active'
 AND NOT EXISTS(SELECT 1 FROM memberships m WHERE m.account_id=a.id AND m.user_id=a.principal_user_id AND m.role_code='landlord' AND m.state='active'))
 THEN RAISE EXCEPTION 'active account requires its principal landlord membership' USING ERRCODE='23514';END IF;RETURN NEW;
END;$$;
CREATE CONSTRAINT TRIGGER account_principal_check AFTER INSERT OR UPDATE ON landlord_accounts DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION valid_account_principal();
CREATE CONSTRAINT TRIGGER membership_principal_check AFTER INSERT OR UPDATE ON memberships DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION valid_account_principal();
CREATE INDEX membership_identity ON memberships(user_id,state,account_id);
CREATE INDEX tenant_identity ON tenant_links(user_id,state,account_id);
CREATE INDEX refresh_family ON refresh_sessions(family_id);
CREATE INDEX recovery_user ON recovery_tokens(user_id,expires_at);
CREATE INDEX audit_account_time ON audit_events(account_id,occurred_at DESC,id);
CREATE INDEX files_parent ON files(account_id,parent_id,id);
CREATE INDEX pending_outbox ON outbox_events(next_attempt_at,event_id) WHERE published_at IS NULL;
CREATE INDEX outbox_account ON outbox_events(account_id,event_id);
DO $$
DECLARE table_name text;
BEGIN
 FOREACH table_name IN ARRAY ARRAY['protected_resources','membership_grants','account_policy_versions','audit_events','files','file_tickets','document_links','idempotency_requests','outbox_events','processed_events','job_runs']
 LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',table_name);
 EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',table_name);
 EXECUTE format('CREATE POLICY account_scope ON %I USING(account_id=NULLIF(current_setting(''app.account_id'',true),'''')::uuid) WITH CHECK(account_id=NULLIF(current_setting(''app.account_id'',true),'''')::uuid)',table_name);
 END LOOP;
END;$$;
-- Privileges are applied by the migration runner only when these local/runtime roles exist.
CREATE FUNCTION claim_outbox(batch_size integer,worker_id uuid) RETURNS TABLE(event_id uuid,account_id uuid)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 WITH picked AS(
 SELECT e.event_id FROM public.outbox_events e JOIN public.landlord_accounts a ON a.id=e.account_id AND a.state='active' WHERE e.published_at IS NULL AND e.next_attempt_at<=now() AND (e.leased_until IS NULL OR e.leased_until<now())
 ORDER BY e.next_attempt_at,e.event_id FOR UPDATE OF e SKIP LOCKED LIMIT LEAST(GREATEST(batch_size,1),100))
 UPDATE public.outbox_events e SET lease_owner=worker_id,leased_until=now()+interval '60 seconds',attempt_count=e.attempt_count+1 FROM picked
 WHERE e.event_id=picked.event_id RETURNING e.event_id,e.account_id
$$;
REVOKE ALL ON FUNCTION claim_outbox(integer,uuid) FROM PUBLIC;
