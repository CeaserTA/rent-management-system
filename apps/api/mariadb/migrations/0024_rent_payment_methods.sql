-- PAY-004 / LP-29. Receipt methods describe manually recorded funds.
ALTER TABLE payments
  ALTER COLUMN method SET DEFAULT 'cash',
  DROP CONSTRAINT payments_method_check,
  ADD CONSTRAINT payments_method_check CHECK (method IN ('cash','mobile_money','bank_transfer'));
