-- CR-012: Ndaru Rentals single-organization per-building roles and primary building assignments
ALTER TABLE memberships
  ADD COLUMN IF NOT EXISTS is_super_admin BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS default_property_id UUID NULL;

CREATE TABLE IF NOT EXISTS membership_building_assignments (
  id UUID PRIMARY KEY,
  account_id UUID NOT NULL,
  membership_id UUID NOT NULL,
  property_id UUID NOT NULL,
  building_role TEXT NOT NULL CHECK (building_role IN ('manager', 'staff', 'accountant')),
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, membership_id, property_id),
  FOREIGN KEY (account_id, membership_id) REFERENCES memberships(account_id, id) ON DELETE CASCADE,
  FOREIGN KEY (account_id, property_id) REFERENCES properties(account_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_mba_property ON membership_building_assignments(account_id, property_id);
