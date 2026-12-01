-- CR-009: no existing migration or account authority model is changed.
CREATE TABLE public_signup_requests(
 key_hash text PRIMARY KEY,request_hash text NOT NULL,user_id uuid NOT NULL REFERENCES users,
 account_id uuid NOT NULL REFERENCES landlord_accounts,created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER signup_requests_immutable BEFORE UPDATE OR DELETE ON public_signup_requests FOR EACH ROW EXECUTE FUNCTION immutable_history();
CREATE TABLE platform_pricing_catalog(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),version integer NOT NULL CHECK(version>0),
 currency char(3) NOT NULL REFERENCES currencies,plans jsonb NOT NULL CHECK(jsonb_typeof(plans)='array' AND jsonb_array_length(plans)=3),
 updated_by uuid REFERENCES users,updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO platform_pricing_catalog(singleton,version,currency,plans) VALUES(true,1,'UGX',
 '[{"id":"starter","name":"Starter","description":"Your landlord workspace, free to get started.","monthly":0,"annually":0,"features":[],"published":true},
 {"id":"growth","name":"Growth","description":"","monthly":null,"annually":null,"features":[],"published":false},
 {"id":"portfolio","name":"Portfolio","description":"","monthly":null,"annually":null,"features":[],"published":false}]');
-- Runtime accounts role cannot update operator grants. A narrow helper locks current
-- authority for a pricing write without granting it authority-table UPDATE rights.
CREATE FUNCTION lock_platform_pricing_operator(actor uuid,family uuid,auth_version integer) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 PERFORM u.id FROM public.users u JOIN public.session_families f ON f.user_id=u.id
 JOIN public.platform_operator_grants g ON g.user_id=u.id
 WHERE u.id=actor AND u.status='active' AND u.credential_state='ready' AND u.auth_version=$3
 AND f.id=family AND f.revoked_at IS NULL AND f.expires_at>now()
 AND g.permission_code='accounts.provision' AND g.state='active' FOR SHARE OF u,f,g;
 RETURN FOUND;
END;$$;
REVOKE ALL ON FUNCTION lock_platform_pricing_operator(uuid,uuid,integer) FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='rental_accounts') THEN
  GRANT SELECT,INSERT ON public_signup_requests TO rental_accounts;
  GRANT SELECT,UPDATE ON platform_pricing_catalog TO rental_accounts;
  GRANT EXECUTE ON FUNCTION lock_platform_pricing_operator(uuid,uuid,integer) TO rental_accounts;
 END IF;
END $$;
