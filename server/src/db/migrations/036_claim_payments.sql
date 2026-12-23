-- 036: Approve and pay expense claims (F12). The same steps as a worker's invoice.
ALTER TABLE expense_claims
  ADD COLUMN cost_code_id      uuid, -- where it lands in the budget; starts as the category's code, the office can change it
  ADD COLUMN status_reason     text CHECK (char_length(status_reason) BETWEEN 3 AND 300),
  ADD COLUMN rejected_on       date,
  ADD COLUMN expected_on       date,
  ADD COLUMN paid_on           date,
  ADD COLUMN payment_reference text CHECK (char_length(payment_reference) BETWEEN 2 AND 60);
ALTER TABLE expense_claims DROP CONSTRAINT expense_claims_status_check;
ALTER TABLE expense_claims
  ADD CONSTRAINT expense_claims_cost_code_fk FOREIGN KEY (tenant_id, cost_code_id) REFERENCES cost_codes (tenant_id, id),
  ADD CONSTRAINT expense_claims_status_check CHECK (status IN ('draft', 'submitted', 'approved', 'rejected', 'delayed', 'paid')),
  ADD CONSTRAINT expense_claims_rejected_ck CHECK ((status = 'rejected') = (rejected_on IS NOT NULL)),
  ADD CONSTRAINT expense_claims_delayed_ck CHECK ((status = 'delayed') = (expected_on IS NOT NULL)),
  ADD CONSTRAINT expense_claims_reason_ck CHECK ((status IN ('rejected', 'delayed')) = (status_reason IS NOT NULL)),
  ADD CONSTRAINT expense_claims_paid_ck CHECK (num_nonnulls(paid_on, payment_reference) = CASE WHEN status = 'paid' THEN 2 ELSE 0 END);

-- A payment event belongs to an invoice or to a claim, never to both
ALTER TABLE payment_events
  ALTER COLUMN worker_invoice_id DROP NOT NULL,
  ADD COLUMN expense_claim_id uuid,
  ADD CONSTRAINT payment_events_claim_fk FOREIGN KEY (tenant_id, expense_claim_id) REFERENCES expense_claims (tenant_id, id) ON DELETE CASCADE,
  ADD CONSTRAINT payment_events_one_ck CHECK (num_nonnulls(worker_invoice_id, expense_claim_id) = 1);
CREATE INDEX payment_events_claim_idx ON payment_events (expense_claim_id, id);

-- Claims that were already sent
UPDATE expense_claims c SET cost_code_id = k.cost_code_id FROM expense_categories k WHERE k.id = c.category_id AND c.status = 'submitted';
INSERT INTO payment_events (tenant_id, expense_claim_id, status, actor_id, created_at)
SELECT tenant_id, id, 'submitted', user_id, updated_at FROM expense_claims WHERE status = 'submitted' ORDER BY updated_at;
