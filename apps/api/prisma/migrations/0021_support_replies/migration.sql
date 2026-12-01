-- CR-006 SUP-003; LP-11/LP-13/LP-40. Replies extend immutable support messages.
CREATE TABLE support_replies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid NOT NULL,
 support_message_id uuid NOT NULL,
 responder_id uuid NOT NULL REFERENCES users(id),
 responder_name text NOT NULL,
 message text NOT NULL CHECK(length(btrim(message)) BETWEEN 1 AND 4000),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(account_id,support_message_id) REFERENCES support_messages(account_id,id),
 UNIQUE(account_id,id)
);
CREATE INDEX support_replies_thread ON support_replies(account_id,support_message_id,created_at DESC,id DESC);
ALTER TABLE support_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_replies FORCE ROW LEVEL SECURITY;
CREATE POLICY account_scope ON support_replies
 USING(account_id=NULLIF(current_setting('app.account_id',true),'')::uuid)
 WITH CHECK(account_id=NULLIF(current_setting('app.account_id',true),'')::uuid);
CREATE TRIGGER support_replies_immutable BEFORE UPDATE OR DELETE ON support_replies
 FOR EACH ROW EXECUTE FUNCTION immutable_history();
CREATE FUNCTION support_reply_authority() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM platform_operator_grants WHERE user_id=NEW.responder_id
  AND permission_code='accounts.provision' AND state='active' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Current platform administrator authority required' USING ERRCODE='42501';END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER support_reply_authority_guard BEFORE INSERT ON support_replies
 FOR EACH ROW EXECUTE FUNCTION support_reply_authority();
GRANT SELECT,INSERT ON support_replies TO rental_accounts;
GRANT SELECT ON support_replies TO rental_backup;

-- Resolve one support-only parent after current operator/session checks. It does not grant portfolio access.
CREATE FUNCTION platform_support_account(actor uuid,family uuid,claimed_auth_version integer,message_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF NOT EXISTS(
  SELECT 1 FROM public.users u
  JOIN public.session_families f ON f.user_id=u.id
  JOIN public.platform_operator_grants g ON g.user_id=u.id
  WHERE u.id=actor AND u.status='active' AND u.credential_state='ready' AND u.auth_version=claimed_auth_version
    AND f.id=family AND f.revoked_at IS NULL AND f.expires_at>clock_timestamp()
    AND g.permission_code='accounts.provision' AND g.state='active'
 ) THEN RAISE EXCEPTION 'Current platform administrator authority required' USING ERRCODE='42501';END IF;
 RETURN (SELECT m.account_id FROM public.support_messages m WHERE m.id=message_id);
END;$$;
REVOKE ALL ON FUNCTION platform_support_account(uuid,uuid,integer,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_support_account(uuid,uuid,integer,uuid) TO rental_accounts;
