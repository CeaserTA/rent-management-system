-- MariaDB schema port of PostgreSQL 0009_leases_lifecycle.
-- This schema slice is not sufficient to enable the MariaDB API runtime: the
-- lifecycle guards and all service-query behavior still require porting and
-- integration tests before any lease can be activated.

ALTER TABLE membership_grants
  DROP CONSTRAINT grants_permission_check,
  ADD CONSTRAINT grants_permission_check CHECK (permission_code IN (
    'files.read','files.upload','files.identity','audit.read','foundation.read',
    'ownership.read','ownership.manage','properties.read','properties.manage','ownership.activate',
    'tenants.read','tenants.manage','tenants.identity','tenants.verify','tenants.invite',
    'leases.read','leases.manage','leases.activate','leases.documents','moveouts.manage'
  ));

CREATE TABLE leases (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  tenant_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  unit_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  property_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  start_on DATE NOT NULL,
  end_exclusive DATE NULL,
  state VARCHAR(16) NOT NULL DEFAULT 'draft',
  previous_lease_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  current_terms_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  base_terms_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  activated_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  activated_at DATETIME(6) NULL,
  closed_at DATETIME(6) NULL,
  version INT NOT NULL DEFAULT 1,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id), UNIQUE KEY leases_account_id (account_id,id),
  UNIQUE KEY leases_account_unit (account_id,id,unit_id),
  UNIQUE KEY leases_account_currency (account_id,id,currency),
  KEY lease_scope (account_id,tenant_id,start_on,id),
  KEY lease_unit (account_id,unit_id,state,start_on),
  CONSTRAINT leases_resource_fk FOREIGN KEY (account_id,id) REFERENCES protected_resources(account_id,id),
  CONSTRAINT leases_tenant_fk FOREIGN KEY (account_id,tenant_id) REFERENCES tenants(account_id,id),
  CONSTRAINT leases_unit_fk FOREIGN KEY (account_id,unit_id,property_id) REFERENCES units(account_id,id,property_id),
  CONSTRAINT leases_property_currency_fk FOREIGN KEY (account_id,property_id,currency) REFERENCES properties(account_id,id,currency),
  CONSTRAINT leases_previous_fk FOREIGN KEY (account_id,previous_lease_id) REFERENCES leases(account_id,id),
  CONSTRAINT leases_activated_by_fk FOREIGN KEY (activated_by) REFERENCES users(id),
  CONSTRAINT leases_state_check CHECK (state IN ('draft','active','cancelled','terminated')),
  CONSTRAINT leases_end_check CHECK (end_exclusive IS NULL OR end_exclusive > start_on),
  CONSTRAINT leases_previous_check CHECK (previous_lease_id IS NULL OR previous_lease_id <> id),
  CONSTRAINT leases_version_check CHECK (version > 0),
  CONSTRAINT leases_activation_check CHECK (
    (state IN ('draft','cancelled') AND activated_at IS NULL AND base_terms_id IS NULL AND activated_by IS NULL)
    OR (state IN ('active','terminated') AND activated_at IS NOT NULL AND activated_by IS NOT NULL AND base_terms_id IS NOT NULL)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE lease_terms_versions (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  lease_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  version_number INT NOT NULL,
  source_kind VARCHAR(16) NOT NULL,
  effective_from DATE NOT NULL,
  original_anchor DATE NOT NULL,
  billing_cycle VARCHAR(16) NOT NULL,
  rent DECIMAL(20,4) NOT NULL,
  deposit DECIMAL(20,4) NOT NULL,
  currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  due_day SMALLINT NULL,
  due_offset SMALLINT NULL,
  grace_days INT NOT NULL,
  fee_enabled BOOLEAN NOT NULL,
  fee_type VARCHAR(16) NULL,
  fee_value DECIMAL(20,4) NOT NULL DEFAULT 0,
  proration_rule VARCHAR(16) NOT NULL,
  advance_periods INT NOT NULL DEFAULT 0,
  reason VARCHAR(500) NOT NULL,
  created_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id), UNIQUE KEY terms_account_id (account_id,id),
  UNIQUE KEY terms_lease_id (account_id,lease_id,id),
  UNIQUE KEY terms_version_number (account_id,lease_id,version_number),
  KEY terms_effective (account_id,lease_id,effective_from,version_number),
  CONSTRAINT terms_lease_currency_fk FOREIGN KEY (account_id,lease_id,currency) REFERENCES leases(account_id,id,currency),
  CONSTRAINT terms_creator_fk FOREIGN KEY (created_by) REFERENCES users(id),
  CONSTRAINT terms_version_check CHECK (version_number > 0),
  CONSTRAINT terms_source_check CHECK (source_kind IN ('draft','amendment')),
  CONSTRAINT terms_cycle_check CHECK (billing_cycle IN ('weekly','monthly','quarterly','semi_annual','annual')),
  CONSTRAINT terms_amount_check CHECK (rent >= 0 AND deposit >= 0 AND fee_value >= 0),
  CONSTRAINT terms_grace_check CHECK (grace_days BETWEEN 0 AND 365),
  CONSTRAINT terms_advance_check CHECK (advance_periods BETWEEN 0 AND 120),
  CONSTRAINT terms_dates_check CHECK (effective_from >= original_anchor),
  CONSTRAINT terms_due_check CHECK (
    (billing_cycle='weekly' AND due_day IS NULL AND due_offset=0)
    OR (billing_cycle<>'weekly' AND due_day BETWEEN 1 AND 31 AND due_offset IS NULL)
  ),
  CONSTRAINT terms_fee_check CHECK (
    (fee_enabled=FALSE AND fee_type IS NULL AND fee_value=0)
    OR (fee_enabled=TRUE AND fee_type IN ('fixed','percentage') AND fee_value>0 AND (fee_type<>'percentage' OR fee_value<=100))
  ),
  CONSTRAINT terms_proration_check CHECK (proration_rule IN ('none','actual_days')),
  CONSTRAINT terms_reason_check CHECK (CHAR_LENGTH(TRIM(reason)) >= 3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE leases
  ADD CONSTRAINT leases_current_terms_fk FOREIGN KEY (account_id,id,current_terms_id) REFERENCES lease_terms_versions(account_id,lease_id,id),
  ADD CONSTRAINT leases_base_terms_fk FOREIGN KEY (account_id,id,base_terms_id) REFERENCES lease_terms_versions(account_id,lease_id,id);

CREATE TABLE lease_events (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  lease_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  event_type VARCHAR(64) NOT NULL,
  terms_version_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  actor CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  occurred_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  reason VARCHAR(500) NOT NULL,
  snapshot JSON NOT NULL,
  PRIMARY KEY (id), KEY lease_event_history (account_id,lease_id,occurred_at,id),
  CONSTRAINT lease_events_lease_fk FOREIGN KEY (account_id,lease_id) REFERENCES leases(account_id,id),
  CONSTRAINT lease_events_terms_fk FOREIGN KEY (account_id,lease_id,terms_version_id) REFERENCES lease_terms_versions(account_id,lease_id,id),
  CONSTRAINT lease_events_actor_fk FOREIGN KEY (actor) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE lease_attachments (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  lease_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  file_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  attached_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  attached_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id), UNIQUE KEY lease_attachment_once (account_id,lease_id,file_id),
  CONSTRAINT lease_attachments_lease_fk FOREIGN KEY (account_id,lease_id) REFERENCES leases(account_id,id),
  CONSTRAINT lease_attachments_file_fk FOREIGN KEY (account_id,file_id) REFERENCES files(account_id,id),
  CONSTRAINT lease_attachments_actor_fk FOREIGN KEY (attached_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE deposit_accounts (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  lease_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  initial_expected_amount DECIMAL(20,4) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id), UNIQUE KEY deposit_account_lease (account_id,lease_id),
  UNIQUE KEY deposit_account_id (account_id,id),
  CONSTRAINT deposit_account_lease_fk FOREIGN KEY (account_id,lease_id,currency) REFERENCES leases(account_id,id,currency),
  CONSTRAINT deposit_account_amount_check CHECK (initial_expected_amount >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE move_outs (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  lease_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  notice_on DATE NOT NULL,
  intended_vacating_on DATE NOT NULL,
  actual_vacating_on DATE NULL,
  inspection_state VARCHAR(16) NOT NULL DEFAULT 'required',
  keys_returned BOOLEAN NOT NULL DEFAULT FALSE,
  notes VARCHAR(1000) NOT NULL DEFAULT '',
  state VARCHAR(40) NOT NULL DEFAULT 'awaiting_financial_modules',
  completed_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  completed_at DATETIME(6) NULL,
  outcome VARCHAR(32) NULL,
  version INT NOT NULL DEFAULT 1,
  PRIMARY KEY (id), UNIQUE KEY move_out_id (account_id,id),
  UNIQUE KEY move_out_per_lease (account_id,lease_id),
  CONSTRAINT move_out_lease_fk FOREIGN KEY (account_id,lease_id) REFERENCES leases(account_id,id),
  CONSTRAINT move_out_completed_by_fk FOREIGN KEY (completed_by) REFERENCES users(id),
  CONSTRAINT move_out_dates_check CHECK (intended_vacating_on >= notice_on AND (actual_vacating_on IS NULL OR actual_vacating_on >= notice_on)),
  CONSTRAINT move_out_inspection_check CHECK (inspection_state IN ('required','ready')),
  CONSTRAINT move_out_state_check CHECK (state IN ('awaiting_financial_modules','completed')),
  CONSTRAINT move_out_version_check CHECK (version > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE move_out_checks (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  move_out_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  check_code VARCHAR(32) NOT NULL,
  state VARCHAR(16) NOT NULL,
  source_version INT NOT NULL,
  notes VARCHAR(1000) NOT NULL DEFAULT '',
  reviewed_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  reviewed_at DATETIME(6) NULL,
  PRIMARY KEY (id), UNIQUE KEY move_out_check_code (account_id,move_out_id,check_code),
  CONSTRAINT move_out_checks_parent_fk FOREIGN KEY (account_id,move_out_id) REFERENCES move_outs(account_id,id),
  CONSTRAINT move_out_checks_reviewer_fk FOREIGN KEY (reviewed_by) REFERENCES users(id),
  CONSTRAINT move_out_checks_code_check CHECK (check_code IN ('final_rent','credit','advance','deposit','authorization','remaining_debt','availability')),
  CONSTRAINT move_out_checks_state_check CHECK (state IN ('blocked','pending','reviewed')),
  CONSTRAINT move_out_checks_version_check CHECK (source_version > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE occupancy_blocks
  DROP FOREIGN KEY occupancy_reservation_fk,
  DROP INDEX occupancy_reservation,
  DROP CONSTRAINT occupancy_dates_check,
  MODIFY reservation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  MODIFY end_exclusive DATE NULL,
  ADD COLUMN lease_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER reservation_id,
  ADD UNIQUE KEY occupancy_reservation (account_id,reservation_id),
  ADD UNIQUE KEY occupancy_lease (account_id,lease_id),
  ADD CONSTRAINT occupancy_reservation_fk FOREIGN KEY (account_id,reservation_id,unit_id) REFERENCES unit_reservations(account_id,id,unit_id),
  ADD CONSTRAINT occupancy_lease_fk FOREIGN KEY (account_id,lease_id,unit_id) REFERENCES leases(account_id,id,unit_id),
  ADD CONSTRAINT occupancy_dates_check CHECK (end_exclusive IS NULL OR end_exclusive > start_on),
  ADD CONSTRAINT occupancy_source_check CHECK ((reservation_id IS NULL) <> (lease_id IS NULL));

DROP TRIGGER block_write_guard_insert;
DROP TRIGGER block_write_guard_update;

CREATE TRIGGER block_write_guard_insert BEFORE INSERT ON occupancy_blocks FOR EACH ROW
BEGIN
  DECLARE lock_id CHAR(36);
  SELECT id INTO lock_id FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
  IF NEW.block_state<>'committed' OR
     (NEW.reservation_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM unit_reservations r WHERE r.account_id=NEW.account_id AND r.id=NEW.reservation_id
         AND r.unit_id=NEW.unit_id AND r.start_on=NEW.start_on AND r.end_exclusive=NEW.end_exclusive AND r.state='active'
     )) OR
     (NEW.lease_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM leases l WHERE l.account_id=NEW.account_id AND l.id=NEW.lease_id
         AND l.unit_id=NEW.unit_id AND l.start_on=NEW.start_on AND l.end_exclusive <=> NEW.end_exclusive AND l.state='active'
     )) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='occupancy block must exactly match an active reservation or lease';
  END IF;
  IF EXISTS (
    SELECT 1 FROM occupancy_blocks b WHERE b.account_id=NEW.account_id AND b.unit_id=NEW.unit_id AND b.block_state='committed'
      AND b.start_on<COALESCE(NEW.end_exclusive,'9999-12-31')
      AND NEW.start_on<COALESCE(b.end_exclusive,'9999-12-31')
  ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='occupancy interval overlaps another committed block'; END IF;
END;

CREATE TRIGGER block_write_guard_update BEFORE UPDATE ON occupancy_blocks FOR EACH ROW
BEGIN
  IF (OLD.reservation_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM unit_reservations r WHERE r.account_id=OLD.account_id AND r.id=OLD.reservation_id AND r.state<>'active'
      )) OR (OLD.lease_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM leases l WHERE l.account_id=OLD.account_id AND l.id=OLD.lease_id AND l.state<>'active'
      )) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='occupancy source must first be cancelled or terminated';
  END IF;
  IF NEW.id<>OLD.id OR NEW.account_id<>OLD.account_id OR NEW.unit_id<>OLD.unit_id OR
     NOT (NEW.reservation_id <=> OLD.reservation_id) OR NOT (NEW.lease_id <=> OLD.lease_id) OR
     NEW.start_on<>OLD.start_on OR NOT (NEW.end_exclusive <=> OLD.end_exclusive) OR
     OLD.block_state<>'committed' OR NEW.block_state<>'cancelled' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='occupancy block source is immutable';
  END IF;
END;

-- Keep lease activation fail-closed until MariaDB service queries and full lifecycle
-- validation are ready. Draft creation and cancellation remain available to the port.
CREATE TRIGGER lease_write_guard_insert BEFORE INSERT ON leases FOR EACH ROW
BEGIN
  DECLARE lock_id CHAR(36);
  SELECT id INTO lock_id FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
  IF NEW.state<>'draft' OR NEW.closed_at IS NOT NULL OR
     NOT EXISTS (SELECT 1 FROM protected_resources r WHERE r.account_id=NEW.account_id AND r.id=NEW.id AND r.parent_kind='lease' AND r.access_class='staff' AND r.owner_user_id IS NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='leases require a typed draft parent and controlled activation';
  END IF;
END;

CREATE TRIGGER lease_write_guard_update BEFORE UPDATE ON leases FOR EACH ROW
BEGIN
  DECLARE lock_id CHAR(36);
  SELECT id INTO lock_id FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
  IF NEW.id<>OLD.id OR NEW.account_id<>OLD.account_id OR NEW.tenant_id<>OLD.tenant_id OR NEW.unit_id<>OLD.unit_id OR
     NEW.property_id<>OLD.property_id OR NEW.currency<>OLD.currency OR NOT (NEW.previous_lease_id <=> OLD.previous_lease_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='lease binding is immutable';
  END IF;
  IF NEW.state IN ('active','terminated') OR NEW.closed_at IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='lease activation and financial closure are not enabled on the MariaDB adapter';
  END IF;
  IF OLD.state='cancelled' OR (OLD.state='active' AND NEW.state<>'active') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='lease lifecycle transition requires controlled processing';
  END IF;
END;

CREATE TRIGGER lease_terms_guard_insert BEFORE INSERT ON lease_terms_versions FOR EACH ROW
BEGIN
  DECLARE lock_id CHAR(36);
  DECLARE lease_state VARCHAR(16);
  DECLARE lease_start DATE;
  DECLARE lease_currency CHAR(3);
  DECLARE active_terms_pointer CHAR(36);
  DECLARE previous_version INT;
  SELECT id INTO lock_id FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
  SELECT state,start_on,currency,current_terms_id INTO lease_state,lease_start,lease_currency,active_terms_pointer
    FROM leases WHERE account_id=NEW.account_id AND id=NEW.lease_id;
  IF active_terms_pointer IS NULL THEN
    SET previous_version=0;
  ELSE
    SELECT version_number INTO previous_version FROM lease_terms_versions
      WHERE account_id=NEW.account_id AND lease_id=NEW.lease_id AND id=active_terms_pointer;
  END IF;
  IF lease_state<>'draft' OR NEW.source_kind<>'draft' OR NEW.effective_from<>lease_start OR
     NEW.original_anchor<>lease_start OR NEW.currency<>lease_currency OR NEW.version_number<>COALESCE(previous_version,0)+1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='draft lease terms must start at the lease anchor and use the next version';
  END IF;
  IF EXISTS (SELECT 1 FROM currencies c WHERE c.code=NEW.currency AND NEW.rent<>ROUND(NEW.rent,c.minor_units)) OR
     EXISTS (SELECT 1 FROM currencies c WHERE c.code=NEW.currency AND NEW.deposit<>ROUND(NEW.deposit,c.minor_units)) OR
     (NEW.fee_enabled AND NEW.fee_type='fixed' AND EXISTS (SELECT 1 FROM currencies c WHERE c.code=NEW.currency AND NEW.fee_value<>ROUND(NEW.fee_value,c.minor_units))) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='lease terms exceed currency precision';
  END IF;
END;

CREATE TRIGGER lease_moveout_guard_insert BEFORE INSERT ON move_outs FOR EACH ROW
BEGIN
  IF NEW.state<>'awaiting_financial_modules' OR NEW.completed_by IS NOT NULL OR NEW.completed_at IS NOT NULL OR NEW.outcome IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='move-out completion requires financial review';
  END IF;
END;

CREATE TRIGGER lease_moveout_guard_update BEFORE UPDATE ON move_outs FOR EACH ROW
BEGIN
  IF NEW.id<>OLD.id OR NEW.account_id<>OLD.account_id OR NEW.lease_id<>OLD.lease_id OR
     NEW.state<>'awaiting_financial_modules' OR NEW.completed_by IS NOT NULL OR NEW.completed_at IS NOT NULL OR NEW.outcome IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='move-out completion requires financial review';
  END IF;
END;

CREATE TRIGGER lease_moveout_check_guard_insert BEFORE INSERT ON move_out_checks FOR EACH ROW
BEGIN
  IF NEW.check_code<>'availability' AND NEW.state<>'blocked' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='financial move-out checks are unavailable before financial port';
  END IF;
END;

CREATE TRIGGER lease_moveout_check_guard_update BEFORE UPDATE ON move_out_checks FOR EACH ROW
BEGIN
  IF NEW.check_code<>OLD.check_code OR NEW.state<>OLD.state OR NEW.source_version<>OLD.source_version OR
     (NEW.check_code<>'availability' AND NEW.state<>'blocked') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='financial move-out checks are unavailable before financial port';
  END IF;
END;

CREATE TRIGGER lease_terms_no_update BEFORE UPDATE ON lease_terms_versions FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='lease terms versions are immutable';
CREATE TRIGGER lease_terms_no_delete BEFORE DELETE ON lease_terms_versions FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='lease terms versions are immutable';
CREATE TRIGGER lease_events_no_update BEFORE UPDATE ON lease_events FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='lease events are immutable';
CREATE TRIGGER lease_events_no_delete BEFORE DELETE ON lease_events FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='lease events are immutable';
CREATE TRIGGER lease_attachments_no_update BEFORE UPDATE ON lease_attachments FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='lease attachments are immutable';
CREATE TRIGGER lease_attachments_no_delete BEFORE DELETE ON lease_attachments FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='lease attachments are immutable';
CREATE TRIGGER deposit_accounts_no_update BEFORE UPDATE ON deposit_accounts FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='deposit accounts are immutable';
CREATE TRIGGER deposit_accounts_no_delete BEFORE DELETE ON deposit_accounts FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='deposit accounts are immutable';

-- Activation, renewal, period, occupancy conflict, file-cleanliness, tenancy
-- archival, and financial move-out guards remain required before runtime use.
