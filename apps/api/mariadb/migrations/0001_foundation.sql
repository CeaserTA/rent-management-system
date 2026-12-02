-- MariaDB 10.6 port of PostgreSQL migration 0001_foundation.
-- RLS is not available here; API service queries must include account scope and are not runtime-enabled until audited.
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE users (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  normalized_login VARCHAR(254) NOT NULL,
  password_hash TEXT NOT NULL,
  display_name VARCHAR(200) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  auth_version INT NOT NULL DEFAULT 1,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id), UNIQUE KEY users_normalized_login (normalized_login),
  CONSTRAINT users_status_check CHECK (status IN ('active','disabled')),
  CONSTRAINT users_auth_version_check CHECK (auth_version > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE platform_operator_grants (
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  permission_code VARCHAR(64) NOT NULL,
  state VARCHAR(16) NOT NULL,
  granted_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (user_id, permission_code),
  CONSTRAINT pog_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT pog_permission_check CHECK (permission_code = 'accounts.provision'),
  CONSTRAINT pog_state_check CHECK (state IN ('active','revoked'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE currencies (
  code CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  minor_units SMALLINT NOT NULL,
  PRIMARY KEY (code), CONSTRAINT currencies_minor_units_check CHECK (minor_units BETWEEN 0 AND 4)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO currencies (code, minor_units) VALUES ('UGX',0),('USD',2);

CREATE TABLE landlord_accounts (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  principal_user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  name VARCHAR(200) NOT NULL,
  state VARCHAR(16) NOT NULL DEFAULT 'draft',
  default_currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  timezone VARCHAR(64) NOT NULL,
  locale VARCHAR(20) NOT NULL DEFAULT 'en-UG',
  version INT NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  CONSTRAINT landlord_accounts_principal_fk FOREIGN KEY (principal_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT landlord_accounts_currency_fk FOREIGN KEY (default_currency) REFERENCES currencies(code),
  CONSTRAINT landlord_accounts_state_check CHECK (state IN ('draft','active','suspended')),
  CONSTRAINT landlord_accounts_version_check CHECK (version > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE memberships (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  role_code VARCHAR(24) NOT NULL,
  state VARCHAR(16) NOT NULL,
  grant_version INT NOT NULL DEFAULT 1,
  revoked_at DATETIME(6) NULL,
  PRIMARY KEY (id), UNIQUE KEY memberships_account_user (account_id,user_id), UNIQUE KEY memberships_account_id (account_id,id), KEY membership_identity (user_id,state,account_id),
  CONSTRAINT memberships_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id) ON DELETE RESTRICT,
  CONSTRAINT memberships_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT memberships_role_check CHECK (role_code IN ('landlord','accountant','assistant')),
  CONSTRAINT memberships_state_check CHECK (state IN ('active','invited','revoked')),
  CONSTRAINT memberships_grant_version_check CHECK (grant_version > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE protected_resources (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  parent_kind VARCHAR(32) NOT NULL,
  display_name VARCHAR(200) NOT NULL,
  owner_user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  access_class VARCHAR(16) NOT NULL,
  state VARCHAR(16) NOT NULL DEFAULT 'active',
  version INT NOT NULL DEFAULT 1,
  PRIMARY KEY (account_id,id),
  CONSTRAINT resources_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id),
  CONSTRAINT resources_owner_fk FOREIGN KEY (owner_user_id) REFERENCES users(id),
  CONSTRAINT resources_parent_kind_check CHECK (parent_kind IN ('foundation_fixture','lease','tenant','expense','property')),
  CONSTRAINT resources_access_check CHECK (access_class IN ('staff','tenant_read')),
  CONSTRAINT resources_state_check CHECK (state IN ('active','archived')),
  CONSTRAINT resources_version_check CHECK (version > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE membership_grants (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  membership_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  permission_code VARCHAR(40) NOT NULL,
  resource_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  PRIMARY KEY (id),
  KEY membership_grants_scope (account_id,membership_id,permission_code,resource_id),
  CONSTRAINT grants_membership_fk FOREIGN KEY (account_id,membership_id) REFERENCES memberships(account_id,id) ON DELETE RESTRICT,
  CONSTRAINT grants_resource_fk FOREIGN KEY (account_id,resource_id) REFERENCES protected_resources(account_id,id) ON DELETE RESTRICT,
  CONSTRAINT grants_permission_check CHECK (permission_code IN ('files.read','files.upload','files.identity','audit.read','foundation.read'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- MariaDB permits multiple NULL values in a unique index. Serialize grant writes on the
-- membership row and use NULL-safe equality to preserve PostgreSQL NULLS NOT DISTINCT.
CREATE TRIGGER membership_grant_scope_insert BEFORE INSERT ON membership_grants FOR EACH ROW
BEGIN
  DECLARE locked_membership CHAR(36);
  SELECT id INTO locked_membership FROM memberships
    WHERE account_id=NEW.account_id AND id=NEW.membership_id FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM membership_grants
    WHERE account_id=NEW.account_id AND membership_id=NEW.membership_id
      AND permission_code=NEW.permission_code AND resource_id <=> NEW.resource_id
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='duplicate membership grant scope';
  END IF;
END;

CREATE TRIGGER membership_grant_scope_update BEFORE UPDATE ON membership_grants FOR EACH ROW
BEGIN
  DECLARE locked_membership CHAR(36);
  SELECT id INTO locked_membership FROM memberships
    WHERE account_id=NEW.account_id AND id=NEW.membership_id FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM membership_grants
    WHERE account_id=NEW.account_id AND membership_id=NEW.membership_id
      AND permission_code=NEW.permission_code AND resource_id <=> NEW.resource_id AND id<>OLD.id
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='duplicate membership grant scope';
  END IF;
END;

CREATE TABLE tenant_links (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  resource_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  state VARCHAR(16) NOT NULL,
  grant_version INT NOT NULL DEFAULT 1,
  PRIMARY KEY (id), UNIQUE KEY tenant_links_account_user_resource (account_id,user_id,resource_id), UNIQUE KEY tenant_links_account_id (account_id,id), KEY tenant_identity (user_id,state,account_id),
  CONSTRAINT tenant_links_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id),
  CONSTRAINT tenant_links_user_fk FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT tenant_links_resource_fk FOREIGN KEY (account_id,resource_id) REFERENCES protected_resources(account_id,id),
  CONSTRAINT tenant_links_state_check CHECK (state IN ('active','revoked')),
  CONSTRAINT tenant_links_grant_version_check CHECK (grant_version > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE session_families (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  expires_at DATETIME(6) NOT NULL,
  revoked_at DATETIME(6) NULL,
  revoke_reason VARCHAR(64) NULL,
  PRIMARY KEY (id),
  CONSTRAINT session_families_user_fk FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE refresh_sessions (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  family_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  token_hash VARCHAR(128) NOT NULL,
  expires_at DATETIME(6) NOT NULL,
  used_at DATETIME(6) NULL,
  replaced_by_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id), UNIQUE KEY refresh_sessions_token_hash (token_hash), KEY refresh_family (family_id),
  CONSTRAINT refresh_family_fk FOREIGN KEY (family_id) REFERENCES session_families(id),
  CONSTRAINT refresh_replaced_fk FOREIGN KEY (replaced_by_id) REFERENCES refresh_sessions(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE recovery_tokens (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  token_hash VARCHAR(128) NOT NULL,
  expires_at DATETIME(6) NOT NULL,
  consumed_at DATETIME(6) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id), UNIQUE KEY recovery_token_hash (token_hash), KEY recovery_user (user_id,expires_at),
  CONSTRAINT recovery_user_fk FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE recovery_deliveries (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  token_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  encrypted_token TEXT NOT NULL,
  state VARCHAR(16) NOT NULL DEFAULT 'queued',
  leased_until DATETIME(6) NULL,
  attempts INT NOT NULL DEFAULT 0,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  delivered_at DATETIME(6) NULL,
  last_error_code VARCHAR(64) NULL,
  PRIMARY KEY (id), KEY recovery_delivery_claim (state,leased_until,created_at),
  CONSTRAINT recovery_delivery_token_fk FOREIGN KEY (token_id) REFERENCES recovery_tokens(id),
  CONSTRAINT recovery_delivery_user_fk FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT recovery_delivery_state_check CHECK (state IN ('queued','delivered','expired')),
  CONSTRAINT recovery_delivery_attempts_check CHECK (attempts >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE auth_rate_limits (
  key_hash VARCHAR(128) NOT NULL,
  window_start DATETIME(6) NOT NULL,
  hits INT NOT NULL,
  PRIMARY KEY (key_hash), CONSTRAINT auth_rate_hits_check CHECK (hits >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE identity_audit_events (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  actor_user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  action_code VARCHAR(80) NOT NULL,
  session_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  occurred_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  PRIMARY KEY (id), KEY identity_audit_actor_time (actor_user_id,occurred_at,id),
  CONSTRAINT identity_audit_actor_fk FOREIGN KEY (actor_user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE account_policy_versions (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  policy_key VARCHAR(40) NOT NULL,
  value_json JSON NOT NULL,
  effective_from DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  version INT NOT NULL DEFAULT 1,
  PRIMARY KEY (id), UNIQUE KEY policy_account_key_version (account_id,policy_key,version),
  CONSTRAINT policy_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id),
  CONSTRAINT policy_version_check CHECK (version > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE audit_events (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  actor_user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  process_identity VARCHAR(80) NULL,
  action_code VARCHAR(100) NOT NULL,
  target_type VARCHAR(64) NOT NULL,
  target_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  occurred_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  reason TEXT NULL,
  safe_change JSON NOT NULL DEFAULT ('{}'),
  PRIMARY KEY (id), UNIQUE KEY audit_account_id (account_id,id), KEY audit_account_time (account_id,occurred_at,id),
  CONSTRAINT audit_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id),
  CONSTRAINT audit_actor_fk FOREIGN KEY (actor_user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE files (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  parent_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  opaque_object_key VARCHAR(512) NOT NULL,
  clean_object_key VARCHAR(512) NULL,
  object_version VARCHAR(255) NULL,
  original_name VARCHAR(255) NOT NULL,
  content_type VARCHAR(80) NOT NULL,
  byte_size BIGINT NOT NULL,
  sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  sensitivity VARCHAR(16) NOT NULL,
  scan_state VARCHAR(16) NOT NULL DEFAULT 'quarantine',
  uploader CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  version INT NOT NULL DEFAULT 1,
  PRIMARY KEY (id), UNIQUE KEY files_opaque_key (opaque_object_key), UNIQUE KEY files_clean_key (clean_object_key), UNIQUE KEY files_account_id (account_id,id), KEY files_parent (account_id,parent_id,id),
  CONSTRAINT files_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id),
  CONSTRAINT files_parent_fk FOREIGN KEY (account_id,parent_id) REFERENCES protected_resources(account_id,id),
  CONSTRAINT files_uploader_fk FOREIGN KEY (uploader) REFERENCES users(id),
  CONSTRAINT files_content_type_check CHECK (content_type IN ('application/pdf','image/jpeg','image/png')),
  CONSTRAINT files_size_check CHECK (byte_size > 0),
  CONSTRAINT files_sha_check CHECK (sha256 = LOWER(sha256) AND sha256 REGEXP '^[a-f0-9]{64}$'),
  CONSTRAINT files_sensitivity_check CHECK (sensitivity IN ('standard','identity')),
  CONSTRAINT files_scan_state_check CHECK (scan_state IN ('quarantine','clean','infected','rejected')),
  CONSTRAINT files_version_check CHECK (version > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE file_tickets (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  file_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  token_hash VARCHAR(128) NOT NULL,
  mode VARCHAR(16) NOT NULL,
  claims JSON NOT NULL,
  expires_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id), UNIQUE KEY file_tickets_token (token_hash),
  CONSTRAINT file_tickets_file_fk FOREIGN KEY (account_id,file_id) REFERENCES files(account_id,id),
  CONSTRAINT file_tickets_mode_check CHECK (mode IN ('upload','download'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE document_links (
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  file_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  parent_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  PRIMARY KEY (account_id,file_id,parent_id),
  CONSTRAINT document_links_file_fk FOREIGN KEY (account_id,file_id) REFERENCES files(account_id,id),
  CONSTRAINT document_links_parent_fk FOREIGN KEY (account_id,parent_id) REFERENCES protected_resources(account_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE idempotency_requests (
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  principal_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  route_key VARCHAR(160) NOT NULL,
  client_key VARCHAR(128) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  status SMALLINT NOT NULL,
  protected_result JSON NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (account_id,principal_id,route_key,client_key),
  CONSTRAINT idempotency_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id),
  CONSTRAINT idempotency_principal_fk FOREIGN KEY (principal_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE outbox_events (
  event_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  aggregate_type VARCHAR(64) NOT NULL,
  aggregate_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  event_type VARCHAR(100) NOT NULL,
  payload JSON NOT NULL,
  occurred_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  published_at DATETIME(6) NULL,
  attempt_count INT NOT NULL DEFAULT 0,
  next_attempt_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  lease_owner CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  leased_until DATETIME(6) NULL,
  PRIMARY KEY (event_id), UNIQUE KEY outbox_account_event (account_id,event_id), KEY pending_outbox (published_at,next_attempt_at,event_id), KEY outbox_account (account_id,event_id),
  CONSTRAINT outbox_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id),
  CONSTRAINT outbox_attempt_count_check CHECK (attempt_count >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE processed_events (
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  event_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  consumer_code VARCHAR(80) NOT NULL,
  processed_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (account_id,event_id,consumer_code),
  CONSTRAINT processed_outbox_fk FOREIGN KEY (account_id,event_id) REFERENCES outbox_events(account_id,event_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE job_runs (
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  event_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  consumer_code VARCHAR(80) NOT NULL,
  state VARCHAR(16) NOT NULL,
  completed_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (account_id,event_id,consumer_code),
  CONSTRAINT job_runs_outbox_fk FOREIGN KEY (account_id,event_id) REFERENCES outbox_events(account_id,event_id),
  CONSTRAINT job_runs_state_check CHECK (state = 'completed')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TRIGGER audit_events_no_update BEFORE UPDATE ON audit_events FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'append-only history';
CREATE TRIGGER audit_events_no_delete BEFORE DELETE ON audit_events FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'append-only history';
CREATE TRIGGER identity_audit_no_update BEFORE UPDATE ON identity_audit_events FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'append-only history';
CREATE TRIGGER identity_audit_no_delete BEFORE DELETE ON identity_audit_events FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'append-only history';
CREATE TRIGGER outbox_event_source_immutable BEFORE UPDATE ON outbox_events FOR EACH ROW
BEGIN
  IF NOT (NEW.event_id <=> OLD.event_id) OR NOT (NEW.account_id <=> OLD.account_id)
    OR NOT (NEW.aggregate_type <=> OLD.aggregate_type) OR NOT (NEW.aggregate_id <=> OLD.aggregate_id)
    OR NOT (NEW.event_type <=> OLD.event_type) OR NOT (NEW.payload <=> OLD.payload)
    OR NOT (NEW.occurred_at <=> OLD.occurred_at) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'outbox source is immutable';
  END IF;
END;
