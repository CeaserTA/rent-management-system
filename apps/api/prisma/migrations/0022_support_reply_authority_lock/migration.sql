-- Keep the account role read-only on privileged grants while the trigger locks current reply authority.
CREATE OR REPLACE FUNCTION support_reply_authority() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 PERFORM 1 FROM public.platform_operator_grants WHERE user_id=NEW.responder_id
  AND permission_code='accounts.provision' AND state='active' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Current platform administrator authority required' USING ERRCODE='42501';END IF;
 RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION support_reply_authority() FROM PUBLIC;
CREATE INDEX support_messages_account_created ON support_messages(account_id,created_at DESC,id DESC);
