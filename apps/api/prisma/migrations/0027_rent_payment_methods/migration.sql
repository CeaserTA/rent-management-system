-- PAY-004 / LP-29. Keep existing cash receipts and accept two additional methods.
ALTER TABLE payments
  ALTER COLUMN method SET DEFAULT 'cash',
  DROP CONSTRAINT payments_method_check,
  ADD CONSTRAINT payments_method_check CHECK (method IN ('cash','mobile_money','bank_transfer'));
