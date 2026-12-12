-- CR-012: Ndaru Rentals single-organization per-building roles and primary building assignments
ALTER TABLE memberships
  ADD COLUMN IF NOT EXISTS is_super_admin BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS default_property_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL;

CREATE TABLE IF NOT EXISTS membership_building_assignments (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  membership_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  property_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  building_role VARCHAR(24) NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_mba_member_property (account_id, membership_id, property_id),
  KEY idx_mba_property (account_id, property_id),
  CONSTRAINT mba_role_check CHECK (building_role IN ('manager', 'staff', 'accountant')),
  CONSTRAINT mba_membership_fk FOREIGN KEY (account_id, membership_id) REFERENCES memberships(account_id, id) ON DELETE CASCADE,
  CONSTRAINT mba_property_fk FOREIGN KEY (account_id, property_id) REFERENCES properties(account_id, id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
