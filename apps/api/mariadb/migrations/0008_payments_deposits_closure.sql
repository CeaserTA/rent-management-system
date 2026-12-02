-- MariaDB schema port of PostgreSQL 0012_payments_deposits_closure.
-- Adds cash payment recording, funds, advance reservations, allocations,
-- refunds, financial correction requests, deposit entries, receipts,
-- provider callback contracts, projections, and immutability/balance guards.

ALTER TABLE membership_grants
  DROP CONSTRAINT grants_permission_check,
  ADD CONSTRAINT grants_permission_check CHECK (permission_code IN (
    'files.read','files.upload','files.identity','audit.read','foundation.read',
    'ownership.read','ownership.manage','properties.read','properties.manage','ownership.activate',
    'tenants.read','tenants.manage','tenants.identity','tenants.verify','tenants.invite',
    'leases.read','leases.manage','leases.activate','leases.documents','moveouts.manage',
    'invoices.read','invoices.generate','invoices.manage','invoices.correct',
    'payments.read','payments.record','payments.refund','deposits.read','deposits.record','deposits.refund','moveouts.close'
  ));

CREATE TABLE payment_counters (
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  next_number BIGINT NOT NULL DEFAULT 1,
  PRIMARY KEY (account_id),
  CONSTRAINT payment_counters_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id),
  CONSTRAINT payment_counters_next_check CHECK (next_number > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE payments (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  tenant_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  lease_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  property_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  amount_received DECIMAL(20,4) NOT NULL,
  currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  received_at DATETIME(6) NOT NULL,
  method VARCHAR(16) NOT NULL,
  receipt_number VARCHAR(60) NOT NULL,
  reference VARCHAR(150) NULL,
  provider_event_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  state VARCHAR(16) NOT NULL DEFAULT 'posted',
  notes VARCHAR(1000) NOT NULL DEFAULT '',
  recorded_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  version INT NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY payments_account_id (account_id,id),
  UNIQUE KEY payments_receipt_number (account_id,receipt_number),
  UNIQUE KEY payments_account_currency (account_id,id,currency),
  KEY payment_scope (account_id,lease_id,tenant_id,state,id),
  CONSTRAINT payments_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id),
  CONSTRAINT payments_currency_fk FOREIGN KEY (currency) REFERENCES currencies(code),
  CONSTRAINT payments_recorded_by_fk FOREIGN KEY (recorded_by) REFERENCES users(id),
  CONSTRAINT payments_tenant_fk FOREIGN KEY (account_id,tenant_id) REFERENCES tenants(account_id,id),
  CONSTRAINT payments_lease_fk FOREIGN KEY (account_id,lease_id,currency) REFERENCES leases(account_id,id,currency),
  CONSTRAINT payments_property_fk FOREIGN KEY (account_id,property_id,currency) REFERENCES properties(account_id,id,currency),
  CONSTRAINT payments_amount_check CHECK (amount_received > 0),
  CONSTRAINT payments_method_check CHECK (method IN ('cash')),
  CONSTRAINT payments_state_check CHECK (state IN ('posted','reversed')),
  CONSTRAINT payments_version_check CHECK (version > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE payment_funds (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  payment_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  tenant_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  property_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  purpose VARCHAR(16) NOT NULL,
  original_amount DECIMAL(20,4) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY payment_funds_account_id (account_id,id),
  UNIQUE KEY payment_funds_account_currency (account_id,id,currency),
  KEY payment_fund_scope (account_id,payment_id,purpose,id),
  CONSTRAINT payment_funds_payment_fk FOREIGN KEY (account_id,payment_id,currency) REFERENCES payments(account_id,id,currency),
  CONSTRAINT payment_funds_tenant_fk FOREIGN KEY (account_id,tenant_id) REFERENCES tenants(account_id,id),
  CONSTRAINT payment_funds_property_fk FOREIGN KEY (account_id,property_id,currency) REFERENCES properties(account_id,id,currency),
  CONSTRAINT payment_funds_purpose_check CHECK (purpose IN ('ordinary','advance')),
  CONSTRAINT payment_funds_amount_check CHECK (original_amount > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE advance_period_reservations (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  fund_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  lease_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  period_start DATE NOT NULL,
  end_exclusive DATE NOT NULL,
  reserved_amount DECIMAL(20,4) NOT NULL,
  state VARCHAR(16) NOT NULL DEFAULT 'active',
  release_authorization_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY advance_res_account_id (account_id,id),
  CONSTRAINT advance_res_fund_fk FOREIGN KEY (account_id,fund_id) REFERENCES payment_funds(account_id,id),
  CONSTRAINT advance_res_lease_fk FOREIGN KEY (account_id,lease_id) REFERENCES leases(account_id,id),
  CONSTRAINT advance_res_amount_check CHECK (reserved_amount > 0),
  CONSTRAINT advance_res_state_check CHECK (state IN ('active','consumed','released')),
  CONSTRAINT advance_res_dates_check CHECK (end_exclusive > period_start)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE payment_allocations (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  fund_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  invoice_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  invoice_line_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  reservation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  amount DECIMAL(20,4) NOT NULL,
  direction SMALLINT NOT NULL,
  allocated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  recognition_date DATE NOT NULL,
  override_reason VARCHAR(1000) NULL,
  authorization_request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  reversal_of_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY payment_alloc_account_id (account_id,id),
  UNIQUE KEY payment_alloc_reversal (account_id,reversal_of_id),
  KEY payment_allocation_scope (account_id,invoice_id,invoice_line_id,fund_id),
  CONSTRAINT payment_alloc_fund_fk FOREIGN KEY (account_id,fund_id) REFERENCES payment_funds(account_id,id),
  CONSTRAINT payment_alloc_line_fk FOREIGN KEY (account_id,invoice_id,invoice_line_id) REFERENCES invoice_lines(account_id,invoice_id,id),
  CONSTRAINT payment_alloc_res_fk FOREIGN KEY (account_id,reservation_id) REFERENCES advance_period_reservations(account_id,id),
  CONSTRAINT payment_alloc_rev_fk FOREIGN KEY (account_id,reversal_of_id) REFERENCES payment_allocations(account_id,id),
  CONSTRAINT payment_alloc_amount_check CHECK (amount > 0),
  CONSTRAINT payment_alloc_direction_check CHECK (direction IN (1,-1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE payment_refunds (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  fund_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  amount DECIMAL(20,4) NOT NULL,
  currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  refunded_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  method VARCHAR(16) NOT NULL DEFAULT 'cash',
  reference VARCHAR(150) NULL,
  reason VARCHAR(1000) NOT NULL,
  authorization_request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  reversal_of_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  evidence_file_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  state VARCHAR(16) NOT NULL DEFAULT 'posted',
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY payment_refunds_account_id (account_id,id),
  UNIQUE KEY payment_refunds_reversal (account_id,reversal_of_id),
  CONSTRAINT payment_refunds_fund_fk FOREIGN KEY (account_id,fund_id,currency) REFERENCES payment_funds(account_id,id,currency),
  CONSTRAINT payment_refunds_rev_fk FOREIGN KEY (account_id,reversal_of_id) REFERENCES payment_refunds(account_id,id),
  CONSTRAINT payment_refunds_file_fk FOREIGN KEY (account_id,evidence_file_id) REFERENCES files(account_id,id),
  CONSTRAINT payment_refunds_amount_check CHECK (amount > 0),
  CONSTRAINT payment_refunds_method_check CHECK (method IN ('cash')),
  CONSTRAINT payment_refunds_reason_check CHECK (CHAR_LENGTH(TRIM(reason)) >= 3),
  CONSTRAINT payment_refunds_state_check CHECK (state IN ('posted','reversed'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE financial_correction_requests (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  target_kind VARCHAR(24) NOT NULL,
  target_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  action_kind VARCHAR(24) NOT NULL,
  reason VARCHAR(1000) NOT NULL,
  expected_version INT NOT NULL,
  payload JSON NOT NULL DEFAULT '{}',
  requested_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  requested_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  state VARCHAR(16) NOT NULL DEFAULT 'pending',
  approved_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  approved_at DATETIME(6) NULL,
  decision_reason VARCHAR(1000) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY fin_corr_account_id (account_id,id),
  CONSTRAINT fin_corr_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id),
  CONSTRAINT fin_corr_requester_fk FOREIGN KEY (requested_by) REFERENCES users(id),
  CONSTRAINT fin_corr_approver_fk FOREIGN KEY (approved_by) REFERENCES users(id),
  CONSTRAINT fin_corr_target_check CHECK (target_kind IN ('payment','refund','deposit','write_off')),
  CONSTRAINT fin_corr_action_check CHECK (action_kind IN ('reversal','refund','write_off','override')),
  CONSTRAINT fin_corr_reason_check CHECK (CHAR_LENGTH(TRIM(reason)) >= 3),
  CONSTRAINT fin_corr_version_check CHECK (expected_version > 0),
  CONSTRAINT fin_corr_state_check CHECK (state IN ('pending','applied','rejected'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE deposit_entries (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  deposit_account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  type VARCHAR(24) NOT NULL,
  amount DECIMAL(20,4) NOT NULL,
  direction SMALLINT NOT NULL,
  effective_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  receipt_method VARCHAR(16) NULL,
  reference VARCHAR(150) NULL,
  reason VARCHAR(1000) NOT NULL DEFAULT '',
  authorization_request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  move_out_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  transfer_pair_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  reversal_of_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  evidence_file_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY deposit_entries_account_id (account_id,id),
  UNIQUE KEY deposit_entries_reversal (account_id,reversal_of_id),
  KEY deposit_entry_scope (account_id,deposit_account_id,type,effective_at),
  CONSTRAINT deposit_entries_account_fk FOREIGN KEY (account_id,deposit_account_id) REFERENCES deposit_accounts(account_id,id),
  CONSTRAINT deposit_entries_moveout_fk FOREIGN KEY (account_id,move_out_id) REFERENCES move_outs(account_id,id),
  CONSTRAINT deposit_entries_pair_fk FOREIGN KEY (account_id,transfer_pair_id) REFERENCES deposit_entries(account_id,id),
  CONSTRAINT deposit_entries_rev_fk FOREIGN KEY (account_id,reversal_of_id) REFERENCES deposit_entries(account_id,id),
  CONSTRAINT deposit_entries_file_fk FOREIGN KEY (account_id,evidence_file_id) REFERENCES files(account_id,id),
  CONSTRAINT deposit_entries_type_check CHECK (type IN ('receipt','deduction','refund','transfer_in','transfer_out')),
  CONSTRAINT deposit_entries_amount_check CHECK (amount > 0),
  CONSTRAINT deposit_entries_direction_check CHECK (
    (type IN ('receipt','transfer_in') AND direction = 1)
    OR (type IN ('deduction','refund','transfer_out') AND direction = -1)
  ),
  CONSTRAINT deposit_entries_method_check CHECK (receipt_method IS NULL OR receipt_method IN ('cash'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE receipts (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  receipt_number VARCHAR(60) NOT NULL,
  payment_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  deposit_entry_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  snapshot JSON NOT NULL,
  issued_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY receipts_account_id (account_id,id),
  UNIQUE KEY receipts_number (account_id,receipt_number),
  UNIQUE KEY receipts_payment (account_id,payment_id),
  UNIQUE KEY receipts_deposit_entry (account_id,deposit_entry_id),
  CONSTRAINT receipts_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id),
  CONSTRAINT receipts_payment_fk FOREIGN KEY (account_id,payment_id) REFERENCES payments(account_id,id),
  CONSTRAINT receipts_deposit_fk FOREIGN KEY (account_id,deposit_entry_id) REFERENCES deposit_entries(account_id,id),
  CONSTRAINT receipts_snapshot_check CHECK (JSON_TYPE(snapshot) = 'OBJECT'),
  CONSTRAINT receipts_target_check CHECK (
    (payment_id IS NOT NULL AND deposit_entry_id IS NULL)
    OR (payment_id IS NULL AND deposit_entry_id IS NOT NULL)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE provider_configs (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  provider_code VARCHAR(50) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  config JSON NOT NULL DEFAULT '{}',
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  version INT NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY provider_configs_account_id (account_id,id),
  UNIQUE KEY provider_configs_code (account_id,provider_code),
  CONSTRAINT provider_configs_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE provider_events (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  provider_config_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  event_reference VARCHAR(150) NOT NULL,
  transaction_reference VARCHAR(150) NOT NULL,
  verification_state VARCHAR(24) NOT NULL,
  payload_hash VARCHAR(128) NOT NULL,
  amount DECIMAL(20,4) NULL,
  currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NULL,
  payment_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  received_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  processed_at DATETIME(6) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY provider_events_account_id (account_id,id),
  UNIQUE KEY provider_events_event_ref (account_id,provider_config_id,event_reference),
  UNIQUE KEY provider_events_tx_ref (account_id,provider_config_id,transaction_reference),
  CONSTRAINT provider_events_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id),
  CONSTRAINT provider_events_config_fk FOREIGN KEY (account_id,provider_config_id) REFERENCES provider_configs(account_id,id),
  CONSTRAINT provider_events_state_check CHECK (verification_state IN ('verified','duplicate','rejected'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE OR REPLACE VIEW deposit_balance_projection AS
SELECT
  da.account_id,
  da.id AS deposit_account_id,
  da.lease_id,
  da.currency,
  da.initial_expected_amount,
  CAST(COALESCE(SUM(CASE WHEN e.type = 'receipt' THEN e.amount ELSE 0 END), 0) AS DECIMAL(20,4)) AS net_received,
  CAST(COALESCE(SUM(CASE WHEN e.type = 'deduction' THEN e.amount ELSE 0 END), 0) AS DECIMAL(20,4)) AS net_deducted,
  CAST(COALESCE(SUM(CASE WHEN e.type = 'refund' THEN e.amount ELSE 0 END), 0) AS DECIMAL(20,4)) AS net_refunded,
  CAST(COALESCE(SUM(CASE WHEN e.type = 'transfer_in' THEN e.amount ELSE 0 END), 0) AS DECIMAL(20,4)) AS net_transferred_in,
  CAST(COALESCE(SUM(CASE WHEN e.type = 'transfer_out' THEN e.amount ELSE 0 END), 0) AS DECIMAL(20,4)) AS net_transferred_out,
  CAST(COALESCE(SUM(e.direction * e.amount), 0) AS DECIMAL(20,4)) AS held_balance,
  CAST(GREATEST(0, da.initial_expected_amount - COALESCE(SUM(CASE WHEN e.type IN ('receipt','transfer_in') THEN e.amount ELSE 0 END), 0)) AS DECIMAL(20,4)) AS expected_outstanding
FROM deposit_accounts da
LEFT JOIN deposit_entries e
  ON e.account_id = da.account_id AND e.deposit_account_id = da.id
GROUP BY da.account_id, da.id, da.lease_id, da.currency, da.initial_expected_amount;

CREATE OR REPLACE VIEW invoice_balance_projection AS
SELECT
  i.account_id,
  i.id AS invoice_id,
  CAST(COALESCE(b.net_charges, 0) AS DECIMAL(20,4)) AS net_charges,
  CAST(COALESCE(al.net_allocated, 0) AS DECIMAL(20,4)) AS net_allocated,
  CAST(GREATEST(0, COALESCE(b.net_charges, 0) - COALESCE(al.net_allocated, 0)) AS DECIMAL(20,4)) AS balance,
  CAST(GREATEST(0, COALESCE(b.unpaid_rent, 0) - COALESCE(al.rent_allocated, 0)) AS DECIMAL(20,4)) AS unpaid_rent,
  CAST(GREATEST(0, COALESCE(b.other_charges, 0) - COALESCE(al.other_allocated, 0)) AS DECIMAL(20,4)) AS other_charges,
  CAST(GREATEST(0, COALESCE(b.late_fees, 0) - COALESCE(al.fee_allocated, 0)) AS DECIMAL(20,4)) AS late_fees
FROM rent_invoices i
LEFT JOIN (
  SELECT
    l.account_id,
    l.invoice_id,
    SUM(l.amount + COALESCE(a.adjusted, 0)) AS net_charges,
    SUM(CASE WHEN l.component = 'rent' THEN l.amount + COALESCE(a.adjusted, 0) ELSE 0 END) AS unpaid_rent,
    SUM(CASE WHEN l.component = 'additional_charge' THEN l.amount + COALESCE(a.adjusted, 0) ELSE 0 END) AS other_charges,
    SUM(CASE WHEN l.component = 'late_fee' THEN l.amount + COALESCE(a.adjusted, 0) ELSE 0 END) AS late_fees
  FROM invoice_lines l
  LEFT JOIN (
    SELECT account_id, line_id, SUM(signed_amount) AS adjusted
    FROM invoice_adjustments
    GROUP BY account_id, line_id
  ) a ON a.account_id = l.account_id AND a.line_id = l.id
  GROUP BY l.account_id, l.invoice_id
) b ON b.account_id = i.account_id AND b.invoice_id = i.id
LEFT JOIN (
  SELECT
    pa.account_id,
    pa.invoice_id,
    SUM(pa.direction * pa.amount) AS net_allocated,
    SUM(CASE WHEN il.component = 'rent' THEN pa.direction * pa.amount ELSE 0 END) AS rent_allocated,
    SUM(CASE WHEN il.component = 'additional_charge' THEN pa.direction * pa.amount ELSE 0 END) AS other_allocated,
    SUM(CASE WHEN il.component = 'late_fee' THEN pa.direction * pa.amount ELSE 0 END) AS fee_allocated
  FROM payment_allocations pa
  JOIN invoice_lines il ON il.account_id = pa.account_id AND il.id = pa.invoice_line_id
  GROUP BY pa.account_id, pa.invoice_id
) al ON al.account_id = i.account_id AND al.invoice_id = i.id;

CREATE TRIGGER receipts_no_update BEFORE UPDATE ON receipts FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable financial history';
CREATE TRIGGER receipts_no_delete BEFORE DELETE ON receipts FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable financial history';
CREATE TRIGGER payment_allocations_no_update BEFORE UPDATE ON payment_allocations FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable financial history';
CREATE TRIGGER payment_allocations_no_delete BEFORE DELETE ON payment_allocations FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable financial history';
CREATE TRIGGER payment_funds_no_update BEFORE UPDATE ON payment_funds FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable financial history';
CREATE TRIGGER payment_funds_no_delete BEFORE DELETE ON payment_funds FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable financial history';
CREATE TRIGGER deposit_entries_no_update BEFORE UPDATE ON deposit_entries FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable financial history';
CREATE TRIGGER deposit_entries_no_delete BEFORE DELETE ON deposit_entries FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable financial history';

CREATE TRIGGER deposit_entry_balance_guard BEFORE INSERT ON deposit_entries FOR EACH ROW
BEGIN
  DECLARE lock_id CHAR(36);
  DECLARE held DECIMAL(20,4);
  SELECT id INTO lock_id FROM deposit_accounts
    WHERE account_id = NEW.account_id AND id = NEW.deposit_account_id FOR UPDATE;
  SELECT COALESCE(SUM(direction * amount), 0) + (NEW.direction * NEW.amount) INTO held
    FROM deposit_entries
    WHERE account_id = NEW.account_id AND deposit_account_id = NEW.deposit_account_id;
  IF held < 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'deposit held balance cannot be negative';
  END IF;
END;
