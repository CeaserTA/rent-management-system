-- Phase 9 LP-36–LP-39: Property expenses, R-04 authorization, immutable issued reports, and scoped CSV/PDF exports.

ALTER TABLE membership_grants DROP CONSTRAINT membership_grants_permission_code_check;
ALTER TABLE membership_grants ADD CONSTRAINT membership_grants_permission_code_check CHECK (permission_code IN (
  'files.read','files.upload','files.identity','audit.read','foundation.read',
  'ownership.read','ownership.manage','properties.read','properties.manage','ownership.activate',
  'tenants.read','tenants.manage','tenants.identity','tenants.verify','tenants.invite',
  'leases.read','leases.manage','leases.activate','leases.documents','moveouts.manage',
  'invoices.read','invoices.generate','invoices.manage','invoices.correct',
  'payments.read','payments.record','payments.refund','deposits.read','deposits.record','deposits.refund','moveouts.close',
  'expenses.read','expenses.manage','expenses.approve',
  'reports.read','reports.issue','reports.export'
));

CREATE TABLE property_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES landlord_accounts ON DELETE RESTRICT,
  property_id uuid NOT NULL,
  unit_id uuid,
  currency char(3) NOT NULL,
  amount numeric(20,4) NOT NULL CHECK (amount > 0 AND amount <= 9999999999999999.9999),
  expense_date date NOT NULL CHECK (isfinite(expense_date)),
  category text NOT NULL CHECK (category IN (
    'utilities','repairs_general','cleaning','security','property_tax',
    'insurance','supplies','professional_fees','other'
  )),
  tax_deductible boolean NOT NULL DEFAULT true,
  vendor_name varchar(200) NOT NULL DEFAULT '',
  description varchar(1000) NOT NULL CHECK (length(trim(description)) >= 3),
  evidence_file_id uuid,
  status text NOT NULL CHECK (status IN ('pending_approval','authorized','rejected','reversed')),
  recorded_by uuid NOT NULL REFERENCES users,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  authorized_by uuid REFERENCES users,
  authorized_at timestamptz,
  decision_reason varchar(1000),
  reversal_of_id uuid,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (account_id, id),
  UNIQUE (account_id, reversal_of_id),
  FOREIGN KEY (account_id, property_id, currency) REFERENCES properties(account_id, id, currency),
  FOREIGN KEY (account_id, unit_id, property_id) REFERENCES units(account_id, id, property_id),
  FOREIGN KEY (account_id, evidence_file_id) REFERENCES files(account_id, id),
  FOREIGN KEY (account_id, reversal_of_id) REFERENCES property_expenses(account_id, id),
  CHECK (
    (status = 'pending_approval' AND authorized_by IS NULL AND authorized_at IS NULL)
    OR (status IN ('authorized','rejected','reversed') AND authorized_by IS NOT NULL AND authorized_at IS NOT NULL)
  )
);

CREATE INDEX property_expenses_scope ON property_expenses (account_id, property_id, expense_date, status);
CREATE INDEX property_expenses_status ON property_expenses (account_id, status, expense_date);

