-- Additive migration 0029: support email recipients for free SMTP tenant notifications
ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS recipient_email VARCHAR(254) NULL AFTER recipient_phone;
