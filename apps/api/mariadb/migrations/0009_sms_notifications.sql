-- MariaDB schema port of PostgreSQL 0013_sms_notifications and 0014_pluggable_sms_providers.

CREATE TABLE sms_configs (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  provider_driver VARCHAR(60) NOT NULL DEFAULT 'mock',
  sender_id VARCHAR(20) NULL,
  api_endpoint VARCHAR(500) NULL,
  api_key_hash VARCHAR(255) NULL,
  test_allowlist JSON NOT NULL DEFAULT '[]',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  version INT NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY sms_configs_account (account_id),
  CONSTRAINT sms_configs_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id) ON DELETE RESTRICT,
  CONSTRAINT sms_configs_driver_check CHECK (CHAR_LENGTH(TRIM(provider_driver)) > 0 AND CHAR_LENGTH(provider_driver) <= 60),
  CONSTRAINT sms_configs_allowlist_check CHECK (JSON_TYPE(test_allowlist) = 'ARRAY'),
  CONSTRAINT sms_configs_version_check CHECK (version > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE notifications (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  tenant_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  lease_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  invoice_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  payment_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  channel VARCHAR(16) NOT NULL DEFAULT 'sms',
  event_type VARCHAR(40) NOT NULL,
  recipient_phone VARCHAR(32) NOT NULL,
  message_body TEXT NOT NULL,
  schedule_key VARCHAR(160) NULL,
  scheduled_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  status VARCHAR(16) NOT NULL DEFAULT 'queued',
  suppress_reason VARCHAR(255) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY notifications_account_id (account_id,id),
  UNIQUE KEY notifications_schedule_key (account_id,schedule_key),
  KEY notifications_scope (account_id,status,scheduled_at),
  CONSTRAINT notifications_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id) ON DELETE RESTRICT,
  CONSTRAINT notifications_tenant_fk FOREIGN KEY (account_id,tenant_id) REFERENCES tenants(account_id,id) ON DELETE RESTRICT,
  CONSTRAINT notifications_lease_fk FOREIGN KEY (account_id,lease_id) REFERENCES leases(account_id,id) ON DELETE RESTRICT,
  CONSTRAINT notifications_invoice_fk FOREIGN KEY (account_id,invoice_id) REFERENCES rent_invoices(account_id,id) ON DELETE RESTRICT,
  CONSTRAINT notifications_payment_fk FOREIGN KEY (account_id,payment_id) REFERENCES payments(account_id,id) ON DELETE RESTRICT,
  CONSTRAINT notifications_channel_check CHECK (channel IN ('sms','email')),
  CONSTRAINT notifications_event_check CHECK (event_type IN (
    'upcoming_rent_reminder','due_date_reminder','grace_period_notice',
    'overdue_notice','late_fee_notice','payment_receipt','manual_notice'
  )),
  CONSTRAINT notifications_status_check CHECK (status IN ('queued','sent','delivered','failed','suppressed'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE notification_attempts (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  notification_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  attempt_number INT NOT NULL DEFAULT 1,
  channel VARCHAR(16) NOT NULL DEFAULT 'sms',
  recipient VARCHAR(64) NOT NULL,
  provider_driver VARCHAR(60) NOT NULL,
  provider_reference VARCHAR(160) NULL,
  status VARCHAR(16) NOT NULL,
  error_code VARCHAR(80) NULL,
  error_message VARCHAR(500) NULL,
  sent_at DATETIME(6) NULL,
  delivered_at DATETIME(6) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  KEY notification_attempts_scope (account_id,notification_id,attempt_number),
  CONSTRAINT notification_attempts_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id) ON DELETE RESTRICT,
  CONSTRAINT notification_attempts_notification_fk FOREIGN KEY (account_id,notification_id) REFERENCES notifications(account_id,id) ON DELETE RESTRICT,
  CONSTRAINT notification_attempts_status_check CHECK (status IN ('pending','sent','delivered','failed','undelivered')),
  CONSTRAINT notification_attempts_number_check CHECK (attempt_number > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
