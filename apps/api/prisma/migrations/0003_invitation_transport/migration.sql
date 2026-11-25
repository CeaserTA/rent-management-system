-- Phase 2: distinguish local inbox delivery from a configured live transport.
ALTER TABLE invitation_deliveries ADD COLUMN transport_code text NOT NULL DEFAULT 'dev-spool' CHECK(transport_code IN('dev-spool','smtp'));
