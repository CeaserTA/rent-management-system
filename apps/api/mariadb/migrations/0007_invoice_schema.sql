-- MariaDB schema slice for PostgreSQL 0010_billing_invoices and
-- 0011_invoice_projection_indexes. Posting remains disabled until canonical
-- billing, correction authority, cron claims, and MariaDB API queries are ported.

ALTER TABLE membership_grants
  DROP CONSTRAINT grants_permission_check,
  ADD CONSTRAINT grants_permission_check CHECK (permission_code IN (
    'files.read','files.upload','files.identity','audit.read','foundation.read',
    'ownership.read','ownership.manage','properties.read','properties.manage','ownership.activate',
    'tenants.read','tenants.manage','tenants.identity','tenants.verify','tenants.invite',
    'leases.read','leases.manage','leases.activate','leases.documents','moveouts.manage',
    'invoices.read','invoices.generate','invoices.manage','invoices.correct'
  ));

CREATE TABLE invoice_counters (
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  next_number BIGINT NOT NULL DEFAULT 1,
  PRIMARY KEY (account_id),
  CONSTRAINT invoice_counters_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id),
  CONSTRAINT invoice_counters_next_check CHECK (next_number > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE billing_periods (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  lease_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  terms_version_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  period_index INT NOT NULL,
  period_start DATE NOT NULL,
  end_exclusive DATE NOT NULL,
  full_end_exclusive DATE NOT NULL,
  scheduled_issue_on DATE NOT NULL,
  due_on DATE NOT NULL,
  grace_end_on DATE NOT NULL,
  currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  rent_amount DECIMAL(20,4) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id), UNIQUE KEY billing_period_account_id (account_id,id),
  UNIQUE KEY billing_period_index (account_id,lease_id,period_index),
  UNIQUE KEY billing_period_start (account_id,lease_id,period_start),
  UNIQUE KEY billing_period_lease_id (account_id,id,lease_id),
  CONSTRAINT billing_period_terms_fk FOREIGN KEY (account_id,lease_id,terms_version_id) REFERENCES lease_terms_versions(account_id,lease_id,id),
  CONSTRAINT billing_period_currency_fk FOREIGN KEY (account_id,lease_id,currency) REFERENCES leases(account_id,id,currency),
  CONSTRAINT billing_period_index_check CHECK (period_index >= 0),
  CONSTRAINT billing_period_rent_check CHECK (rent_amount >= 0),
  CONSTRAINT billing_period_dates_check CHECK (end_exclusive > period_start AND full_end_exclusive >= end_exclusive)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE rent_invoices (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  billing_period_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  lease_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  tenant_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  unit_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  property_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  invoice_number VARCHAR(60) NOT NULL,
  issue_on DATE NOT NULL,
  due_on DATE NOT NULL,
  grace_end_on DATE NOT NULL,
  document_state VARCHAR(16) NOT NULL DEFAULT 'issued',
  calculation_snapshot JSON NOT NULL,
  version INT NOT NULL DEFAULT 1,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id), UNIQUE KEY invoice_account_id (account_id,id),
  UNIQUE KEY invoice_number (account_id,invoice_number),
  UNIQUE KEY invoice_billing_period (account_id,billing_period_id),
  UNIQUE KEY invoice_account_currency (account_id,id,currency),
  KEY invoice_scope (account_id,lease_id,document_state,id),
  KEY invoice_tenant (account_id,tenant_id,id),
  CONSTRAINT invoice_period_fk FOREIGN KEY (account_id,billing_period_id,lease_id) REFERENCES billing_periods(account_id,id,lease_id),
  CONSTRAINT invoice_lease_fk FOREIGN KEY (account_id,lease_id) REFERENCES leases(account_id,id),
  CONSTRAINT invoice_tenant_fk FOREIGN KEY (account_id,tenant_id) REFERENCES tenants(account_id,id),
  CONSTRAINT invoice_unit_fk FOREIGN KEY (account_id,unit_id,property_id) REFERENCES units(account_id,id,property_id),
  CONSTRAINT invoice_property_currency_fk FOREIGN KEY (account_id,property_id,currency) REFERENCES properties(account_id,id,currency),
  CONSTRAINT invoice_state_check CHECK (document_state IN ('issued','void','waived')),
  CONSTRAINT invoice_version_check CHECK (version > 0),
  CONSTRAINT invoice_snapshot_object_check CHECK (JSON_TYPE(calculation_snapshot)='OBJECT')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE invoice_lines (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  invoice_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  line_number INT NOT NULL,
  component VARCHAR(24) NOT NULL,
  description VARCHAR(255) NOT NULL,
  amount DECIMAL(20,4) NOT NULL,
  currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  source_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  rent_slot TINYINT GENERATED ALWAYS AS (CASE WHEN component='rent' THEN 1 ELSE NULL END) PERSISTENT,
  fee_slot TINYINT GENERATED ALWAYS AS (CASE WHEN component='late_fee' THEN 1 ELSE NULL END) PERSISTENT,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id), UNIQUE KEY invoice_line_account_id (account_id,id),
  UNIQUE KEY invoice_line_invoice_id (account_id,invoice_id,id),
  UNIQUE KEY invoice_line_number (account_id,invoice_id,line_number),
  UNIQUE KEY one_invoice_rent_line (account_id,invoice_id,rent_slot),
  UNIQUE KEY one_invoice_fee_line (account_id,invoice_id,fee_slot),
  KEY invoice_line_parent (account_id,invoice_id,id),
  CONSTRAINT invoice_lines_invoice_fk FOREIGN KEY (account_id,invoice_id,currency) REFERENCES rent_invoices(account_id,id,currency),
  CONSTRAINT invoice_line_number_check CHECK (line_number > 0),
  CONSTRAINT invoice_line_component_check CHECK (component IN ('rent','additional_charge','late_fee')),
  CONSTRAINT invoice_line_description_check CHECK (CHAR_LENGTH(TRIM(description)) > 0),
  CONSTRAINT invoice_line_amount_check CHECK (amount >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE invoice_correction_requests (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  invoice_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kind VARCHAR(24) NOT NULL,
  line_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  signed_amount DECIMAL(20,4) NULL,
  reason VARCHAR(1000) NOT NULL,
  expected_invoice_version INT NOT NULL,
  requested_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  requested_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  state VARCHAR(16) NOT NULL DEFAULT 'pending',
  approved_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  approved_at DATETIME(6) NULL,
  PRIMARY KEY (id), UNIQUE KEY correction_account_id (account_id,id),
  UNIQUE KEY correction_invoice_id (account_id,invoice_id,id),
  CONSTRAINT correction_invoice_fk FOREIGN KEY (account_id,invoice_id) REFERENCES rent_invoices(account_id,id),
  CONSTRAINT correction_line_fk FOREIGN KEY (account_id,invoice_id,line_id) REFERENCES invoice_lines(account_id,invoice_id,id),
  CONSTRAINT correction_requester_fk FOREIGN KEY (requested_by) REFERENCES users(id),
  CONSTRAINT correction_approver_fk FOREIGN KEY (approved_by) REFERENCES users(id),
  CONSTRAINT correction_kind_check CHECK (kind IN ('void','waive','adjustment','fee_waiver')),
  CONSTRAINT correction_reason_check CHECK (CHAR_LENGTH(TRIM(reason)) >= 3),
  CONSTRAINT correction_version_check CHECK (expected_invoice_version > 0),
  CONSTRAINT correction_payload_check CHECK ((kind='adjustment' AND line_id IS NOT NULL AND signed_amount IS NOT NULL AND signed_amount<>0) OR (kind<>'adjustment' AND signed_amount IS NULL)),
  CONSTRAINT correction_state_check CHECK (state IN ('pending','applied','rejected')),
  CONSTRAINT correction_approval_check CHECK ((state='pending' AND approved_by IS NULL AND approved_at IS NULL) OR (state<>'pending' AND approved_by IS NOT NULL AND approved_at IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE invoice_adjustments (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  invoice_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  line_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  signed_amount DECIMAL(20,4) NOT NULL,
  authorization_request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  posting_date DATE NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id), UNIQUE KEY adjustment_request_line (account_id,authorization_request_id,line_id),
  CONSTRAINT adjustment_line_fk FOREIGN KEY (account_id,invoice_id,line_id) REFERENCES invoice_lines(account_id,invoice_id,id),
  CONSTRAINT adjustment_request_fk FOREIGN KEY (account_id,invoice_id,authorization_request_id) REFERENCES invoice_correction_requests(account_id,invoice_id,id),
  CONSTRAINT adjustment_currency_fk FOREIGN KEY (account_id,invoice_id,currency) REFERENCES rent_invoices(account_id,id,currency),
  CONSTRAINT adjustment_nonzero_check CHECK (signed_amount <> 0),
  KEY invoice_adjustment_line (account_id,line_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE late_fee_assessments (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  invoice_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  line_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  terms_version_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  applied_on DATE NOT NULL,
  rule_type VARCHAR(16) NOT NULL,
  rule_value DECIMAL(20,4) NOT NULL,
  unpaid_rent_base DECIMAL(20,4) NOT NULL,
  fee_amount DECIMAL(20,4) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id), UNIQUE KEY fee_account_id (account_id,id), UNIQUE KEY fee_once_per_invoice (account_id,invoice_id),
  CONSTRAINT fee_invoice_fk FOREIGN KEY (account_id,invoice_id) REFERENCES rent_invoices(account_id,id),
  CONSTRAINT fee_line_fk FOREIGN KEY (account_id,invoice_id,line_id) REFERENCES invoice_lines(account_id,invoice_id,id),
  CONSTRAINT fee_terms_fk FOREIGN KEY (account_id,terms_version_id) REFERENCES lease_terms_versions(account_id,id),
  CONSTRAINT fee_rule_check CHECK (rule_type IN ('fixed','percentage') AND rule_value>0),
  CONSTRAINT fee_base_check CHECK (unpaid_rent_base>0 AND fee_amount>=0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE invoice_events (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  invoice_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  event_type VARCHAR(48) NOT NULL,
  actor_user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  process_identity VARCHAR(80) NULL,
  reason VARCHAR(1000) NOT NULL,
  safe_change JSON NOT NULL,
  occurred_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id), KEY invoice_event_history (account_id,invoice_id,occurred_at,id),
  CONSTRAINT invoice_event_parent_fk FOREIGN KEY (account_id,invoice_id) REFERENCES rent_invoices(account_id,id),
  CONSTRAINT invoice_event_actor_fk FOREIGN KEY (actor_user_id) REFERENCES users(id),
  CONSTRAINT invoice_event_identity_check CHECK ((actor_user_id IS NULL) <> (process_identity IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE billing_work (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  lease_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  requested_revision INT NOT NULL DEFAULT 1,
  state VARCHAR(16) NOT NULL DEFAULT 'pending',
  next_run_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  lease_owner CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  leased_until DATETIME(6) NULL,
  attempts INT NOT NULL DEFAULT 0,
  last_completed_at DATETIME(6) NULL,
  last_error_code VARCHAR(80) NULL,
  PRIMARY KEY (id), UNIQUE KEY billing_work_account_id (account_id,id),
  UNIQUE KEY billing_work_lease (account_id,lease_id),
  KEY billing_claim_due (state,next_run_at,leased_until,id),
  CONSTRAINT billing_work_lease_fk FOREIGN KEY (account_id,lease_id) REFERENCES leases(account_id,id),
  CONSTRAINT billing_work_revision_check CHECK (requested_revision>0 AND attempts>=0),
  CONSTRAINT billing_work_state_check CHECK (state IN ('pending','idle','working','failed')),
  CONSTRAINT billing_work_lease_check CHECK ((lease_owner IS NULL)=(leased_until IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE VIEW invoice_balance_projection AS
SELECT i.account_id,i.id AS invoice_id,
  COALESCE(SUM(l.amount+COALESCE(a.adjusted,0)),0) AS net_charges,
  CAST(0 AS DECIMAL(20,4)) AS net_allocated,
  COALESCE(SUM(l.amount+COALESCE(a.adjusted,0)),0) AS balance,
  COALESCE(SUM(CASE WHEN l.component='rent' THEN l.amount+COALESCE(a.adjusted,0) ELSE 0 END),0) AS unpaid_rent,
  COALESCE(SUM(CASE WHEN l.component='additional_charge' THEN l.amount+COALESCE(a.adjusted,0) ELSE 0 END),0) AS other_charges,
  COALESCE(SUM(CASE WHEN l.component='late_fee' THEN l.amount+COALESCE(a.adjusted,0) ELSE 0 END),0) AS late_fees
FROM rent_invoices i
LEFT JOIN invoice_lines l ON l.account_id=i.account_id AND l.invoice_id=i.id
LEFT JOIN (
  SELECT account_id,line_id,SUM(signed_amount) AS adjusted
  FROM invoice_adjustments GROUP BY account_id,line_id
) a ON a.account_id=l.account_id AND a.line_id=l.id
GROUP BY i.account_id,i.id;

CREATE TRIGGER billing_period_guard_insert BEFORE INSERT ON billing_periods FOR EACH ROW
BEGIN
  IF NOT EXISTS (SELECT 1 FROM landlord_accounts a JOIN leases l ON l.account_id=a.id
      WHERE a.id=NEW.account_id AND a.state='active' AND l.id=NEW.lease_id AND l.state='active') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='billing periods require an active account and committed lease';
  END IF;
  IF NEW.period_index<0 OR NEW.period_start>=NEW.end_exclusive OR NEW.end_exclusive>NEW.full_end_exclusive OR NEW.rent_amount<0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='invalid canonical billing period';
  END IF;
END;

CREATE TRIGGER billing_period_guard_update BEFORE UPDATE ON billing_periods FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='billing periods are immutable';
CREATE TRIGGER billing_period_guard_delete BEFORE DELETE ON billing_periods FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='billing periods are immutable';
CREATE TRIGGER invoice_line_guard_update BEFORE UPDATE ON invoice_lines FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='issued invoice lines are immutable';
CREATE TRIGGER invoice_line_guard_delete BEFORE DELETE ON invoice_lines FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='issued invoice lines are immutable';
CREATE TRIGGER invoice_adjustment_guard_update BEFORE UPDATE ON invoice_adjustments FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='invoice adjustments are immutable';
CREATE TRIGGER invoice_adjustment_guard_delete BEFORE DELETE ON invoice_adjustments FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='invoice adjustments are immutable';
CREATE TRIGGER invoice_event_guard_update BEFORE UPDATE ON invoice_events FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='invoice events are immutable';
CREATE TRIGGER invoice_event_guard_delete BEFORE DELETE ON invoice_events FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='invoice events are immutable';
CREATE TRIGGER billing_work_binding_guard BEFORE UPDATE ON billing_work FOR EACH ROW
BEGIN
  IF NEW.id<>OLD.id OR NEW.account_id<>OLD.account_id OR NEW.lease_id<>OLD.lease_id OR NEW.requested_revision<OLD.requested_revision THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='billing work scope and revisions are monotonic';
  END IF;
END;

-- Invoice creation, adjustment approval, one-time late fee assessment and billing
-- worker claims remain disabled until their transactional MariaDB guards land.
