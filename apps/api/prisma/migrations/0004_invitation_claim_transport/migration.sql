-- A changed delivery configuration must not silently send an earlier local-test invitation.
CREATE FUNCTION claim_invitation_deliveries(batch_size integer,requested_transport text)
RETURNS TABLE(id uuid,account_id uuid,encrypted_payload text)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 WITH picked AS(
 SELECT d.id FROM public.invitation_deliveries d JOIN public.account_invitations i ON i.id=d.invitation_id
 JOIN public.landlord_accounts a ON a.id=i.account_id
 WHERE d.state='queued' AND d.transport_code=requested_transport AND requested_transport IN('dev-spool','smtp')
 AND (d.leased_until IS NULL OR d.leased_until<now()) AND i.state='pending' AND i.expires_at>now() AND a.state IN('draft','active')
 ORDER BY d.created_at LIMIT greatest(1,least(batch_size,25)) FOR UPDATE OF d SKIP LOCKED
 ) UPDATE public.invitation_deliveries d SET leased_until=now()+interval '30 seconds',attempts=attempts+1 FROM picked p WHERE d.id=p.id
 RETURNING d.id,d.account_id,d.encrypted_payload;
$$;
REVOKE ALL ON FUNCTION claim_invitation_deliveries(integer,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION claim_invitation_deliveries(integer) FROM PUBLIC;
