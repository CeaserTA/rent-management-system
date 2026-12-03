CREATE TABLE plans (
  id VARCHAR(16) PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  description VARCHAR(240) NOT NULL,
  unit_limit INT UNSIGNED NULL CHECK (unit_limit IS NULL OR unit_limit > 0),
  price_monthly DECIMAL(19,4) NULL CHECK (price_monthly IS NULL OR price_monthly >= 0),
  price_yearly DECIMAL(19,4) NULL CHECK (price_yearly IS NULL OR price_yearly >= 0),
  currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL REFERENCES currencies(code),
  is_active BOOLEAN NOT NULL DEFAULT TRUE CHECK (is_active IN (0,1)),
  is_featured BOOLEAN NOT NULL DEFAULT FALSE CHECK (is_featured IN (0,1)),
  is_contact_only BOOLEAN NOT NULL DEFAULT FALSE CHECK (is_contact_only IN (0,1)),
  sort_order INT UNSIGNED NOT NULL UNIQUE,
  CHECK (is_contact_only OR (price_monthly IS NOT NULL AND price_yearly IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO plans (id,name,description,unit_limit,price_monthly,price_yearly,currency,is_contact_only,sort_order) VALUES
  ('starter','Starter','For a smaller rental portfolio.',30,90000,900000,'UGX',FALSE,10),
  ('growth','Growth','For a growing rental portfolio.',70,180000,1800000,'UGX',FALSE,20),
  ('portfolio','Portfolio','For a larger rental portfolio.',120,270000,2700000,'UGX',FALSE,30),
  ('enterprise','Enterprise','Discuss your portfolio with our team.',NULL,NULL,NULL,'UGX',TRUE,40);

CREATE TABLE billing_settings (
  singleton BOOLEAN PRIMARY KEY CHECK (singleton = TRUE),
  upgrade_warning_threshold_percent TINYINT UNSIGNED NOT NULL CHECK (upgrade_warning_threshold_percent BETWEEN 1 AND 100),
  trial_days SMALLINT UNSIGNED NOT NULL CHECK (trial_days > 0),
  past_due_grace_days SMALLINT UNSIGNED NOT NULL
) ENGINE=InnoDB;
INSERT INTO billing_settings VALUES (TRUE,90,14,7);

-- Legacy writers can continue during the expansion. Final required fields are a
-- post-cutover constraint once every writer and account uses the new contract.
ALTER TABLE account_subscriptions
  DROP CONSTRAINT account_sub_plan_check,
  ADD CONSTRAINT account_subscription_plan_fk FOREIGN KEY (plan_id) REFERENCES plans(id),
  ADD COLUMN billing_interval ENUM('monthly','yearly') NULL,
  ADD COLUMN price_at_signup DECIMAL(19,4) NULL CHECK (price_at_signup IS NULL OR price_at_signup >= 0),
  ADD COLUMN snapshot_currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NULL REFERENCES currencies(code),
  ADD COLUMN status ENUM('trial','active','past_due','cancelled') NULL,
  ADD COLUMN current_period_end DATETIME(6) NULL,
  ADD COLUMN unit_limit_override INT UNSIGNED NULL CHECK (unit_limit_override IS NULL OR unit_limit_override > 0),
  ADD COLUMN is_test_backfill BOOLEAN NOT NULL DEFAULT FALSE CHECK (is_test_backfill IN (0,1));
