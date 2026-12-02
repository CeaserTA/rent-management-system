-- MariaDB schema port of PostgreSQL 0015_expenses_reports_exports.
-- Property operating expenses, R-04 authorization, immutable issued reports, and export audit log.

ALTER TABLE membership_grants
  DROP CONSTRAINT grants_permission_check,
  ADD CONSTRAINT grants_permission_check CHECK (permission_code IN (
    'files.read','files.upload','files.identity','audit.read','foundation.read',
    'ownership.read','ownership.manage','properties.read','properties.manage','ownership.activate',
    'tenants.read','tenants.manage','tenants.identity','tenants.verify','tenants.invite',
    'leases.read','leases.manage','leases.activate','leases.documents','moveouts.manage',
    'invoices.read','invoices.generate','invoices.manage','invoices.correct',
    'payments.read','payments.record','payments.refund','deposits.read','deposits.record','deposits.refund','moveouts.close',
    'expenses.read','expenses.manage','expenses.approve',
    'reports.read','reports.issue','reports.export'
  ));

CREATE TABLE property_expenses (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  property_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  unit_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  amount DECIMAL(20,4) NOT NULL,
  expense_date DATE NOT NULL,
  category VARCHAR(32) NOT NULL,
  tax_deductible BOOLEAN NOT NULL DEFAULT TRUE,
  vendor_name VARCHAR(200) NOT NULL DEFAULT '',
  description VARCHAR(1000) NOT NULL,
  evidence_file_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  status VARCHAR(24) NOT NULL,
  recorded_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  recorded_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  authorized_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  authorized_at DATETIME(6) NULL,
  decision_reason VARCHAR(1000) NULL,
  reversal_of_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  version INT NOT NULL DEFAULT 1,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY property_expenses_account_id (account_id,id),
  UNIQUE KEY property_expenses_reversal (account_id,reversal_of_id),
  KEY property_expenses_scope (account_id,property_id,expense_date,status),
  KEY property_expenses_status (account_id,status,expense_date),
  CONSTRAINT property_expenses_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id) ON DELETE RESTRICT,
  CONSTRAINT property_expenses_property_fk FOREIGN KEY (account_id,property_id,currency) REFERENCES properties(account_id,id,currency),
  CONSTRAINT property_expenses_unit_fk FOREIGN KEY (account_id,unit_id,property_id) REFERENCES units(account_id,id,property_id),
  CONSTRAINT property_expenses_file_fk FOREIGN KEY (account_id,evidence_file_id) REFERENCES files(account_id,id),
  CONSTRAINT property_expenses_rev_fk FOREIGN KEY (account_id,reversal_of_id) REFERENCES property_expenses(account_id,id),
  CONSTRAINT property_expenses_recorder_fk FOREIGN KEY (recorded_by) REFERENCES users(id),
  CONSTRAINT property_expenses_authorizer_fk FOREIGN KEY (authorized_by) REFERENCES users(id),
  CONSTRAINT property_expenses_amount_check CHECK (amount > 0 AND amount <= 9999999999999999.9999),
  CONSTRAINT property_expenses_category_check CHECK (category IN (
    'utilities','repairs_general','cleaning','security','property_tax',
    'insurance','supplies','professional_fees','other'
  )),
  CONSTRAINT property_expenses_desc_check CHECK (CHAR_LENGTH(TRIM(description)) >= 3),
  CONSTRAINT property_expenses_status_check CHECK (status IN ('pending_approval','authorized','rejected','reversed')),
  CONSTRAINT property_expenses_version_check CHECK (version > 0),
  CONSTRAINT property_expenses_auth_check CHECK (
    (status = 'pending_approval' AND authorized_by IS NULL AND authorized_at IS NULL)
    OR (status IN ('authorized','rejected','reversed') AND authorized_by IS NOT NULL AND authorized_at IS NOT NULL)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TRIGGER property_expense_guard_insert BEFORE INSERT ON property_expenses FOR EACH ROW
BEGIN
  DECLARE acct_state VARCHAR(16);
  DECLARE minor SMALLINT;
  SELECT state INTO acct_state FROM landlord_accounts WHERE id = NEW.account_id LOCK IN SHARE MODE;
  IF acct_state IS NULL OR acct_state <> 'active' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'active landlord account required';
  END IF;
  SELECT minor_units INTO minor FROM currencies WHERE code = NEW.currency;
  IF minor IS NULL OR NEW.amount <> ROUND(NEW.amount, minor) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'expense amount exceeds currency precision';
  END IF;
END;

CREATE TRIGGER property_expense_guard_update BEFORE UPDATE ON property_expenses FOR EACH ROW
BEGIN
  DECLARE acct_state VARCHAR(16);
  DECLARE minor SMALLINT;
  SELECT state INTO acct_state FROM landlord_accounts WHERE id = NEW.account_id LOCK IN SHARE MODE;
  IF acct_state IS NULL OR acct_state <> 'active' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'active landlord account required';
  END IF;
  SELECT minor_units INTO minor FROM currencies WHERE code = NEW.currency;
  IF minor IS NULL OR NEW.amount <> ROUND(NEW.amount, minor) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'expense amount exceeds currency precision';
  END IF;
  IF NEW.id <> OLD.id OR NEW.account_id <> OLD.account_id OR NEW.property_id <> OLD.property_id
     OR NOT (NEW.unit_id <=> OLD.unit_id) OR NEW.currency <> OLD.currency OR NEW.amount <> OLD.amount
     OR NEW.expense_date <> OLD.expense_date OR NEW.category <> OLD.category
     OR NEW.tax_deductible <> OLD.tax_deductible OR NEW.recorded_by <> OLD.recorded_by
     OR NEW.recorded_at <> OLD.recorded_at THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable expense financial fields';
  END IF;
  IF OLD.status = 'rejected' OR OLD.status = 'reversed' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'terminal expense status cannot be modified';
  END IF;
  IF OLD.status = 'authorized' AND NEW.status <> 'reversed' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'authorized expense may only transition to reversed';
  END IF;
END;

CREATE TRIGGER property_expense_no_delete BEFORE DELETE ON property_expenses FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable financial history';

CREATE TABLE issued_reports (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  report_type VARCHAR(40) NOT NULL,
  property_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  revision_number INT NOT NULL DEFAULT 1,
  revision_of_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  supersedes_reason VARCHAR(1000) NULL,
  snapshot JSON NOT NULL,
  snapshot_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  disclaimer TEXT NOT NULL,
  issued_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  issued_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY issued_reports_account_id (account_id,id),
  KEY issued_reports_scope (account_id,report_type,period_start,period_end,issued_at),
  CONSTRAINT issued_reports_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id) ON DELETE RESTRICT,
  CONSTRAINT issued_reports_currency_fk FOREIGN KEY (currency) REFERENCES currencies(code),
  CONSTRAINT issued_reports_property_fk FOREIGN KEY (account_id,property_id) REFERENCES properties(account_id,id),
  CONSTRAINT issued_reports_revision_fk FOREIGN KEY (account_id,revision_of_id) REFERENCES issued_reports(account_id,id),
  CONSTRAINT issued_reports_issuer_fk FOREIGN KEY (issued_by) REFERENCES users(id),
  CONSTRAINT issued_reports_type_check CHECK (report_type IN (
    'monthly_landlord_summary','ownership_share_summary','tax_summary','property_performance'
  )),
  CONSTRAINT issued_reports_period_check CHECK (period_end >= period_start),
  CONSTRAINT issued_reports_revision_check CHECK (
    (revision_of_id IS NULL AND revision_number = 1)
    OR (revision_of_id IS NOT NULL AND revision_number > 1)
  ),
  CONSTRAINT issued_reports_snapshot_check CHECK (JSON_TYPE(snapshot) = 'OBJECT'),
  CONSTRAINT issued_reports_disclaimer_check CHECK (CHAR_LENGTH(TRIM(disclaimer)) > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TRIGGER issued_reports_no_update BEFORE UPDATE ON issued_reports FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable financial history';
CREATE TRIGGER issued_reports_no_delete BEFORE DELETE ON issued_reports FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable financial history';

CREATE TABLE report_exports (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  report_type VARCHAR(80) NOT NULL,
  format VARCHAR(16) NOT NULL,
  filters JSON NOT NULL DEFAULT '{}',
  byte_size INT NOT NULL,
  content_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  exported_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  exported_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY report_exports_account_id (account_id,id),
  KEY report_exports_scope (account_id,exported_at),
  CONSTRAINT report_exports_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id) ON DELETE RESTRICT,
  CONSTRAINT report_exports_exporter_fk FOREIGN KEY (exported_by) REFERENCES users(id),
  CONSTRAINT report_exports_type_check CHECK (CHAR_LENGTH(TRIM(report_type)) > 0),
  CONSTRAINT report_exports_format_check CHECK (format IN ('csv','pdf')),
  CONSTRAINT report_exports_size_check CHECK (byte_size >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TRIGGER report_exports_no_update BEFORE UPDATE ON report_exports FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable financial history';
CREATE TRIGGER report_exports_no_delete BEFORE DELETE ON report_exports FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable financial history';