CREATE FUNCTION guard_property_expense_write() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  precision smallint;
BEGIN
  PERFORM 1 FROM landlord_accounts WHERE id = NEW.account_id AND state = 'active' FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'active landlord account required' USING ERRCODE = '23514';
  END IF;

  SELECT minor_units INTO precision FROM currencies WHERE code = NEW.currency;
  IF precision IS NULL OR NEW.amount <> round(NEW.amount, precision) THEN
    RAISE EXCEPTION 'expense amount exceeds currency precision' USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF (NEW.id, NEW.account_id, NEW.property_id, NEW.unit_id, NEW.currency, NEW.amount, NEW.expense_date, NEW.category, NEW.tax_deductible, NEW.recorded_by, NEW.recorded_at)
       IS DISTINCT FROM
       (OLD.id, OLD.account_id, OLD.property_id, OLD.unit_id, OLD.currency, OLD.amount, OLD.expense_date, OLD.category, OLD.tax_deductible, OLD.recorded_by, OLD.recorded_at)
    THEN
      RAISE EXCEPTION 'immutable expense financial fields' USING ERRCODE = '23514';
    END IF;
    IF OLD.status = 'rejected' OR OLD.status = 'reversed' THEN
      RAISE EXCEPTION 'terminal expense status cannot be modified' USING ERRCODE = '23514';
    END IF;
    IF OLD.status = 'authorized' AND NEW.status <> 'reversed' THEN
      RAISE EXCEPTION 'authorized expense may only transition to reversed' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER property_expense_guard
  BEFORE INSERT OR UPDATE ON property_expenses
  FOR EACH ROW EXECUTE FUNCTION guard_property_expense_write();

CREATE TRIGGER property_expense_no_delete
  BEFORE DELETE ON property_expenses
  FOR EACH ROW EXECUTE FUNCTION phase5_immutable();

CREATE TABLE issued_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES landlord_accounts ON DELETE RESTRICT,
  report_type text NOT NULL CHECK (report_type IN (
    'monthly_landlord_summary','ownership_share_summary','tax_summary','property_performance'
  )),
  property_id uuid,
  period_start date NOT NULL CHECK (isfinite(period_start)),
  period_end date NOT NULL CHECK (isfinite(period_end) AND period_end >= period_start),
  currency char(3) NOT NULL REFERENCES currencies,
  revision_number integer NOT NULL DEFAULT 1 CHECK (revision_number > 0),
  revision_of_id uuid,
  supersedes_reason varchar(1000),
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  snapshot_sha256 char(64) NOT NULL,
  disclaimer text NOT NULL CHECK (length(trim(disclaimer)) > 0),
  issued_by uuid NOT NULL REFERENCES users,
  issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id, property_id) REFERENCES properties(account_id, id),
  FOREIGN KEY (account_id, revision_of_id) REFERENCES issued_reports(account_id, id),
  CHECK ((revision_of_id IS NULL AND revision_number = 1) OR (revision_of_id IS NOT NULL AND revision_number > 1))
);

CREATE INDEX issued_reports_scope ON issued_reports (account_id, report_type, period_start, period_end, issued_at DESC);

CREATE TRIGGER issued_reports_immutable
  BEFORE UPDATE OR DELETE ON issued_reports
  FOR EACH ROW EXECUTE FUNCTION phase5_immutable();

CREATE TABLE report_exports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES landlord_accounts ON DELETE RESTRICT,
  report_type text NOT NULL CHECK (length(trim(report_type)) > 0),
  format text NOT NULL CHECK (format IN ('csv','pdf')),
  filters jsonb NOT NULL DEFAULT '{}',
  byte_size integer NOT NULL CHECK (byte_size >= 0),
  content_sha256 char(64) NOT NULL,
  exported_by uuid NOT NULL REFERENCES users,
  exported_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (account_id, id)
);

CREATE INDEX report_exports_scope ON report_exports (account_id, exported_at DESC);

CREATE TRIGGER report_exports_immutable
  BEFORE UPDATE OR DELETE ON report_exports
  FOR EACH ROW EXECUTE FUNCTION phase5_immutable();

-- Enable and force Row-Level Security and grant API role access
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['property_expenses','issued_reports','report_exports'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS account_scope ON %I', t);
    EXECUTE format(
      'CREATE POLICY account_scope ON %I USING (account_id = NULLIF(current_setting(''app.account_id'', true), '''')::uuid) WITH CHECK (account_id = NULLIF(current_setting(''app.account_id'', true), '''')::uuid)',
      t
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO rental_api', t);
    EXECUTE format('GRANT SELECT ON %I TO rental_worker, rental_backup', t);
  END LOOP;
END;
$$;
