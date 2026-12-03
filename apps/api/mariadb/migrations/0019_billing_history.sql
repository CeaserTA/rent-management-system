CREATE TABLE billing_audit_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor ENUM('manual','migration','system','landlord') NOT NULL,
  actor_user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL REFERENCES users(id),
  entity VARCHAR(64) NOT NULL,
  entity_id VARCHAR(80) NOT NULL,
  field VARCHAR(64) NOT NULL,
  old_value JSON NULL,
  new_value JSON NULL,
  request_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY audit_request_field (request_id,entity,entity_id,field),
  KEY audit_created (created_at,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TRIGGER billing_audit_no_update BEFORE UPDATE ON billing_audit_log FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='immutable billing audit';
CREATE TRIGGER billing_audit_no_delete BEFORE DELETE ON billing_audit_log FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='immutable billing audit';

CREATE TABLE subscription_payment_references (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL REFERENCES landlord_accounts(id),
  plan_id VARCHAR(16) NOT NULL REFERENCES plans(id),
  actor_user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL REFERENCES users(id),
  payment_reference VARCHAR(160) NOT NULL CHECK (CHAR_LENGTH(TRIM(payment_reference)) > 0),
  request_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  amount DECIMAL(19,4) NOT NULL CHECK (amount >= 0),
  currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL REFERENCES currencies(code),
  period_start DATETIME(6) NOT NULL,
  period_end DATETIME(6) NOT NULL CHECK (period_end > period_start),
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY payment_once_per_account (account_id,payment_reference),
  UNIQUE KEY payment_request_once (account_id,request_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TRIGGER subscription_payment_no_update BEFORE UPDATE ON subscription_payment_references FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='immutable subscription payment reference';
CREATE TRIGGER subscription_payment_no_delete BEFORE DELETE ON subscription_payment_references FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='immutable subscription payment reference';
