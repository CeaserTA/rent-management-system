-- MariaDB schema port of PostgreSQL 0024_public_signup_pricing and
-- 0025_configurable_plan_features_trials (CR-009 and CR-010).

CREATE TABLE public_signup_requests (
  key_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  request_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (key_hash),
  CONSTRAINT public_signup_user_fk FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT public_signup_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TRIGGER public_signup_requests_no_update BEFORE UPDATE ON public_signup_requests FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable signup history';
CREATE TRIGGER public_signup_requests_no_delete BEFORE DELETE ON public_signup_requests FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable signup history';

CREATE TABLE platform_pricing_catalog (
  singleton BOOLEAN NOT NULL DEFAULT TRUE,
  version INT NOT NULL DEFAULT 1,
  currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  expiry_mode VARCHAR(16) NOT NULL DEFAULT 'read_only',
  plans JSON NOT NULL,
  updated_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (singleton),
  CONSTRAINT pricing_catalog_singleton_check CHECK (singleton = TRUE),
  CONSTRAINT pricing_catalog_version_check CHECK (version > 0),
  CONSTRAINT pricing_catalog_currency_fk FOREIGN KEY (currency) REFERENCES currencies(code),
  CONSTRAINT pricing_catalog_expiry_check CHECK (expiry_mode IN ('read_only','blocked','notice')),
  CONSTRAINT pricing_catalog_plans_check CHECK (JSON_TYPE(plans) = 'ARRAY' AND JSON_LENGTH(plans) = 3),
  CONSTRAINT pricing_catalog_updater_fk FOREIGN KEY (updated_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO platform_pricing_catalog (singleton, version, currency, expiry_mode, plans) VALUES (
  TRUE,
  1,
  'UGX',
  'read_only',
  '[
    {
      "id":"starter",
      "name":"Starter",
      "description":"Your rental essentials, with a one-month free trial.",
      "monthly":null,
      "annually":null,
      "features":[],
      "published":true,
      "trialMonths":1,
      "ctaLabel":"Try free",
      "capabilities":[
        {"key":"buildings","label":"Building and unit records"},
        {"key":"tenants","label":"Tenant contacts and documents"},
        {"key":"leases","label":"Lease management"},
        {"key":"invoices","label":"Rent invoices and outstanding balances"},
        {"key":"cash_records","label":"Cash payments and PDF receipts"},
        {"key":"deposits","label":"Deposit records"},
        {"key":"expenses","label":"Expense records"},
        {"key":"dashboard","label":"Dashboard and occupancy overview"},
        {"key":"support","label":"In-app support"}
      ]
    },
    {
      "id":"growth",
      "name":"Growth",
      "description":"",
      "monthly":null,
      "annually":null,
      "features":[],
      "published":false,
      "trialMonths":0,
      "ctaLabel":"Start a Starter trial",
      "capabilities":[
        {"key":"buildings","label":"Building and unit records"},
        {"key":"tenants","label":"Tenant contacts and documents"},
        {"key":"leases","label":"Lease management"},
        {"key":"invoices","label":"Rent invoices and outstanding balances"},
        {"key":"cash_records","label":"Cash payments and PDF receipts"},
        {"key":"deposits","label":"Deposit records"},
        {"key":"expenses","label":"Expense records"},
        {"key":"dashboard","label":"Dashboard and occupancy overview"},
        {"key":"support","label":"In-app support"},
        {"key":"team","label":"Accountant and assistant access"},
        {"key":"approvals","label":"Staff approval workflows"},
        {"key":"tenant_portal","label":"Tenant portal access"},
        {"key":"reminders","label":"Rent reminders"},
        {"key":"reports","label":"Detailed financial and building reports"},
        {"key":"exports","label":"CSV and PDF report exports"}
      ]
    },
    {
      "id":"portfolio",
      "name":"Portfolio",
      "description":"",
      "monthly":null,
      "annually":null,
      "features":[],
      "published":false,
      "trialMonths":0,
      "ctaLabel":"Start a Starter trial",
      "capabilities":[
        {"key":"buildings","label":"Building and unit records"},
        {"key":"tenants","label":"Tenant contacts and documents"},
        {"key":"leases","label":"Lease management"},
        {"key":"invoices","label":"Rent invoices and outstanding balances"},
        {"key":"cash_records","label":"Cash payments and PDF receipts"},
        {"key":"deposits","label":"Deposit records"},
        {"key":"expenses","label":"Expense records"},
        {"key":"dashboard","label":"Dashboard and occupancy overview"},
        {"key":"support","label":"In-app support"},
        {"key":"team","label":"Accountant and assistant access"},
        {"key":"approvals","label":"Staff approval workflows"},
        {"key":"tenant_portal","label":"Tenant portal access"},
        {"key":"reminders","label":"Rent reminders"},
        {"key":"reports","label":"Detailed financial and building reports"},
        {"key":"exports","label":"CSV and PDF report exports"},
        {"key":"joint_ownership","label":"Joint ownership and share history"},
        {"key":"coowner_access","label":"Controlled co-owner access"},
        {"key":"ownership_reports","label":"Income and expenses by ownership share"},
        {"key":"accounting_tax","label":"Accounting and tax summaries"},
        {"key":"report_snapshots","label":"Saved issued report snapshots"},
        {"key":"audit","label":"Detailed activity and audit history"}
      ]
    }
  ]'
);

CREATE TABLE account_subscriptions (
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  plan_id VARCHAR(16) NOT NULL,
  access_kind VARCHAR(16) NOT NULL,
  starts_at DATETIME(6) NOT NULL,
  ends_at DATETIME(6) NOT NULL,
  version INT NOT NULL DEFAULT 1,
  assigned_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (account_id),
  CONSTRAINT account_sub_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id),
  CONSTRAINT account_sub_assigned_fk FOREIGN KEY (assigned_by) REFERENCES users(id),
  CONSTRAINT account_sub_plan_check CHECK (plan_id IN ('starter','growth','portfolio')),
  CONSTRAINT account_sub_kind_check CHECK (access_kind IN ('trial','active')),
  CONSTRAINT account_sub_window_check CHECK (ends_at > starts_at),
  CONSTRAINT account_sub_version_check CHECK (version > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE account_subscription_events (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  plan_id VARCHAR(16) NOT NULL,
  access_kind VARCHAR(16) NOT NULL,
  starts_at DATETIME(6) NOT NULL,
  ends_at DATETIME(6) NOT NULL,
  actor_user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  reason VARCHAR(500) NOT NULL,
  request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  KEY account_sub_events_scope (account_id,created_at,id),
  CONSTRAINT account_sub_events_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id),
  CONSTRAINT account_sub_events_actor_fk FOREIGN KEY (actor_user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TRIGGER account_sub_events_no_update BEFORE UPDATE ON account_subscription_events FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable subscription history';
CREATE TRIGGER account_sub_events_no_delete BEFORE DELETE ON account_subscription_events FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable subscription history';
