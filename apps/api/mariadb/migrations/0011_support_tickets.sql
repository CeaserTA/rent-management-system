-- MariaDB schema port of PostgreSQL 0020_landlord_support_messages,
-- 0021_support_replies, 0022_support_reply_authority_lock, and 0023_support_tickets.

CREATE TABLE support_messages (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  sender_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  sender_name VARCHAR(200) NOT NULL,
  sender_email VARCHAR(254) NOT NULL,
  message TEXT NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY support_messages_account_id (account_id,id),
  KEY support_messages_created (created_at,id),
  KEY support_messages_account_created (account_id,created_at,id),
  CONSTRAINT support_messages_account_fk FOREIGN KEY (account_id) REFERENCES landlord_accounts(id),
  CONSTRAINT support_messages_sender_fk FOREIGN KEY (sender_id) REFERENCES users(id),
  CONSTRAINT support_messages_body_check CHECK (CHAR_LENGTH(TRIM(message)) BETWEEN 1 AND 4000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TRIGGER support_messages_no_update BEFORE UPDATE ON support_messages FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable support history';
CREATE TRIGGER support_messages_no_delete BEFORE DELETE ON support_messages FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable support history';

CREATE TABLE support_replies (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  support_message_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  responder_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  responder_name VARCHAR(200) NOT NULL,
  message TEXT NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY support_replies_account_id (account_id,id),
  KEY support_replies_thread (account_id,support_message_id,created_at,id),
  CONSTRAINT support_replies_message_fk FOREIGN KEY (account_id,support_message_id) REFERENCES support_messages(account_id,id),
  CONSTRAINT support_replies_responder_fk FOREIGN KEY (responder_id) REFERENCES users(id),
  CONSTRAINT support_replies_body_check CHECK (CHAR_LENGTH(TRIM(message)) BETWEEN 1 AND 4000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TRIGGER support_replies_no_update BEFORE UPDATE ON support_replies FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable support history';
CREATE TRIGGER support_replies_no_delete BEFORE DELETE ON support_replies FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable support history';

CREATE TRIGGER support_reply_authority_guard BEFORE INSERT ON support_replies FOR EACH ROW
BEGIN
  DECLARE grant_user CHAR(36);
  SELECT user_id INTO grant_user
    FROM platform_operator_grants
    WHERE user_id = NEW.responder_id
      AND permission_code = 'accounts.provision'
      AND state = 'active'
    LIMIT 1
    LOCK IN SHARE MODE;
  IF grant_user IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Current platform administrator authority required';
  END IF;
END;

CREATE TABLE support_tickets (
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  message_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  ticket_number BIGINT NOT NULL AUTO_INCREMENT,
  subject VARCHAR(160) NOT NULL,
  initial_status VARCHAR(16) NOT NULL DEFAULT 'pending',
  PRIMARY KEY (message_id),
  UNIQUE KEY support_tickets_number (ticket_number),
  UNIQUE KEY support_tickets_account_message (account_id,message_id),
  CONSTRAINT support_tickets_message_fk FOREIGN KEY (account_id,message_id) REFERENCES support_messages(account_id,id),
  CONSTRAINT support_tickets_subject_check CHECK (CHAR_LENGTH(TRIM(subject)) BETWEEN 1 AND 160),
  CONSTRAINT support_tickets_status_check CHECK (initial_status IN ('pending','in_progress','solved'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TRIGGER support_tickets_no_update BEFORE UPDATE ON support_tickets FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable support history';
CREATE TRIGGER support_tickets_no_delete BEFORE DELETE ON support_tickets FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable support history';

CREATE TABLE support_ticket_events (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()),
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  message_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  version INT NOT NULL,
  status VARCHAR(16) NOT NULL,
  deleted BOOLEAN NOT NULL DEFAULT FALSE,
  actor_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY support_ticket_events_version (account_id,message_id,version),
  KEY support_ticket_events_latest (account_id,message_id,version),
  CONSTRAINT support_ticket_events_ticket_fk FOREIGN KEY (account_id,message_id) REFERENCES support_tickets(account_id,message_id),
  CONSTRAINT support_ticket_events_actor_fk FOREIGN KEY (actor_id) REFERENCES users(id),
  CONSTRAINT support_ticket_events_version_check CHECK (version > 0),
  CONSTRAINT support_ticket_events_status_check CHECK (status IN ('pending','in_progress','solved'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TRIGGER support_ticket_events_no_update BEFORE UPDATE ON support_ticket_events FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable support history';
CREATE TRIGGER support_ticket_events_no_delete BEFORE DELETE ON support_ticket_events FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'immutable support history';

CREATE TRIGGER support_ticket_event_authority_guard BEFORE INSERT ON support_ticket_events FOR EACH ROW
BEGIN
  DECLARE grant_user CHAR(36);
  DECLARE lock_msg CHAR(36);
  DECLARE prior_version INT DEFAULT 0;
  DECLARE prior_deleted BOOLEAN DEFAULT FALSE;
  SELECT user_id INTO grant_user
    FROM platform_operator_grants
    WHERE user_id = NEW.actor_id
      AND permission_code = 'accounts.provision'
      AND state = 'active'
    LIMIT 1
    LOCK IN SHARE MODE;
  IF grant_user IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Current platform administrator authority required';
  END IF;
  SELECT message_id INTO lock_msg
    FROM support_tickets
    WHERE account_id = NEW.account_id AND message_id = NEW.message_id
    FOR UPDATE;
  SELECT version, deleted INTO prior_version, prior_deleted
    FROM support_ticket_events
    WHERE account_id = NEW.account_id AND message_id = NEW.message_id
    ORDER BY version DESC
    LIMIT 1;
  IF COALESCE(prior_deleted, FALSE) OR NEW.version <> COALESCE(prior_version, 0) + 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Support ticket version has changed';
  END IF;
END;

CREATE OR REPLACE VIEW support_ticket_state AS
SELECT
  t.account_id,
  t.message_id,
  t.ticket_number,
  t.subject,
  COALESCE(e.status, t.initial_status) AS status,
  COALESCE(e.deleted, FALSE) AS deleted,
  COALESCE(e.version, 0) AS version,
  COALESCE(rc.reply_count, 0) AS reply_count
FROM support_tickets t
LEFT JOIN (
  SELECT ev.account_id, ev.message_id, ev.status, ev.deleted, ev.version
  FROM support_ticket_events ev
  JOIN (
    SELECT account_id, message_id, MAX(version) AS max_version
    FROM support_ticket_events
    GROUP BY account_id, message_id
  ) latest
    ON latest.account_id = ev.account_id
   AND latest.message_id = ev.message_id
   AND latest.max_version = ev.version
) e ON e.account_id = t.account_id AND e.message_id = t.message_id
LEFT JOIN (
  SELECT account_id, support_message_id, COUNT(*) AS reply_count
  FROM support_replies
  GROUP BY account_id, support_message_id
) rc ON rc.account_id = t.account_id AND rc.support_message_id = t.message_id;
