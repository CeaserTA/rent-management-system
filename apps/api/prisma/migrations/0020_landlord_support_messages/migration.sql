-- CR-005 SUP-001/SUP-002; LP-11/LP-13/LP-40. In-app landlord support, no external delivery.
CREATE TABLE support_messages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid NOT NULL REFERENCES landlord_accounts(id),
 sender_id uuid NOT NULL REFERENCES users(id),
 sender_name text NOT NULL,
 sender_email text NOT NULL,
 message text NOT NULL CHECK(length(btrim(message)) BETWEEN 1 AND 4000),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(account_id,id)
);
CREATE INDEX support_messages_created ON support_messages(created_at DESC,id DESC);
ALTER TABLE support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_messages FORCE ROW LEVEL SECURITY;
CREATE POLICY account_scope ON support_messages
 USING(account_id=NULLIF(current_setting('app.account_id',true),'')::uuid)
 WITH CHECK(account_id=NULLIF(current_setting('app.account_id',true),'')::uuid);
CREATE TRIGGER support_messages_immutable BEFORE UPDATE OR DELETE ON support_messages
 FOR EACH ROW EXECUTE FUNCTION immutable_history();
GRANT SELECT,INSERT ON support_messages TO rental_accounts;
GRANT SELECT ON support_messages TO rental_backup;

-- The only cross-account read verifies current operator authority and its live session.
CREATE FUNCTION platform_support_inbox(actor uuid,family uuid,claimed_auth_version integer,cursor_id uuid)
RETURNS TABLE(id uuid,account_id uuid,account_name text,sender_name text,sender_email text,message text,created_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF NOT EXISTS(
  SELECT 1 FROM public.users u
  JOIN public.session_families f ON f.user_id=u.id
  JOIN public.platform_operator_grants g ON g.user_id=u.id
  WHERE u.id=actor AND u.status='active' AND u.credential_state='ready' AND u.auth_version=claimed_auth_version
    AND f.id=family AND f.revoked_at IS NULL AND f.expires_at>clock_timestamp()
    AND g.permission_code='accounts.provision' AND g.state='active'
 ) THEN RAISE EXCEPTION 'Current platform administrator authority required' USING ERRCODE='42501';END IF;
 RETURN QUERY SELECT m.id,m.account_id,a.name::text,m.sender_name,m.sender_email,m.message,m.created_at
 FROM public.support_messages m JOIN public.landlord_accounts a ON a.id=m.account_id
 WHERE cursor_id IS NULL OR (m.created_at,m.id)<(SELECT c.created_at,c.id FROM public.support_messages c WHERE c.id=cursor_id)
 ORDER BY m.created_at DESC,m.id DESC LIMIT 100;
END;$$;
REVOKE ALL ON FUNCTION platform_support_inbox(uuid,uuid,integer,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_support_inbox(uuid,uuid,integer,uuid) TO rental_accounts;
