-- MariaDB 10.6 port of PostgreSQL 0005_properties_ownership and the later
-- property-shape/timezone amendments in 0006_property_timezone_validation and
-- 0018_buildings_tenant_onboarding. PostgreSQL exclusion constraints are
-- implemented with parent-row serialization and overlap-checking triggers.

ALTER TABLE membership_grants
  DROP CONSTRAINT grants_permission_check,
  ADD CONSTRAINT grants_permission_check CHECK (permission_code IN (
    'files.read','files.upload','files.identity','audit.read','foundation.read',
    'ownership.read','ownership.manage','properties.read','properties.manage','ownership.activate'
  ));

CREATE TABLE properties (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  name VARCHAR(200) NOT NULL,
  property_type VARCHAR(32) NOT NULL,
  address_line1 VARCHAR(255) NOT NULL,
  city VARCHAR(120) NOT NULL,
  district VARCHAR(120) NOT NULL DEFAULT '',
  country_code CHAR(2) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  timezone VARCHAR(100) NOT NULL,
  total_floors INT NULL,
  total_parking_slots INT NULL,
  state VARCHAR(16) NOT NULL DEFAULT 'draft',
  version INT NOT NULL DEFAULT 1,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id), UNIQUE KEY properties_account_id (account_id,id), UNIQUE KEY properties_id_currency (account_id,id,currency),
  KEY property_scope (account_id,state,id),
  CONSTRAINT properties_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id),
  CONSTRAINT properties_typed_parent_fk FOREIGN KEY (account_id,id) REFERENCES protected_resources(account_id,id),
  CONSTRAINT properties_currency_fk FOREIGN KEY (currency) REFERENCES currencies(code),
  CONSTRAINT properties_name_check CHECK (CHAR_LENGTH(TRIM(name)) > 0),
  CONSTRAINT properties_type_check CHECK (property_type IN ('apartment_building','single_family','commercial','compound','other')),
  CONSTRAINT properties_address_check CHECK (CHAR_LENGTH(TRIM(address_line1)) > 0),
  CONSTRAINT properties_country_check CHECK (country_code REGEXP '^[A-Z]{2}$'),
  CONSTRAINT properties_capacity_floors_check CHECK (total_floors IS NULL OR total_floors >= 1),
  CONSTRAINT properties_capacity_parking_check CHECK (total_parking_slots IS NULL OR total_parking_slots >= 0),
  CONSTRAINT properties_state_check CHECK (state IN ('draft','active','archived')),
  CONSTRAINT properties_version_check CHECK (version > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE ownership_arrangements (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  property_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  effective_from DATE NOT NULL,
  effective_to DATE NULL,
  state VARCHAR(16) NOT NULL DEFAULT 'draft',
  version INT NOT NULL DEFAULT 1,
  activated_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  activated_at DATETIME(6) NULL,
  PRIMARY KEY (id), UNIQUE KEY ownership_arrangements_account_id (account_id,id),
  KEY arrangement_property (account_id,property_id,effective_from),
  CONSTRAINT ownership_arrangements_property_fk FOREIGN KEY (account_id,property_id) REFERENCES properties(account_id,id),
  CONSTRAINT ownership_arrangements_activator_fk FOREIGN KEY (activated_by) REFERENCES users(id),
  CONSTRAINT ownership_arrangements_state_check CHECK (state IN ('draft','active','retired')),
  CONSTRAINT ownership_arrangements_effective_check CHECK (effective_to IS NULL OR effective_to > effective_from),
  CONSTRAINT ownership_arrangements_activation_check CHECK (state='draft' OR (activated_by IS NOT NULL AND activated_at IS NOT NULL)),
  CONSTRAINT ownership_arrangements_version_check CHECK (version > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE ownership_shares (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  arrangement_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  party_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  percentage DECIMAL(9,6) NOT NULL,
  PRIMARY KEY (id), UNIQUE KEY ownership_share_party (account_id,arrangement_id,party_id),
  KEY share_party (account_id,party_id,arrangement_id),
  CONSTRAINT ownership_shares_arrangement_fk FOREIGN KEY (account_id,arrangement_id) REFERENCES ownership_arrangements(account_id,id),
  CONSTRAINT ownership_shares_party_fk FOREIGN KEY (account_id,party_id) REFERENCES ownership_parties(account_id,id),
  CONSTRAINT ownership_shares_positive_check CHECK (percentage > 0 AND percentage <= 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE units (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  property_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  name VARCHAR(100) NOT NULL,
  normalized_name VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci AS (LOWER(TRIM(name))) PERSISTENT,
  floor_wing VARCHAR(100) NOT NULL DEFAULT '',
  bedrooms INT NULL,
  bathrooms DECIMAL(4,1) NULL,
  base_rent DECIMAL(20,4) NOT NULL,
  default_deposit DECIMAL(20,4) NOT NULL,
  currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  state VARCHAR(16) NOT NULL DEFAULT 'active',
  version INT NOT NULL DEFAULT 1,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id), UNIQUE KEY units_account_id (account_id,id), UNIQUE KEY units_account_id_property (account_id,id,property_id),
  UNIQUE KEY unit_normalized_name (account_id,property_id,normalized_name), KEY unit_scope (account_id,property_id,state,id),
  CONSTRAINT units_property_currency_fk FOREIGN KEY (account_id,property_id,currency) REFERENCES properties(account_id,id,currency),
  CONSTRAINT units_bedrooms_check CHECK (bedrooms IS NULL OR bedrooms >= 0),
  CONSTRAINT units_bathrooms_check CHECK (bathrooms IS NULL OR bathrooms BETWEEN 0 AND 999.9),
  CONSTRAINT units_base_rent_check CHECK (base_rent BETWEEN 0 AND 9999999999999999.9999),
  CONSTRAINT units_deposit_check CHECK (default_deposit BETWEEN 0 AND 9999999999999999.9999),
  CONSTRAINT units_state_check CHECK (state IN ('active','archived')),
  CONSTRAINT units_version_check CHECK (version > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE unit_reservations (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  property_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  unit_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  start_on DATE NOT NULL,
  end_exclusive DATE NOT NULL,
  expires_at DATETIME(6) NOT NULL,
  state VARCHAR(16) NOT NULL DEFAULT 'active',
  reason VARCHAR(500) NOT NULL,
  version INT NOT NULL DEFAULT 1,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  tenant_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  PRIMARY KEY (id), UNIQUE KEY reservations_account_id (account_id,id), UNIQUE KEY reservations_account_unit (account_id,id,unit_id),
  KEY reservation_unit (account_id,unit_id,state,expires_at),
  CONSTRAINT reservations_unit_fk FOREIGN KEY (account_id,unit_id,property_id) REFERENCES units(account_id,id,property_id),
  CONSTRAINT reservations_dates_check CHECK (end_exclusive > start_on),
  CONSTRAINT reservations_state_check CHECK (state IN ('active','cancelled','expired')),
  CONSTRAINT reservations_reason_check CHECK (CHAR_LENGTH(TRIM(reason)) >= 3),
  CONSTRAINT reservations_version_check CHECK (version > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE occupancy_blocks (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  unit_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  reservation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  start_on DATE NOT NULL,
  end_exclusive DATE NOT NULL,
  block_state VARCHAR(16) NOT NULL DEFAULT 'committed',
  PRIMARY KEY (id), UNIQUE KEY occupancy_reservation (account_id,reservation_id),
  KEY occupancy_unit_period (account_id,unit_id,block_state,start_on,end_exclusive),
  CONSTRAINT occupancy_reservation_fk FOREIGN KEY (account_id,reservation_id,unit_id) REFERENCES unit_reservations(account_id,id,unit_id),
  CONSTRAINT occupancy_unit_fk FOREIGN KEY (account_id,unit_id) REFERENCES units(account_id,id),
  CONSTRAINT occupancy_dates_check CHECK (end_exclusive > start_on),
  CONSTRAINT occupancy_state_check CHECK (block_state IN ('committed','cancelled'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Trigger-level range exclusions replace PostgreSQL's btree_gist EXCLUDE constraints.
-- Locking each account row serializes ownership and occupancy checks for that account.
CREATE TRIGGER property_write_guard_insert BEFORE INSERT ON properties FOR EACH ROW
BEGIN
  DECLARE typed_parent CHAR(36);
  IF NOT EXISTS (SELECT 1 FROM protected_resources r WHERE r.account_id=NEW.account_id AND r.id=NEW.id AND r.parent_kind='property') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='property requires typed parent';
  END IF;
  IF CONVERT_TZ(UTC_TIMESTAMP(6),'+00:00',NEW.timezone) IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='invalid or unavailable property timezone';
  END IF;
  IF NEW.state <> 'draft' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='create property as draft'; END IF;
END;

CREATE TRIGGER property_write_guard_update BEFORE UPDATE ON properties FOR EACH ROW
BEGIN
  DECLARE lock_id CHAR(36);
  SELECT id INTO lock_id FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
  IF NEW.id<>OLD.id OR NEW.account_id<>OLD.account_id THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='immutable property scope'; END IF;
  IF CONVERT_TZ(UTC_TIMESTAMP(6),'+00:00',NEW.timezone) IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='invalid or unavailable property timezone';
  END IF;
  IF (NEW.currency<>OLD.currency OR NEW.timezone<>OLD.timezone) AND
     (EXISTS(SELECT 1 FROM units WHERE account_id=OLD.account_id AND property_id=OLD.id) OR
      EXISTS(SELECT 1 FROM ownership_arrangements WHERE account_id=OLD.account_id AND property_id=OLD.id AND state<>'draft')) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='currency/timezone history cannot be reinterpreted';
  END IF;
  IF OLD.state='archived' AND NEW.state<>'archived' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='archival is final'; END IF;
  IF NEW.state='active' AND NOT EXISTS (
    SELECT 1 FROM ownership_arrangements a WHERE a.account_id=NEW.account_id AND a.property_id=NEW.id AND a.state IN('active','retired')
      AND a.effective_from<=DATE(CONVERT_TZ(UTC_TIMESTAMP(6),'+00:00',NEW.timezone))
      AND (a.effective_to IS NULL OR a.effective_to>DATE(CONVERT_TZ(UTC_TIMESTAMP(6),'+00:00',NEW.timezone)))
  ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='active property needs current ownership'; END IF;
  IF NEW.state='archived' AND EXISTS (
    SELECT 1 FROM unit_reservations WHERE account_id=NEW.account_id AND property_id=NEW.id AND state='active' AND expires_at>UTC_TIMESTAMP(6)
  ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='property has live reservations'; END IF;
END;

CREATE TRIGGER arrangement_write_guard_insert BEFORE INSERT ON ownership_arrangements FOR EACH ROW
BEGIN
  DECLARE lock_id CHAR(36);
  SELECT id INTO lock_id FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
  IF NEW.state<>'draft' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='ownership must be created as draft'; END IF;
END;

CREATE TRIGGER arrangement_write_guard_update BEFORE UPDATE ON ownership_arrangements FOR EACH ROW
BEGIN
  DECLARE lock_id CHAR(36);
  DECLARE local_today DATE;
  DECLARE total_share DECIMAL(20,6);
  DECLARE share_count INT;
  DECLARE operating_party CHAR(36);
  SELECT id INTO lock_id FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
  IF NEW.id<>OLD.id OR NEW.account_id<>OLD.account_id OR NEW.property_id<>OLD.property_id THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='immutable arrangement scope';
  END IF;
  IF OLD.state='active' THEN
    IF NEW.state<>'retired' OR NEW.effective_to IS NULL OR NEW.effective_to<=OLD.effective_from OR
       (OLD.effective_to IS NOT NULL AND NEW.effective_to>OLD.effective_to) OR
       NEW.effective_from<>OLD.effective_from OR NEW.activated_by<>OLD.activated_by OR NEW.activated_at<>OLD.activated_at THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='only prospective ownership closure is allowed';
    END IF;
    SELECT DATE(CONVERT_TZ(UTC_TIMESTAMP(6),'+00:00',p.timezone)) INTO local_today
      FROM properties p WHERE p.account_id=NEW.account_id AND p.id=NEW.property_id;
    IF NEW.effective_to<local_today OR NOT EXISTS (
      SELECT 1 FROM ownership_arrangements s WHERE s.account_id=NEW.account_id AND s.property_id=NEW.property_id
        AND s.id<>OLD.id AND s.state='draft' AND s.effective_from=NEW.effective_to
    ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='retirement requires a linked prospective successor'; END IF;
  ELSEIF OLD.state<>'draft' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='committed ownership is immutable';
  END IF;
  IF NEW.state='active' THEN
    SELECT landlord_party_id INTO operating_party FROM landlord_accounts WHERE id=NEW.account_id;
    SELECT COALESCE(SUM(percentage),0),COUNT(*) INTO total_share,share_count
      FROM ownership_shares WHERE account_id=NEW.account_id AND arrangement_id=NEW.id;
    IF total_share<>100 OR share_count=0 OR NOT EXISTS (
      SELECT 1 FROM ownership_shares WHERE account_id=NEW.account_id AND arrangement_id=NEW.id AND party_id=operating_party
    ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='positive ownership shares must total 100 and include operating landlord'; END IF;
    IF EXISTS (
      SELECT 1 FROM ownership_shares s JOIN ownership_parties p ON p.account_id=s.account_id AND p.id=s.party_id
      WHERE s.account_id=NEW.account_id AND s.arrangement_id=NEW.id AND p.state<>'active'
    ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='ownership share requires an active party'; END IF;
  ELSEIF NEW.state='retired' AND OLD.state='draft' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='ownership must be activated before retirement';
  END IF;
  IF NEW.state IN('active','retired') AND EXISTS (
    SELECT 1 FROM ownership_arrangements a WHERE a.account_id=NEW.account_id AND a.property_id=NEW.property_id
      AND a.id<>NEW.id AND a.state IN('active','retired')
      AND a.effective_from<COALESCE(NEW.effective_to,'9999-12-31')
      AND (a.effective_to IS NULL OR a.effective_to>NEW.effective_from)
  ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='ownership effective dates cannot overlap'; END IF;
END;

CREATE TRIGGER arrangement_write_guard_delete BEFORE DELETE ON ownership_arrangements FOR EACH ROW
BEGIN
  IF COALESCE(@app_deleting_unused_property,'')<>'true' AND OLD.state<>'draft' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='committed ownership history cannot be deleted';
  END IF;
END;

CREATE TRIGGER share_write_guard_insert BEFORE INSERT ON ownership_shares FOR EACH ROW
BEGIN
  DECLARE lock_id CHAR(36);
  SELECT id INTO lock_id FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
  IF NOT EXISTS(SELECT 1 FROM ownership_arrangements WHERE account_id=NEW.account_id AND id=NEW.arrangement_id AND state='draft') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='committed ownership shares are immutable';
  END IF;
END;
CREATE TRIGGER share_write_guard_update BEFORE UPDATE ON ownership_shares FOR EACH ROW
BEGIN
  DECLARE lock_id CHAR(36);
  SELECT id INTO lock_id FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
  IF NEW.id<>OLD.id OR NEW.account_id<>OLD.account_id OR NEW.arrangement_id<>OLD.arrangement_id OR
     NOT EXISTS(SELECT 1 FROM ownership_arrangements WHERE account_id=NEW.account_id AND id=NEW.arrangement_id AND state='draft') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='committed ownership shares are immutable';
  END IF;
END;
CREATE TRIGGER share_write_guard_delete BEFORE DELETE ON ownership_shares FOR EACH ROW
BEGIN
  IF COALESCE(@app_deleting_unused_property,'')<>'true' AND
     NOT EXISTS(SELECT 1 FROM ownership_arrangements WHERE account_id=OLD.account_id AND id=OLD.arrangement_id AND state='draft') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='committed ownership shares are immutable';
  END IF;
END;

CREATE TRIGGER party_history_guard BEFORE UPDATE ON ownership_parties FOR EACH ROW
BEGIN
  DECLARE lock_id CHAR(36);
  SELECT id INTO lock_id FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
  IF NEW.state='archived' AND EXISTS (
    SELECT 1 FROM ownership_shares s JOIN ownership_arrangements a ON a.account_id=s.account_id AND a.id=s.arrangement_id
    WHERE s.account_id=NEW.account_id AND s.party_id=NEW.id AND a.state IN('active','retired')
  ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='party has committed ownership history'; END IF;
END;

CREATE TRIGGER operating_landlord_history BEFORE UPDATE ON landlord_accounts FOR EACH ROW
BEGIN
  IF NOT (NEW.landlord_party_id <=> OLD.landlord_party_id) AND EXISTS (
    SELECT 1 FROM ownership_arrangements WHERE account_id=OLD.id AND state<>'draft'
  ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='operating landlord binding has committed ownership history'; END IF;
END;

CREATE TRIGGER unit_write_guard_insert BEFORE INSERT ON units FOR EACH ROW
BEGIN
  DECLARE minor_units SMALLINT;
  DECLARE lock_id CHAR(36);
  SELECT id INTO lock_id FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
  SELECT c.minor_units INTO minor_units FROM currencies c WHERE c.code=NEW.currency;
  IF NEW.base_rent<>ROUND(NEW.base_rent,minor_units) OR NEW.default_deposit<>ROUND(NEW.default_deposit,minor_units) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='unit money exceeds currency precision';
  END IF;
END;
CREATE TRIGGER unit_write_guard_update BEFORE UPDATE ON units FOR EACH ROW
BEGIN
  DECLARE minor_units SMALLINT;
  DECLARE lock_id CHAR(36);
  SELECT id INTO lock_id FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
  SELECT c.minor_units INTO minor_units FROM currencies c WHERE c.code=NEW.currency;
  IF NEW.id<>OLD.id OR NEW.account_id<>OLD.account_id OR NEW.property_id<>OLD.property_id OR NEW.currency<>OLD.currency THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='immutable unit scope and currency';
  END IF;
  IF NEW.base_rent<>ROUND(NEW.base_rent,minor_units) OR NEW.default_deposit<>ROUND(NEW.default_deposit,minor_units) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='unit money exceeds currency precision';
  END IF;
  IF NEW.state='archived' AND EXISTS(SELECT 1 FROM unit_reservations WHERE account_id=NEW.account_id AND unit_id=NEW.id AND state='active' AND expires_at>UTC_TIMESTAMP(6)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='unit has live reservations';
  END IF;
END;

CREATE TRIGGER reservation_write_guard_insert BEFORE INSERT ON unit_reservations FOR EACH ROW
BEGIN
  DECLARE lock_id CHAR(36);
  SELECT id INTO lock_id FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
  IF NEW.expires_at<=UTC_TIMESTAMP(6) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='reservation expiry must be future'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM units u JOIN properties p ON p.account_id=u.account_id AND p.id=u.property_id
    WHERE u.account_id=NEW.account_id AND u.id=NEW.unit_id AND u.property_id=NEW.property_id AND u.state='active' AND p.state='active'
  ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='reservation requires active property and unit'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM ownership_arrangements a WHERE a.account_id=NEW.account_id AND a.property_id=NEW.property_id
      AND a.state IN('active','retired') AND a.effective_from<=NEW.start_on AND (a.effective_to IS NULL OR a.effective_to>NEW.start_on)
  ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='reservation requires effective ownership'; END IF;
  IF EXISTS (
    SELECT 1 FROM occupancy_blocks b WHERE b.account_id=NEW.account_id AND b.unit_id=NEW.unit_id AND b.block_state='committed'
      AND b.start_on<NEW.end_exclusive AND NEW.start_on<b.end_exclusive
  ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='reservation interval overlaps committed occupancy'; END IF;
END;
CREATE TRIGGER reservation_write_guard_update BEFORE UPDATE ON unit_reservations FOR EACH ROW
BEGIN
  DECLARE lock_id CHAR(36);
  SELECT id INTO lock_id FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
  IF NEW.id<>OLD.id OR NEW.account_id<>OLD.account_id OR NEW.property_id<>OLD.property_id OR NEW.unit_id<>OLD.unit_id OR
     NEW.start_on<>OLD.start_on OR NEW.end_exclusive<>OLD.end_exclusive OR NEW.expires_at<>OLD.expires_at OR
     NEW.reason<>OLD.reason OR NOT (NEW.tenant_id <=> OLD.tenant_id) OR OLD.state<>'active' OR NEW.state='active' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='reservation source is immutable; cancel or expire it';
  END IF;
END;

CREATE TRIGGER block_write_guard_insert BEFORE INSERT ON occupancy_blocks FOR EACH ROW
BEGIN
  DECLARE lock_id CHAR(36);
  SELECT id INTO lock_id FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
  IF NEW.block_state<>'committed' OR NOT EXISTS (
    SELECT 1 FROM unit_reservations r WHERE r.account_id=NEW.account_id AND r.id=NEW.reservation_id AND r.unit_id=NEW.unit_id
      AND r.start_on=NEW.start_on AND r.end_exclusive=NEW.end_exclusive AND r.state='active'
  ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='occupancy block must exactly match its active reservation'; END IF;
  IF EXISTS (
    SELECT 1 FROM occupancy_blocks b WHERE b.account_id=NEW.account_id AND b.unit_id=NEW.unit_id AND b.block_state='committed'
      AND b.start_on<NEW.end_exclusive AND NEW.start_on<b.end_exclusive
  ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='occupancy interval overlaps another committed block'; END IF;
END;
CREATE TRIGGER block_write_guard_update BEFORE UPDATE ON occupancy_blocks FOR EACH ROW
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM unit_reservations r WHERE r.account_id=OLD.account_id AND r.id=OLD.reservation_id AND r.state<>'active'
  ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='reservation must first be cancelled or expired'; END IF;
  IF NEW.id<>OLD.id OR NEW.account_id<>OLD.account_id OR NEW.unit_id<>OLD.unit_id OR NEW.reservation_id<>OLD.reservation_id OR
     NEW.start_on<>OLD.start_on OR NEW.end_exclusive<>OLD.end_exclusive OR OLD.block_state<>'committed' OR NEW.block_state<>'cancelled' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='occupancy block source is immutable';
  END IF;
END;
