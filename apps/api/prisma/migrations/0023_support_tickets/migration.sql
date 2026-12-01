-- CR-007 SUP-004–SUP-007; LP-11/LP-13/LP-40. Preserve original messages/replies.
CREATE TABLE support_tickets (
 account_id uuid NOT NULL,
 message_id uuid PRIMARY KEY,
 ticket_number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
 subject text NOT NULL CHECK(length(btrim(subject)) BETWEEN 1 AND 160),
 initial_status text NOT NULL DEFAULT 'pending' CHECK(initial_status IN ('pending','in_progress','solved')),
 FOREIGN KEY(account_id,message_id) REFERENCES support_messages(account_id,id),
 UNIQUE(account_id,message_id)
);
-- Existing messages had no subject or solved state. Replies justify In progress, never Solved.
INSERT INTO support_tickets(account_id,message_id,subject,initial_status)
 SELECT m.account_id,m.id,'General support',
 CASE WHEN EXISTS(SELECT 1 FROM support_replies r WHERE r.support_message_id=m.id AND r.account_id=m.account_id) THEN 'in_progress' ELSE 'pending' END
 FROM support_messages m ORDER BY m.created_at,m.id;
CREATE TABLE support_ticket_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid NOT NULL,
 message_id uuid NOT NULL,
 version integer NOT NULL CHECK(version>0),
 status text NOT NULL CHECK(status IN ('pending','in_progress','solved')),
 deleted boolean NOT NULL DEFAULT false,
 actor_id uuid NOT NULL REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(account_id,message_id) REFERENCES support_tickets(account_id,message_id),
 UNIQUE(account_id,message_id,version)
);
CREATE INDEX support_ticket_events_latest ON support_ticket_events(account_id,message_id,version DESC);
ALTER TABLE support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_tickets FORCE ROW LEVEL SECURITY;
ALTER TABLE support_ticket_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_ticket_events FORCE ROW LEVEL SECURITY;
CREATE POLICY account_scope ON support_tickets
 USING(account_id=NULLIF(current_setting('app.account_id',true),'')::uuid)
 WITH CHECK(account_id=NULLIF(current_setting('app.account_id',true),'')::uuid);
CREATE POLICY account_scope ON support_ticket_events
 USING(account_id=NULLIF(current_setting('app.account_id',true),'')::uuid)
 WITH CHECK(account_id=NULLIF(current_setting('app.account_id',true),'')::uuid);
CREATE TRIGGER support_tickets_immutable BEFORE UPDATE OR DELETE ON support_tickets
 FOR EACH ROW EXECUTE FUNCTION immutable_history();
CREATE TRIGGER support_ticket_events_immutable BEFORE UPDATE OR DELETE ON support_ticket_events
 FOR EACH ROW EXECUTE FUNCTION immutable_history();
CREATE FUNCTION support_ticket_event_authority() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE prior_version integer; prior_deleted boolean;
BEGIN
 PERFORM 1 FROM public.platform_operator_grants WHERE user_id=NEW.actor_id
  AND permission_code='accounts.provision' AND state='active' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Current platform administrator authority required' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.message_id::text,71823));
 SELECT version,deleted INTO prior_version,prior_deleted FROM public.support_ticket_events
  WHERE account_id=NEW.account_id AND message_id=NEW.message_id ORDER BY version DESC LIMIT 1;
 IF COALESCE(prior_deleted,false) OR NEW.version<>COALESCE(prior_version,0)+1 THEN
  RAISE EXCEPTION 'Support ticket version has changed' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION support_ticket_event_authority() FROM PUBLIC;
CREATE TRIGGER support_ticket_event_authority_guard BEFORE INSERT ON support_ticket_events
 FOR EACH ROW EXECUTE FUNCTION support_ticket_event_authority();
CREATE VIEW support_ticket_state WITH (security_invoker=true) AS
 SELECT t.account_id,t.message_id,t.ticket_number,t.subject,
 COALESCE(e.status,t.initial_status) AS status,COALESCE(e.deleted,false) AS deleted,COALESCE(e.version,0) AS version,
 (SELECT count(*)::integer FROM support_replies r WHERE r.account_id=t.account_id AND r.support_message_id=t.message_id) AS reply_count
 FROM support_tickets t LEFT JOIN LATERAL (
  SELECT status,deleted,version FROM support_ticket_events e WHERE e.account_id=t.account_id AND e.message_id=t.message_id ORDER BY version DESC LIMIT 1
 ) e ON true;
GRANT SELECT,INSERT ON support_tickets,support_ticket_events TO rental_accounts;
GRANT USAGE ON SEQUENCE support_tickets_ticket_number_seq TO rental_accounts;
GRANT SELECT ON SEQUENCE support_tickets_ticket_number_seq TO rental_backup;
GRANT SELECT ON support_ticket_state TO rental_accounts;
GRANT SELECT ON support_tickets,support_ticket_events,support_ticket_state TO rental_backup;

-- Add ticket fields to the support-only cross-account read, retaining its authority/session boundary.
DROP FUNCTION platform_support_inbox(uuid,uuid,integer,uuid);
CREATE FUNCTION platform_support_inbox(actor uuid,family uuid,claimed_auth_version integer,cursor_id uuid)
RETURNS TABLE(id uuid,account_id uuid,account_name text,sender_name text,sender_email text,message text,created_at timestamptz,
 ticket_number text,subject text,status text,version integer,reply_count integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF NOT EXISTS(
  SELECT 1 FROM public.users u JOIN public.session_families f ON f.user_id=u.id
  JOIN public.platform_operator_grants g ON g.user_id=u.id
  WHERE u.id=actor AND u.status='active' AND u.credential_state='ready' AND u.auth_version=claimed_auth_version
   AND f.id=family AND f.revoked_at IS NULL AND f.expires_at>clock_timestamp()
   AND g.permission_code='accounts.provision' AND g.state='active'
 ) THEN RAISE EXCEPTION 'Current platform administrator authority required' USING ERRCODE='42501';END IF;
 RETURN QUERY SELECT m.id,m.account_id,a.name::text,m.sender_name,m.sender_email,m.message,m.created_at,
  t.ticket_number::text,t.subject,t.status,t.version,t.reply_count
 FROM public.support_messages m JOIN public.landlord_accounts a ON a.id=m.account_id
 JOIN public.support_ticket_state t ON t.account_id=m.account_id AND t.message_id=m.id
 WHERE NOT t.deleted AND (cursor_id IS NULL OR (m.created_at,m.id)<(SELECT c.created_at,c.id FROM public.support_messages c WHERE c.id=cursor_id))
 ORDER BY m.created_at DESC,m.id DESC LIMIT 100;
END;$$;
REVOKE ALL ON FUNCTION platform_support_inbox(uuid,uuid,integer,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_support_inbox(uuid,uuid,integer,uuid) TO rental_accounts;
