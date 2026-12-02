-- MariaDB counterpart of tenant/identity onboarding requirements in PostgreSQL
-- migrations 0007_tenants_identity and 0018_buildings_tenant_onboarding.
-- Manual verification history remains available, while activation is not gated by it.

ALTER TABLE membership_grants
  DROP CONSTRAINT grants_permission_check,
  ADD CONSTRAINT grants_permission_check CHECK (permission_code IN (
    'files.read','files.upload','files.identity','audit.read','foundation.read',
    'ownership.read','ownership.manage','properties.read','properties.manage','ownership.activate',
    'tenants.read','tenants.manage','tenants.identity','tenants.verify','tenants.invite'
  ));

CREATE TABLE tenants (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  resource_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  full_name VARCHAR(200) NOT NULL,
  phone VARCHAR(30) NULL,
  email VARCHAR(254) NULL,
  preferred_channel VARCHAR(16) NOT NULL,
  language VARCHAR(35) NOT NULL,
  state VARCHAR(20) NOT NULL DEFAULT 'prospect',
  current_identity_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  version INT NOT NULL DEFAULT 1,
  archived_at DATETIME(6) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id), UNIQUE KEY tenants_account_id (account_id,id),
  KEY tenant_list_scope (account_id,archived_at,state,id),
  CONSTRAINT tenants_resource_fk FOREIGN KEY (account_id,resource_id) REFERENCES protected_resources(account_id,id),
  CONSTRAINT tenants_name_check CHECK (CHAR_LENGTH(TRIM(full_name)) > 0),
  CONSTRAINT tenants_parent_check CHECK (resource_id=id),
  CONSTRAINT tenants_contact_check CHECK (phone IS NOT NULL OR email IS NOT NULL),
  CONSTRAINT tenants_phone_check CHECK (phone IS NULL OR phone REGEXP '^\\+[1-9][0-9]{6,14}$'),
  CONSTRAINT tenants_email_check CHECK (email IS NULL OR email REGEXP '^[^[:space:]@]+@[^[:space:]@]+\\.[^[:space:]@]+$'),
  CONSTRAINT tenants_channel_check CHECK ((preferred_channel='sms' AND phone IS NOT NULL) OR (preferred_channel='email' AND email IS NOT NULL)),
  CONSTRAINT tenants_state_check CHECK (state IN ('prospect','active','notice_given','past','blacklisted')),
  CONSTRAINT tenants_version_check CHECK (version > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE tenant_identity_documents (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  tenant_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  document_type VARCHAR(20) NOT NULL,
  issuing_country CHAR(2) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  identifier_ciphertext TEXT NOT NULL,
  blind_index CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  key_version INT NOT NULL,
  created_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id), UNIQUE KEY tenant_identity_account_id (account_id,id),
  UNIQUE KEY tenant_identity_scope_id (account_id,tenant_id,id),
  UNIQUE KEY tenant_identity_blind_index (account_id,document_type,issuing_country,blind_index),
  CONSTRAINT tenant_identity_tenant_fk FOREIGN KEY (account_id,tenant_id) REFERENCES tenants(account_id,id),
  CONSTRAINT tenant_identity_creator_fk FOREIGN KEY (created_by) REFERENCES users(id),
  CONSTRAINT tenant_identity_type_check CHECK (document_type IN ('national_id','passport')),
  CONSTRAINT tenant_identity_country_check CHECK (issuing_country REGEXP '^[A-Z]{2}$'),
  CONSTRAINT tenant_identity_ciphertext_check CHECK (CHAR_LENGTH(identifier_ciphertext) > 40),
  CONSTRAINT tenant_identity_blind_check CHECK (blind_index REGEXP '^[a-f0-9]{64}$'),
  CONSTRAINT tenant_identity_key_check CHECK (key_version = 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE tenants
  ADD CONSTRAINT current_tenant_identity_fk
    FOREIGN KEY (account_id,id,current_identity_id) REFERENCES tenant_identity_documents(account_id,tenant_id,id);

CREATE TABLE identity_verifications (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  tenant_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  identity_document_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  sequence BIGINT NOT NULL AUTO_INCREMENT,
  result VARCHAR(16) NOT NULL,
  verified_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  verified_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  notes_ciphertext TEXT NULL,
  key_version INT NOT NULL,
  PRIMARY KEY (id), UNIQUE KEY identity_verification_account_id (account_id,id),
  UNIQUE KEY identity_verification_sequence (sequence),
  KEY verification_current (account_id,tenant_id,identity_document_id,sequence),
  CONSTRAINT identity_verification_document_fk FOREIGN KEY (account_id,tenant_id,identity_document_id) REFERENCES tenant_identity_documents(account_id,tenant_id,id),
  CONSTRAINT identity_verification_user_fk FOREIGN KEY (verified_by) REFERENCES users(id),
  CONSTRAINT identity_verification_result_check CHECK (result IN ('pending','verified','rejected')),
  CONSTRAINT identity_verification_key_check CHECK (key_version = 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE identity_exceptions (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  tenant_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  reason_ciphertext TEXT NOT NULL,
  authorized_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  authorized_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  expires_at DATETIME(6) NULL,
  revoked_at DATETIME(6) NULL,
  revoked_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  revoke_reason_ciphertext TEXT NULL,
  version INT NOT NULL DEFAULT 1,
  key_version INT NOT NULL,
  PRIMARY KEY (id), UNIQUE KEY identity_exceptions_account_id (account_id,id),
  KEY exception_current (account_id,tenant_id,revoked_at,expires_at),
  CONSTRAINT identity_exception_tenant_fk FOREIGN KEY (account_id,tenant_id) REFERENCES tenants(account_id,id),
  CONSTRAINT identity_exception_authorizer_fk FOREIGN KEY (authorized_by) REFERENCES users(id),
  CONSTRAINT identity_exception_revoker_fk FOREIGN KEY (revoked_by) REFERENCES users(id),
  CONSTRAINT identity_exception_expiry_check CHECK (expires_at IS NULL OR expires_at > authorized_at),
  CONSTRAINT identity_exception_revocation_check CHECK ((revoked_at IS NULL AND revoked_by IS NULL AND revoke_reason_ciphertext IS NULL) OR (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revoke_reason_ciphertext IS NOT NULL)),
  CONSTRAINT identity_exception_version_check CHECK (version > 0),
  CONSTRAINT identity_exception_key_check CHECK (key_version = 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE tenant_identity_attachments (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  tenant_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  identity_document_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  file_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  attached_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  attached_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id), UNIQUE KEY tenant_identity_attachment (account_id,identity_document_id,file_id),
  KEY attachment_tenant (account_id,tenant_id,identity_document_id),
  CONSTRAINT tenant_identity_attachment_doc_fk FOREIGN KEY (account_id,tenant_id,identity_document_id) REFERENCES tenant_identity_documents(account_id,tenant_id,id),
  CONSTRAINT tenant_identity_attachment_file_fk FOREIGN KEY (account_id,file_id) REFERENCES files(account_id,id),
  CONSTRAINT tenant_identity_attachment_user_fk FOREIGN KEY (attached_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE tenant_links
  ADD COLUMN tenant_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER resource_id,
  DROP CONSTRAINT tenant_links_state_check,
  ADD CONSTRAINT tenant_links_state_check CHECK (state IN ('invited','active','revoked')),
  ADD UNIQUE KEY tenant_links_account_id_user (account_id,id,user_id),
  ADD CONSTRAINT tenant_links_tenant_fk FOREIGN KEY (account_id,tenant_id) REFERENCES tenants(account_id,id),
  ADD CONSTRAINT tenant_links_tenant_parent_check CHECK (tenant_id IS NULL OR resource_id=tenant_id);

ALTER TABLE unit_reservations
  ADD CONSTRAINT reservation_tenant_fk FOREIGN KEY (account_id,tenant_id) REFERENCES tenants(account_id,id);

CREATE TABLE tenant_portal_invitations (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  tenant_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  link_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  to_user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  email_ciphertext TEXT NOT NULL,
  expires_at DATETIME(6) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  state VARCHAR(16) NOT NULL DEFAULT 'pending',
  accepted_at DATETIME(6) NULL,
  revoked_at DATETIME(6) NULL,
  invited_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  version INT NOT NULL DEFAULT 1,
  PRIMARY KEY (id), UNIQUE KEY tenant_portal_invitation_token (token_hash),
  UNIQUE KEY tenant_portal_invitation_account_id (account_id,id),
  KEY tenant_portal_invitation_scope (account_id,tenant_id,state,created_at),
  CONSTRAINT tenant_portal_invitation_tenant_fk FOREIGN KEY (account_id,tenant_id) REFERENCES tenants(account_id,id),
  CONSTRAINT tenant_portal_invitation_link_fk FOREIGN KEY (account_id,link_id,to_user_id) REFERENCES tenant_links(account_id,id,user_id),
  CONSTRAINT tenant_portal_invitation_inviter_fk FOREIGN KEY (invited_by) REFERENCES users(id),
  CONSTRAINT tenant_portal_invitation_state_check CHECK (state IN ('pending','accepted','revoked')),
  CONSTRAINT tenant_portal_invitation_version_check CHECK (version > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE tenant_portal_deliveries (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  invitation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  encrypted_payload TEXT NOT NULL,
  transport_code VARCHAR(16) NOT NULL,
  state VARCHAR(16) NOT NULL DEFAULT 'queued',
  attempts INT NOT NULL DEFAULT 0,
  leased_until DATETIME(6) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  delivered_at DATETIME(6) NULL,
  last_error_code VARCHAR(64) NULL,
  PRIMARY KEY (id), UNIQUE KEY tenant_portal_delivery_invitation (invitation_id),
  KEY tenant_portal_delivery_claim (transport_code,state,leased_until,created_at),
  CONSTRAINT tenant_portal_delivery_invitation_fk FOREIGN KEY (account_id,invitation_id) REFERENCES tenant_portal_invitations(account_id,id),
  CONSTRAINT tenant_portal_delivery_transport_check CHECK (transport_code IN ('dev-spool','smtp')),
  CONSTRAINT tenant_portal_delivery_state_check CHECK (state IN ('queued','delivered','expired')),
  CONSTRAINT tenant_portal_delivery_attempts_check CHECK (attempts >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE tenant_identifier_revisions (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  tenant_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  sequence BIGINT NOT NULL AUTO_INCREMENT,
  nin_ciphertext TEXT NOT NULL,
  tin_ciphertext TEXT NOT NULL,
  created_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id), UNIQUE KEY tenant_identifier_account_id (account_id,id),
  UNIQUE KEY tenant_identifier_sequence_key (sequence),
  KEY tenant_identifier_latest (account_id,tenant_id,sequence),
  CONSTRAINT tenant_identifier_tenant_fk FOREIGN KEY (account_id,tenant_id) REFERENCES tenants(account_id,id),
  CONSTRAINT tenant_identifier_creator_fk FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TRIGGER tenant_profile_insert_guard BEFORE INSERT ON tenants FOR EACH ROW
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM protected_resources WHERE account_id=NEW.account_id AND id=NEW.resource_id
      AND parent_kind='tenant' AND access_class='staff' AND owner_user_id IS NULL
  ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='typed private tenant parent required'; END IF;
END;

CREATE TRIGGER tenant_profile_update_guard BEFORE UPDATE ON tenants FOR EACH ROW
BEGIN
  DECLARE locked_account CHAR(36);
  SELECT id INTO locked_account FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
  IF NEW.id<>OLD.id OR NEW.account_id<>OLD.account_id OR NEW.resource_id<>OLD.resource_id OR OLD.archived_at IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='immutable tenant scope/archive';
  END IF;
END;

CREATE TRIGGER tenant_identity_document_no_update BEFORE UPDATE ON tenant_identity_documents FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='append-only tenant identity history';
CREATE TRIGGER tenant_identity_document_no_delete BEFORE DELETE ON tenant_identity_documents FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='append-only tenant identity history';
CREATE TRIGGER identity_verification_no_update BEFORE UPDATE ON identity_verifications FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='append-only verification history';
CREATE TRIGGER identity_verification_no_delete BEFORE DELETE ON identity_verifications FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='append-only verification history';
CREATE TRIGGER tenant_identifier_no_update BEFORE UPDATE ON tenant_identifier_revisions FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='append-only tenant identifier history';
CREATE TRIGGER tenant_identifier_no_delete BEFORE DELETE ON tenant_identifier_revisions FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='append-only tenant identifier history';
CREATE TRIGGER tenant_identity_attachment_no_update BEFORE UPDATE ON tenant_identity_attachments FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='append-only tenant identity attachments';
CREATE TRIGGER tenant_identity_attachment_no_delete BEFORE DELETE ON tenant_identity_attachments FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='append-only tenant identity attachments';

CREATE TRIGGER identity_exception_insert_guard BEFORE INSERT ON identity_exceptions FOR EACH ROW
BEGIN
  DECLARE principal CHAR(36);
  SELECT principal_user_id INTO principal FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
  IF principal IS NULL OR NEW.authorized_by<>principal OR (NEW.revoked_by IS NOT NULL AND NEW.revoked_by<>principal) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='landlord exception authority required';
  END IF;
  IF NEW.expires_at IS NOT NULL AND NEW.expires_at<=UTC_TIMESTAMP(6) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='exception already expired';
  END IF;
END;

CREATE TRIGGER identity_exception_update_guard BEFORE UPDATE ON identity_exceptions FOR EACH ROW
BEGIN
  DECLARE principal CHAR(36);
  SELECT principal_user_id INTO principal FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
  IF principal IS NULL OR NEW.authorized_by<>principal OR (NEW.revoked_by IS NOT NULL AND NEW.revoked_by<>principal) OR
    NEW.id<>OLD.id OR NEW.account_id<>OLD.account_id OR NEW.tenant_id<>OLD.tenant_id OR
    NEW.reason_ciphertext<>OLD.reason_ciphertext OR NEW.authorized_by<>OLD.authorized_by OR
    NEW.authorized_at<>OLD.authorized_at OR NOT (NEW.expires_at <=> OLD.expires_at) OR NEW.key_version<>OLD.key_version OR
    OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='exception can only be revoked once by landlord';
  END IF;
END;

CREATE TRIGGER tenant_attachment_insert_guard BEFORE INSERT ON tenant_identity_attachments FOR EACH ROW
BEGIN
  DECLARE locked_account CHAR(36);
  SELECT id INTO locked_account FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
  IF NOT EXISTS (
    SELECT 1 FROM files f JOIN document_links d ON d.account_id=f.account_id AND d.file_id=f.id AND d.parent_id=f.parent_id
    WHERE f.account_id=NEW.account_id AND f.id=NEW.file_id AND f.parent_id=NEW.tenant_id
      AND f.sensitivity='identity' AND f.scan_state='clean'
  ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='verified clean private tenant file required'; END IF;
END;

CREATE TRIGGER tenant_verification_insert_guard BEFORE INSERT ON identity_verifications FOR EACH ROW
BEGIN
  DECLARE locked_account CHAR(36);
  SELECT id INTO locked_account FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
  IF NOT EXISTS (
    SELECT 1 FROM tenants WHERE account_id=NEW.account_id AND id=NEW.tenant_id
      AND current_identity_id=NEW.identity_document_id AND archived_at IS NULL
  ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='verification must name current tenant identity'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM memberships m JOIN landlord_accounts a ON a.id=m.account_id
    WHERE m.account_id=NEW.account_id AND m.user_id=NEW.verified_by AND m.state='active'
      AND m.role_code IN ('landlord','assistant','accountant')
      AND ((m.role_code='landlord' AND a.principal_user_id=m.user_id) OR EXISTS (
        SELECT 1 FROM membership_grants g WHERE g.account_id=m.account_id AND g.membership_id=m.id
          AND g.permission_code='tenants.verify' AND (g.resource_id IS NULL OR g.resource_id=NEW.tenant_id)
      ))
  ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='current verifier authority required'; END IF;
END;

CREATE TRIGGER tenant_link_insert_guard BEFORE INSERT ON tenant_links FOR EACH ROW
BEGIN
  DECLARE locked_tenant CHAR(36);
  IF NEW.tenant_id IS NOT NULL THEN
    SELECT id INTO locked_tenant FROM tenants WHERE account_id=NEW.account_id AND id=NEW.tenant_id FOR UPDATE;
    IF NEW.state<>'revoked' AND NOT EXISTS(SELECT 1 FROM tenants WHERE account_id=NEW.account_id AND id=NEW.tenant_id AND archived_at IS NULL) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='tenant unavailable';
    END IF;
    IF NEW.state IN ('invited','active') AND EXISTS(
      SELECT 1 FROM tenant_links WHERE account_id=NEW.account_id AND tenant_id=NEW.tenant_id AND state IN ('invited','active')
    ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='tenant already has a live portal link'; END IF;
  END IF;
END;

CREATE TRIGGER tenant_link_update_guard BEFORE UPDATE ON tenant_links FOR EACH ROW
BEGIN
  DECLARE locked_tenant CHAR(36);
  IF NEW.tenant_id IS NOT NULL THEN
    IF NEW.id<>OLD.id OR NEW.account_id<>OLD.account_id OR NEW.user_id<>OLD.user_id OR
      NEW.resource_id<>OLD.resource_id OR NEW.tenant_id<>OLD.tenant_id THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='portal identity binding is immutable';
    END IF;
    IF NEW.state IN ('invited','active') THEN
      SELECT id INTO locked_tenant FROM tenants WHERE account_id=NEW.account_id AND id=NEW.tenant_id FOR UPDATE;
      IF NOT EXISTS(SELECT 1 FROM tenants WHERE account_id=NEW.account_id AND id=NEW.tenant_id AND archived_at IS NULL) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='tenant unavailable';
      END IF;
      IF EXISTS(
        SELECT 1 FROM tenant_links WHERE account_id=NEW.account_id AND tenant_id=NEW.tenant_id
          AND state IN ('invited','active') AND id<>OLD.id
      ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='tenant already has a live portal link'; END IF;
    END IF;
  END IF;
END;

CREATE TRIGGER tenant_invitation_insert_guard BEFORE INSERT ON tenant_portal_invitations FOR EACH ROW
BEGIN
  DECLARE locked_tenant CHAR(36);
  IF NEW.state='pending' THEN
    SELECT id INTO locked_tenant FROM tenants WHERE account_id=NEW.account_id AND id=NEW.tenant_id FOR UPDATE;
    IF EXISTS(SELECT 1 FROM tenant_portal_invitations WHERE account_id=NEW.account_id AND tenant_id=NEW.tenant_id AND state='pending') THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='tenant already has a pending portal invitation';
    END IF;
  END IF;
END;

CREATE TRIGGER tenant_invitation_update_guard BEFORE UPDATE ON tenant_portal_invitations FOR EACH ROW
BEGIN
  DECLARE locked_tenant CHAR(36);
  IF NEW.state='pending' THEN
    SELECT id INTO locked_tenant FROM tenants WHERE account_id=NEW.account_id AND id=NEW.tenant_id FOR UPDATE;
    IF EXISTS(SELECT 1 FROM tenant_portal_invitations WHERE account_id=NEW.account_id AND tenant_id=NEW.tenant_id AND state='pending' AND id<>OLD.id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='tenant already has a pending portal invitation';
    END IF;
  END IF;
END;

CREATE TRIGGER tenant_reservation_guard_insert BEFORE INSERT ON unit_reservations FOR EACH ROW
BEGIN
  IF NEW.tenant_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM tenants WHERE account_id=NEW.account_id AND id=NEW.tenant_id AND archived_at IS NULL
  ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='reservation tenant unavailable'; END IF;
END;

CREATE TRIGGER tenant_reservation_guard_update BEFORE UPDATE ON unit_reservations FOR EACH ROW
BEGIN
  IF NOT (NEW.tenant_id <=> OLD.tenant_id) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='reservation tenant binding is immutable'; END IF;
END;

CREATE TRIGGER tenant_after_update AFTER UPDATE ON tenants FOR EACH ROW
BEGIN
  IF NEW.email<>OLD.email OR (NEW.email IS NULL AND OLD.email IS NOT NULL) OR (NEW.email IS NOT NULL AND OLD.email IS NULL) THEN
    UPDATE tenant_portal_invitations SET state='revoked',revoked_at=UTC_TIMESTAMP(6),version=version+1
      WHERE account_id=NEW.account_id AND tenant_id=NEW.id AND state='pending';
    UPDATE tenant_links SET state='revoked',grant_version=grant_version+1
      WHERE account_id=NEW.account_id AND tenant_id=NEW.id AND state='invited';
  END IF;
  IF NEW.archived_at IS NOT NULL AND OLD.archived_at IS NULL THEN
    UPDATE tenant_links SET state='revoked',grant_version=grant_version+1
      WHERE account_id=NEW.account_id AND tenant_id=NEW.id AND state<>'revoked';
    UPDATE tenant_portal_invitations SET state='revoked',revoked_at=UTC_TIMESTAMP(6),version=version+1
      WHERE account_id=NEW.account_id AND tenant_id=NEW.id AND state='pending';
    UPDATE protected_resources SET state='archived',version=version+1 WHERE account_id=NEW.account_id AND id=NEW.id;
  END IF;
END;
