-- LP-26/LP-27: evaluate each invoice's indexed lines and adjustments instead of grouping unrelated history.
CREATE INDEX invoice_adjustment_line ON invoice_adjustments(account_id,line_id);
CREATE INDEX invoice_line_parent ON invoice_lines(account_id,invoice_id,id);
CREATE OR REPLACE VIEW invoice_balance_projection WITH(security_invoker=true) AS
 SELECT i.account_id,i.id AS invoice_id,b.net_charges::numeric(20,4),0::numeric(20,4) AS net_allocated,
 b.net_charges::numeric(20,4) AS balance,b.unpaid_rent::numeric(20,4),b.other_charges::numeric(20,4),b.late_fees::numeric(20,4)
 FROM rent_invoices i CROSS JOIN LATERAL(
  SELECT COALESCE(sum(l.amount+COALESCE(a.adjusted,0)),0) AS net_charges,
   COALESCE(sum(l.amount+COALESCE(a.adjusted,0)) FILTER(WHERE l.component='rent'),0) AS unpaid_rent,
   COALESCE(sum(l.amount+COALESCE(a.adjusted,0)) FILTER(WHERE l.component='additional_charge'),0) AS other_charges,
   COALESCE(sum(l.amount+COALESCE(a.adjusted,0)) FILTER(WHERE l.component='late_fee'),0) AS late_fees
  FROM invoice_lines l LEFT JOIN LATERAL(
   SELECT sum(signed_amount) AS adjusted FROM invoice_adjustments a WHERE a.account_id=l.account_id AND a.line_id=l.id
  ) a ON true WHERE l.account_id=i.account_id AND l.invoice_id=i.id
 ) b;
