-- Part 6: Additive nullable Contact person columns on tenants (backward-compatible)
ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS contact_person_name TEXT NULL,
  ADD COLUMN IF NOT EXISTS contact_person_phone TEXT NULL,
  ADD COLUMN IF NOT EXISTS contact_person_email TEXT NULL;
