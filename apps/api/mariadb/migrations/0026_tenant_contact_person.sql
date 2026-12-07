-- Part 6: Additive nullable Contact person columns on tenants (backward-compatible)
ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS contact_person_name VARCHAR(200) NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS contact_person_phone VARCHAR(40) NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS contact_person_email VARCHAR(254) NULL DEFAULT NULL;
