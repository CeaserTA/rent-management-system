-- MariaDB 10.6 port of PostgreSQL migration 0002_accounts.
ALTER TABLE memberships
  DROP CONSTRAINT memberships_role_check,
  ADD CONSTRAINT memberships_role_check CHECK (role_code IN ('landlord','accountant','assistant','coowner'));
ALTER TABLE membership_grants
  DROP CONSTRAINT grants_permission_check,
  ADD CONSTRAINT grants_permission_check CHECK (permission_code IN ('files.read','files.upload','files.identity','audit.read','foundation.read','ownership.read','ownership.manage'));

CREATE TABLE ownership_parties (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  party_type VARCHAR(20) NOT NULL,
  legal_name VARCHAR(200) NOT NULL,
  email VARCHAR(254) NULL,
  phone VARCHAR(40) NULL,
  address VARCHAR(500) NULL,
  state VARCHAR(16) NOT NULL DEFAULT 'active',
  version INT NOT NULL DEFAULT 1,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id), UNIQUE KEY ownership_parties_account_id (account_id,id), KEY ownership_party_account (account_id,state,legal_name,id),
  CONSTRAINT ownership_parties_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id),
  CONSTRAINT ownership_party_type_check CHECK (party_type IN ('person','organization')),
  CONSTRAINT ownership_party_legal_name_check CHECK (CHAR_LENGTH(TRIM(legal_name)) > 0),
  CONSTRAINT ownership_party_state_check CHECK (state IN ('active','archived')),
  CONSTRAINT ownership_party_version_check CHECK (version > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE landlord_accounts
  ADD COLUMN landlord_party_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD CONSTRAINT landlord_account_party_fk FOREIGN KEY (id,landlord_party_id) REFERENCES ownership_parties(account_id,id);

ALTER TABLE memberships
  ADD COLUMN ownership_party_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD UNIQUE KEY memberships_account_id_user (account_id,id,user_id),
  ADD CONSTRAINT memberships_party_fk FOREIGN KEY (account_id,ownership_party_id) REFERENCES ownership_parties(account_id,id),
  ADD CONSTRAINT memberships_coowner_party_check CHECK ((role_code = 'coowner') = (ownership_party_id IS NOT NULL));

CREATE TABLE account_invitations (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  membership_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  to_user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  role_code VARCHAR(24) NOT NULL,
  email_ciphertext TEXT NOT NULL,
  recipient_lookup CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  token_hash VARCHAR(128) NOT NULL,
  grants JSON NOT NULL,
  state VARCHAR(16) NOT NULL DEFAULT 'pending',
  expires_at DATETIME(6) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  accepted_at DATETIME(6) NULL,
  revoked_at DATETIME(6) NULL,
  invited_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  version INT NOT NULL DEFAULT 1,
  PRIMARY KEY (id), UNIQUE KEY account_invitations_token_hash (token_hash), UNIQUE KEY account_invitations_account_id (account_id,id),
  KEY pending_invitation_lookup (account_id,state,to_user_id),
  KEY invitation_recipient (recipient_lookup,state,expires_at),
  CONSTRAINT account_invitations_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id),
  CONSTRAINT account_invitations_membership_fk FOREIGN KEY (account_id,membership_id,to_user_id) REFERENCES memberships(account_id,id,user_id),
  CONSTRAINT account_invitations_inviter_fk FOREIGN KEY (invited_by) REFERENCES users(id),
  CONSTRAINT account_invitations_role_check CHECK (role_code IN ('landlord','accountant','assistant','coowner')),
  CONSTRAINT account_invitations_grants_check CHECK (JSON_TYPE(grants) = 'ARRAY' AND JSON_LENGTH(grants) <= 64),
  CONSTRAINT account_invitations_state_check CHECK (state IN ('pending','accepted','revoked')),
  CONSTRAINT account_invitations_version_check CHECK (version > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A unique generated pending-recipient key is not available on the target MariaDB release.
-- Lock the target membership row before checking pending invitations to serialize same-recipient writes.
CREATE TRIGGER pending_invitation_scope_insert BEFORE INSERT ON account_invitations FOR EACH ROW
BEGIN
  DECLARE locked_membership CHAR(36);
  IF NEW.state='pending' THEN
    SELECT id INTO locked_membership FROM memberships
      WHERE account_id=NEW.account_id AND id=NEW.membership_id AND user_id=NEW.to_user_id FOR UPDATE;
    IF EXISTS (
      SELECT 1 FROM account_invitations
      WHERE account_id=NEW.account_id AND to_user_id=NEW.to_user_id AND state='pending'
    ) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='recipient already has a pending invitation';
    END IF;
  END IF;
END;

CREATE TRIGGER pending_invitation_scope_update BEFORE UPDATE ON account_invitations FOR EACH ROW
BEGIN
  DECLARE locked_membership CHAR(36);
  IF NEW.state='pending' THEN
    SELECT id INTO locked_membership FROM memberships
      WHERE account_id=NEW.account_id AND id=NEW.membership_id AND user_id=NEW.to_user_id FOR UPDATE;
    IF EXISTS (
      SELECT 1 FROM account_invitations
      WHERE account_id=NEW.account_id AND to_user_id=NEW.to_user_id AND state='pending' AND id<>OLD.id
    ) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='recipient already has a pending invitation';
    END IF;
  END IF;
END;

CREATE TABLE invitation_deliveries (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  invitation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  encrypted_payload TEXT NOT NULL,
  state VARCHAR(16) NOT NULL DEFAULT 'queued',
  attempts INT NOT NULL DEFAULT 0,
  leased_until DATETIME(6) NULL,
  last_error_code VARCHAR(64) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  delivered_at DATETIME(6) NULL,
  PRIMARY KEY (id), UNIQUE KEY invitation_deliveries_invitation (invitation_id), KEY invitation_delivery_claim (state,leased_until,created_at),
  CONSTRAINT invitation_deliveries_invitation_fk FOREIGN KEY (account_id,invitation_id) REFERENCES account_invitations(account_id,id),
  CONSTRAINT invitation_deliveries_state_check CHECK (state IN ('queued','delivered','expired')),
  CONSTRAINT invitation_deliveries_attempts_check CHECK (attempts >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE provisioning_requests (
  actor_user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  client_key VARCHAR(128) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  protected_result JSON NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (actor_user_id,client_key),
  CONSTRAINT provisioning_requests_actor_fk FOREIGN KEY (actor_user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TRIGGER account_principal_binding_insert BEFORE INSERT ON memberships FOR EACH ROW
BEGIN
  IF NEW.role_code = 'landlord' AND NOT EXISTS (
    SELECT 1 FROM landlord_accounts a WHERE a.id=NEW.account_id AND a.principal_user_id=NEW.user_id
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'landlord membership must bind the account principal';
  END IF;
END;

CREATE TRIGGER account_principal_binding_update BEFORE UPDATE ON memberships FOR EACH ROW
BEGIN
  IF NEW.role_code = 'landlord' AND NOT EXISTS (
    SELECT 1 FROM landlord_accounts a WHERE a.id=NEW.account_id AND a.principal_user_id=NEW.user_id
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'landlord membership must bind the account principal';
  END IF;
  IF OLD.role_code = 'landlord' AND OLD.state = 'active' AND EXISTS (
    SELECT 1 FROM landlord_accounts a WHERE a.id=OLD.account_id AND a.principal_user_id=OLD.user_id AND a.state='active'
  ) AND NOT (NEW.role_code='landlord' AND NEW.state='active' AND NEW.user_id=OLD.user_id AND NEW.account_id=OLD.account_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'active account principal membership cannot be revoked';
  END IF;
END;

CREATE TRIGGER account_principal_binding_delete BEFORE DELETE ON memberships FOR EACH ROW
BEGIN
  IF OLD.role_code = 'landlord' AND OLD.state = 'active' AND EXISTS (
    SELECT 1 FROM landlord_accounts a WHERE a.id=OLD.account_id AND a.principal_user_id=OLD.user_id AND a.state='active'
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'active account principal membership cannot be deleted';
  END IF;
END;

CREATE TRIGGER active_account_requires_principal_insert BEFORE INSERT ON landlord_accounts FOR EACH ROW
BEGIN
  IF NEW.state = 'active' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'create account as draft before adding principal membership';
  END IF;
END;

CREATE TRIGGER active_account_requires_principal_update BEFORE UPDATE ON landlord_accounts FOR EACH ROW
BEGIN
  IF NEW.state = 'active' AND NOT EXISTS (
    SELECT 1 FROM memberships m WHERE m.account_id=NEW.id AND m.user_id=NEW.principal_user_id AND m.role_code='landlord' AND m.state='active'
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'active account requires its principal landlord membership';
  END IF;
END;

CREATE TRIGGER provisioning_requests_no_update BEFORE UPDATE ON provisioning_requests FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'append-only history';
CREATE TRIGGER provisioning_requests_no_delete BEFORE DELETE ON provisioning_requests FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'append-only history';
