-- MariaDB counterpart of PostgreSQL migrations 0003_invitation_transport and
-- 0004_invitation_claim_transport. Claiming is performed by bounded cron SQL,
-- not by a persistent database worker or PostgreSQL set-returning function.
ALTER TABLE invitation_deliveries
  ADD COLUMN transport_code VARCHAR(16) NOT NULL DEFAULT 'dev-spool' AFTER encrypted_payload,
  ADD KEY invitation_delivery_transport_claim (transport_code,state,leased_until,created_at),
  ADD CONSTRAINT invitation_deliveries_transport_check CHECK (transport_code IN ('dev-spool','smtp'));
