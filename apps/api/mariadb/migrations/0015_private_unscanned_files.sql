-- Verpex offers private home-directory storage but no app-visible malware verdict.
-- Keep these files explicitly unscanned; never represent them as scanner-clean.
ALTER TABLE files
  ADD COLUMN unscanned_object_key VARCHAR(512) NULL AFTER clean_object_key,
  ADD UNIQUE KEY files_unscanned_key (unscanned_object_key),
  DROP CONSTRAINT files_scan_state_check,
  ADD CONSTRAINT files_scan_state_check CHECK (scan_state IN ('quarantine','clean','infected','rejected','unscanned'));

DROP TRIGGER IF EXISTS tenant_attachment_insert_guard;
CREATE TRIGGER tenant_attachment_insert_guard BEFORE INSERT ON tenant_identity_attachments FOR EACH ROW
BEGIN
  DECLARE locked_account CHAR(36);
  SELECT id INTO locked_account FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
  IF NOT EXISTS (
    SELECT 1 FROM files f JOIN document_links d ON d.account_id=f.account_id AND d.file_id=f.id AND d.parent_id=f.parent_id
    WHERE f.account_id=NEW.account_id AND f.id=NEW.file_id AND f.parent_id=NEW.tenant_id
      AND f.sensitivity='identity' AND f.scan_state IN ('clean','unscanned')
  ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='available private tenant file required'; END IF;
END;
