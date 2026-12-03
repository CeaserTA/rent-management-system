-- Ensure timezone context trigger variables match properties.timezone
-- (utf8mb4_unicode_ci) regardless of the host database's default collation.

DROP TRIGGER IF EXISTS property_write_guard_insert;
CREATE TRIGGER property_write_guard_insert BEFORE INSERT ON properties FOR EACH ROW
BEGIN
  DECLARE context_timezone VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
  DECLARE local_today DATE;
  SET context_timezone = CONVERT(CAST(@app_property_timezone AS CHAR) USING utf8mb4) COLLATE utf8mb4_unicode_ci;
  SET local_today = STR_TO_DATE(CAST(@app_property_local_date AS CHAR), '%Y-%m-%d');
  IF context_timezone IS NULL OR context_timezone <> NEW.timezone OR local_today IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='validated property timezone context required';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM protected_resources r WHERE r.account_id=NEW.account_id AND r.id=NEW.id AND r.parent_kind='property') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='property requires typed parent';
  END IF;
  IF NEW.state <> 'draft' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='create property as draft'; END IF;
END;

DROP TRIGGER IF EXISTS property_write_guard_update;
CREATE TRIGGER property_write_guard_update BEFORE UPDATE ON properties FOR EACH ROW
BEGIN
  DECLARE lock_id CHAR(36);
  DECLARE context_timezone VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
  DECLARE local_today DATE;
  SELECT id INTO lock_id FROM landlord_accounts WHERE id=NEW.account_id FOR UPDATE;
  IF NEW.id<>OLD.id OR NEW.account_id<>OLD.account_id THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='immutable property scope'; END IF;
  SET context_timezone = CONVERT(CAST(@app_property_timezone AS CHAR) USING utf8mb4) COLLATE utf8mb4_unicode_ci;
  SET local_today = STR_TO_DATE(CAST(@app_property_local_date AS CHAR), '%Y-%m-%d');
  IF context_timezone IS NULL OR context_timezone <> NEW.timezone OR local_today IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='validated property timezone context required';
  END IF;
  IF (NEW.currency<>OLD.currency OR NEW.timezone<>OLD.timezone) AND
     (EXISTS(SELECT 1 FROM units WHERE account_id=OLD.account_id AND property_id=OLD.id) OR
      EXISTS(SELECT 1 FROM ownership_arrangements WHERE account_id=OLD.account_id AND property_id=OLD.id AND state<>'draft')) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='currency/timezone history cannot be reinterpreted';
  END IF;
  IF OLD.state='archived' AND NEW.state<>'archived' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='archival is final'; END IF;
  IF NEW.state='active' AND NOT EXISTS (
    SELECT 1 FROM ownership_arrangements a WHERE a.account_id=NEW.account_id AND a.property_id=NEW.id AND a.state IN('active','retired')
      AND a.effective_from<=local_today
      AND (a.effective_to IS NULL OR a.effective_to>local_today)
  ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='active property needs current ownership'; END IF;
  IF NEW.state='archived' AND EXISTS (
    SELECT 1 FROM unit_reservations WHERE account_id=NEW.account_id AND property_id=NEW.id AND state='active' AND expires_at>UTC_TIMESTAMP(6)
  ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='property has live reservations'; END IF;
END;

DROP TRIGGER IF EXISTS arrangement_write_guard_update;
CREATE TRIGGER arrangement_write_guard_update BEFORE UPDATE ON ownership_arrangements FOR EACH ROW
BEGIN
  DECLARE lock_id CHAR(36);
  DECLARE local_today DATE;
  DECLARE property_timezone VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
  DECLARE context_timezone VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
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
    SELECT timezone INTO property_timezone FROM properties WHERE account_id=NEW.account_id AND id=NEW.property_id;
    SET context_timezone = CONVERT(CAST(@app_property_timezone AS CHAR) USING utf8mb4) COLLATE utf8mb4_unicode_ci;
    SET local_today = STR_TO_DATE(CAST(@app_property_local_date AS CHAR), '%Y-%m-%d');
    IF context_timezone IS NULL OR context_timezone <> property_timezone OR local_today IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='validated property timezone context required';
    END IF;
    IF NEW.effective_to<local_today OR NOT EXISTS (
      SELECT 1 FROM ownership_arrangements s WHERE s.account_id=NEW.account_id AND s.property_id=NEW.property_id
        AND s.id<>NEW.id AND s.state='draft' AND s.effective_from=NEW.effective_to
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
