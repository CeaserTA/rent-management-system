-- Parking management: optional default monthly parking rate on buildings,
-- count-based parking slot bookings, and immutable parking payment receipts.

ALTER TABLE properties
  ADD COLUMN default_parking_rate DECIMAL(19,4) NULL CHECK (default_parking_rate IS NULL OR default_parking_rate >= 0);

CREATE TABLE parking_bookings (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  property_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  tenant_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  slots_booked INT UNSIGNED NOT NULL CHECK (slots_booked >= 1),
  rate_per_slot DECIMAL(19,4) NOT NULL CHECK (rate_per_slot >= 0),
  monthly_total DECIMAL(19,4) NOT NULL CHECK (monthly_total >= 0),
  currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NULL,
  status ENUM('active','ended','cancelled') NOT NULL DEFAULT 'active',
  booked_by ENUM('landlord','tenant') NOT NULL DEFAULT 'landlord',
  booked_by_user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  remarks VARCHAR(500) NULL,
  version INT NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  KEY parking_bookings_account_status (account_id, status, created_at),
  KEY parking_bookings_property_status (account_id, property_id, status),
  KEY parking_bookings_tenant (account_id, tenant_id, status),
  CONSTRAINT parking_bookings_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id),
  CONSTRAINT parking_bookings_property_fk FOREIGN KEY (account_id, property_id) REFERENCES properties(account_id, id),
  CONSTRAINT parking_bookings_tenant_fk FOREIGN KEY (account_id, tenant_id) REFERENCES tenants(account_id, id),
  CONSTRAINT parking_bookings_currency_fk FOREIGN KEY (currency) REFERENCES currencies(code),
  CONSTRAINT parking_bookings_dates_check CHECK (end_date IS NULL OR end_date >= start_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE parking_payments (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  booking_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  property_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  tenant_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  amount DECIMAL(19,4) NOT NULL CHECK (amount > 0),
  currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  payment_date DATE NOT NULL,
  period_label VARCHAR(40) NOT NULL,
  payment_method ENUM('cash','bank_transfer','mobile_money') NOT NULL DEFAULT 'cash',
  reference VARCHAR(120) NULL,
  receipt_number VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  remarks VARCHAR(500) NULL,
  recorded_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY parking_payment_receipt_unique (account_id, receipt_number),
  KEY parking_payments_booking (account_id, booking_id, payment_date),
  KEY parking_payments_tenant (account_id, tenant_id, payment_date),
  CONSTRAINT parking_payments_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id),
  CONSTRAINT parking_payments_booking_fk FOREIGN KEY (booking_id) REFERENCES parking_bookings(id),
  CONSTRAINT parking_payments_currency_fk FOREIGN KEY (currency) REFERENCES currencies(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TRIGGER parking_payments_no_update BEFORE UPDATE ON parking_payments FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='immutable parking payment history';
CREATE TRIGGER parking_payments_no_delete BEFORE DELETE ON parking_payments FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='immutable parking payment history';
