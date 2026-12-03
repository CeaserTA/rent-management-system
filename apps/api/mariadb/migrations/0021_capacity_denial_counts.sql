-- The first denial writes one immutable billing_audit_log entry. Subsequent
-- denials increment its hourly counter without updating that audit entry.
CREATE TABLE capacity_denial_counts (
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL REFERENCES landlord_accounts(id),
  hour_utc DATETIME NOT NULL,
  denial_count BIGINT UNSIGNED NOT NULL DEFAULT 1 CHECK (denial_count > 0),
  audit_id BIGINT UNSIGNED UNIQUE REFERENCES billing_audit_log(id),
  PRIMARY KEY (account_id,hour_utc)
) ENGINE=InnoDB;
