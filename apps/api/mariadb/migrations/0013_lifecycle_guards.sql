-- MariaDB 10.6 guarded lifecycle triggers replacing the fail-closed placeholders
-- from 0006_leases_moveouts.sql. Preserves account isolation, ownership coverage,
-- renewal continuity, currency precision, immutable committed terms, and
-- 7-check financial move-out completion requirements (CR-004: verification is
-- not an activation gate).

DROP TRIGGER IF EXISTS lease_write_guard_update;
CREATE TRIGGER lease_write_guard_update BEFORE UPDATE ON leases FOR EACH ROW
BEGIN
  DECLARE lock_id CHAR(36);
  DECLARE prop_state VARCHAR(16);
  DECLARE prior_state VARCHAR(16);
  DECLARE prior_end DATE;
  DECLARE prior_tenant CHAR(36);
  DECLARE prior_unit CHAR(36);
  DECLARE prior_prop CHAR(36);
  DECLARE prior_curr CHAR(3);

  SELECT id INTO lock_id FROM landlord_accounts WHERE id = NEW.account_id FOR UPDATE;

  IF NEW.id <> OLD.id OR NEW.account_id <> OLD.account_id OR NEW.tenant_id <> OLD.tenant_id
     OR NEW.unit_id <> OLD.unit_id OR NEW.property_id <> OLD.property_id
     OR NEW.currency <> OLD.currency OR NOT (NEW.previous_lease_id <=> OLD.previous_lease_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable lease binding';
  END IF;

  IF OLD.state = 'cancelled' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'cancelled draft immutable';
  END IF;
  IF OLD.state = 'terminated' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'terminated lease immutable';
  END IF;

  IF OLD.state = 'active' THEN
    IF NEW.state = 'terminated' THEN
      IF NEW.closed_at IS NULL OR NOT EXISTS (
        SELECT 1 FROM move_outs
        WHERE account_id = NEW.account_id AND lease_id = NEW.id AND state = 'completed'
      ) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'authorized move-out completion required for lease termination';
      END IF;
      IF NEW.start_on <> OLD.start_on OR NOT (NEW.end_exclusive <=> OLD.end_exclusive)
         OR NOT (NEW.activated_by <=> OLD.activated_by) OR NOT (NEW.activated_at <=> OLD.activated_at)
         OR NOT (NEW.base_terms_id <=> OLD.base_terms_id) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'committed lease terms immutable at termination';
      END IF;
    ELSEIF NEW.start_on <> OLD.start_on OR NOT (NEW.end_exclusive <=> OLD.end_exclusive)
       OR NEW.state <> OLD.state OR NOT (NEW.activated_by <=> OLD.activated_by)
       OR NOT (NEW.activated_at <=> OLD.activated_at) OR NOT (NEW.base_terms_id <=> OLD.base_terms_id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'committed lease terms/lifecycle require controlled versions';
    END IF;
  END IF;

  IF NEW.state = 'active' AND OLD.state <> 'active' THEN
    SELECT state INTO prop_state FROM properties WHERE account_id = NEW.account_id AND id = NEW.property_id;
    IF prop_state <> 'active'
       OR NOT EXISTS (SELECT 1 FROM units WHERE account_id = NEW.account_id AND id = NEW.unit_id AND state = 'active')
       OR NOT EXISTS (SELECT 1 FROM tenants WHERE account_id = NEW.account_id AND id = NEW.tenant_id AND archived_at IS NULL AND state <> 'blacklisted') THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'active eligible property unit tenant required';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM ownership_arrangements
      WHERE account_id = NEW.account_id AND property_id = NEW.property_id
        AND state IN ('active','retired')
        AND effective_from <= NEW.start_on
        AND (effective_to IS NULL OR effective_to > NEW.start_on)
    ) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ownership coverage required';
    END IF;
    IF NEW.current_terms_id IS NULL OR NOT (NEW.base_terms_id <=> NEW.current_terms_id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'reviewed terms required';
    END IF;
    IF NEW.previous_lease_id IS NOT NULL THEN
      SELECT state, end_exclusive, tenant_id, unit_id, property_id, currency
        INTO prior_state, prior_end, prior_tenant, prior_unit, prior_prop, prior_curr
        FROM leases WHERE account_id = NEW.account_id AND id = NEW.previous_lease_id;
      IF prior_state <> 'active' OR prior_end IS NULL OR prior_end <> NEW.start_on
         OR prior_tenant <> NEW.tenant_id OR prior_unit <> NEW.unit_id
         OR prior_prop <> NEW.property_id OR prior_curr <> NEW.currency THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'renewal must match predecessor continuity';
      END IF;
    END IF;
  END IF;
END;

DROP TRIGGER IF EXISTS lease_terms_guard_insert;
CREATE TRIGGER lease_terms_guard_insert BEFORE INSERT ON lease_terms_versions FOR EACH ROW
BEGIN
  DECLARE lock_id CHAR(36);
  DECLARE lease_state VARCHAR(16);
  DECLARE lease_start DATE;
  DECLARE lease_currency CHAR(3);
  DECLARE active_terms_pointer CHAR(36);
  DECLARE previous_version INT;
  SELECT id INTO lock_id FROM landlord_accounts WHERE id = NEW.account_id FOR UPDATE;
  SELECT state, start_on, currency, current_terms_id
    INTO lease_state, lease_start, lease_currency, active_terms_pointer
    FROM leases WHERE account_id = NEW.account_id AND id = NEW.lease_id;
  IF active_terms_pointer IS NULL THEN
    SET previous_version = 0;
  ELSE
    SELECT version_number INTO previous_version FROM lease_terms_versions
      WHERE account_id = NEW.account_id AND lease_id = NEW.lease_id AND id = active_terms_pointer;
  END IF;
  IF NEW.original_anchor <> lease_start OR NEW.currency <> lease_currency
     OR NEW.version_number <> COALESCE(previous_version, 0) + 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'lease terms must match lease anchor, currency and next version';
  END IF;
  IF lease_state = 'draft' THEN
    IF NEW.source_kind <> 'draft' OR NEW.effective_from <> lease_start THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'draft lease terms must start at the lease anchor';
    END IF;
  ELSEIF lease_state = 'active' THEN
    IF NEW.source_kind <> 'amendment' OR NEW.effective_from < lease_start THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'active lease amendments must be prospective from lease anchor';
    END IF;
  ELSE
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'cannot add terms to cancelled or terminated lease';
  END IF;
  IF EXISTS (SELECT 1 FROM currencies c WHERE c.code = NEW.currency AND NEW.rent <> ROUND(NEW.rent, c.minor_units))
     OR EXISTS (SELECT 1 FROM currencies c WHERE c.code = NEW.currency AND NEW.deposit <> ROUND(NEW.deposit, c.minor_units))
     OR (NEW.fee_enabled AND NEW.fee_type = 'fixed' AND EXISTS (SELECT 1 FROM currencies c WHERE c.code = NEW.currency AND NEW.fee_value <> ROUND(NEW.fee_value, c.minor_units))) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'lease terms exceed currency precision';
  END IF;
END;

DROP TRIGGER IF EXISTS lease_moveout_guard_insert;
CREATE TRIGGER lease_moveout_guard_insert BEFORE INSERT ON move_outs FOR EACH ROW
BEGIN
  DECLARE lock_id CHAR(36);
  DECLARE l_state VARCHAR(16);
  DECLARE l_start DATE;
  SELECT id INTO lock_id FROM landlord_accounts WHERE id = NEW.account_id FOR UPDATE;
  SELECT state, start_on INTO l_state, l_start FROM leases WHERE account_id = NEW.account_id AND id = NEW.lease_id;
  IF l_state <> 'active' OR NEW.notice_on < l_start THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'valid active lease and notice date required';
  END IF;
  IF NEW.state = 'completed' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'move-out cannot be created directly as completed';
  END IF;
END;

DROP TRIGGER IF EXISTS lease_moveout_guard_update;
CREATE TRIGGER lease_moveout_guard_update BEFORE UPDATE ON move_outs FOR EACH ROW
BEGIN
  DECLARE lock_id CHAR(36);
  DECLARE l_state VARCHAR(16);
  DECLARE l_start DATE;
  DECLARE pending_cnt INT;
  SELECT id INTO lock_id FROM landlord_accounts WHERE id = NEW.account_id FOR UPDATE;
  IF NEW.id <> OLD.id OR NEW.account_id <> OLD.account_id OR NEW.lease_id <> OLD.lease_id THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable moveout binding';
  END IF;
  SELECT state, start_on INTO l_state, l_start FROM leases WHERE account_id = NEW.account_id AND id = NEW.lease_id;
  IF l_state <> 'active' OR NEW.notice_on < l_start THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'valid active lease and notice date required';
  END IF;
  IF NEW.state = 'completed' THEN
    IF NEW.actual_vacating_on IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'actual vacating date required for completion';
    END IF;
    IF NEW.completed_by IS NULL OR NEW.completed_at IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'completion actor and timestamp required';
    END IF;
    SELECT COUNT(*) INTO pending_cnt FROM move_out_checks
      WHERE account_id = NEW.account_id AND move_out_id = NEW.id AND state <> 'reviewed';
    IF pending_cnt > 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'all financial and availability checks must be reviewed before completion';
    END IF;
  END IF;
END;

DROP TRIGGER IF EXISTS lease_moveout_check_guard_insert;
DROP TRIGGER IF EXISTS lease_moveout_check_guard_update;
CREATE TRIGGER lease_moveout_check_guard_update BEFORE UPDATE ON move_out_checks FOR EACH ROW
BEGIN
  IF NEW.id <> OLD.id OR NEW.account_id <> OLD.account_id
     OR NEW.move_out_id <> OLD.move_out_id OR NEW.check_code <> OLD.check_code THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable move-out check binding';
  END IF;
END;
