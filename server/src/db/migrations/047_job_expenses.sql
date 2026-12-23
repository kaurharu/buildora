-- 047: Expenses of a subcontractor (H8, 5.18): it paid for something on a job and wants the money back.
-- tenant_id is the main contractor, who pays; sub_tenant_id is the subcontractor, who paid first.
CREATE TABLE job_expenses (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid NOT NULL,
  sub_tenant_id     uuid NOT NULL REFERENCES tenants (id),
  work_package_id   uuid NOT NULL,
  created_by        uuid NOT NULL REFERENCES users (id),
  spent_on          date NOT NULL,
  description       text NOT NULL CHECK (char_length(description) BETWEEN 2 AND 300),
  amount            numeric(12, 2) NOT NULL CHECK (amount > 0), -- what was paid, with GST
  gst_amount        numeric(12, 2) NOT NULL CHECK (gst_amount >= 0 AND gst_amount < amount), -- the GST inside it
  -- separate: paid on its own. claim: a line on the next progress claim. Never both, so it is never paid twice.
  pay_with          text NOT NULL CHECK (pay_with IN ('separate', 'claim')),
  payment_details   text CHECK (char_length(payment_details) BETWEEN 5 AND 500),
  -- draft and ready are seen by the subcontractor only; ready waits for the next claim, included is on one
  status            text NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft', 'ready', 'included', 'submitted', 'approved', 'rejected', 'delayed', 'paid')),
  progress_claim_id uuid,
  submitted_on      date,
  status_reason     text CHECK (char_length(status_reason) BETWEEN 3 AND 300),
  rejected_on       date,
  expected_on       date,
  paid_on           date,
  payment_reference text CHECK (char_length(payment_reference) BETWEEN 2 AND 60),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, work_package_id) REFERENCES work_packages (tenant_id, id),
  FOREIGN KEY (tenant_id, progress_claim_id) REFERENCES progress_claims (tenant_id, id),
  CONSTRAINT job_expenses_way_ck CHECK (status = 'draft' OR (pay_with = 'claim') = (status IN ('ready', 'included'))),
  CONSTRAINT job_expenses_claim_ck CHECK ((status = 'included') = (progress_claim_id IS NOT NULL)),
  CONSTRAINT job_expenses_details_ck CHECK (pay_with = 'claim' OR payment_details IS NOT NULL),
  CONSTRAINT job_expenses_submitted_ck CHECK ((status IN ('submitted', 'approved', 'rejected', 'delayed', 'paid')) = (submitted_on IS NOT NULL)),
  CONSTRAINT job_expenses_rejected_ck CHECK ((status = 'rejected') = (rejected_on IS NOT NULL)),
  CONSTRAINT job_expenses_delayed_ck CHECK ((status = 'delayed') = (expected_on IS NOT NULL)),
  CONSTRAINT job_expenses_reason_ck CHECK ((status IN ('rejected', 'delayed')) = (status_reason IS NOT NULL)),
  CONSTRAINT job_expenses_paid_ck CHECK (num_nonnulls(paid_on, payment_reference) = CASE WHEN status = 'paid' THEN 2 ELSE 0 END)
);
CREATE INDEX job_expenses_job_idx ON job_expenses (work_package_id, created_at);
CREATE INDEX job_expenses_status_idx ON job_expenses (tenant_id, status, submitted_on);
CREATE INDEX job_expenses_claim_idx ON job_expenses (progress_claim_id) WHERE progress_claim_id IS NOT NULL;
CREATE TRIGGER job_expenses_updated_at BEFORE UPDATE ON job_expenses FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Expenses on a progress claim: no retention is kept from them.
-- expense_lines remembers what the claim said, also after a rejected claim gave its expenses back.
ALTER TABLE progress_claims
  ADD COLUMN expenses_amount numeric(12, 2) NOT NULL DEFAULT 0 CHECK (expenses_amount >= 0),
  ADD COLUMN expense_lines   jsonb NOT NULL DEFAULT '[]',
  DROP CONSTRAINT progress_claims_subtotal_ck,
  ADD CONSTRAINT progress_claims_subtotal_ck CHECK (subtotal = work_amount - retention_amount + expenses_amount);

ALTER TABLE payment_events
  ADD COLUMN job_expense_id uuid,
  ADD CONSTRAINT payment_events_job_expense_fk FOREIGN KEY (tenant_id, job_expense_id) REFERENCES job_expenses (tenant_id, id) ON DELETE CASCADE,
  DROP CONSTRAINT payment_events_one_ck,
  ADD CONSTRAINT payment_events_one_ck CHECK (num_nonnulls(worker_invoice_id, expense_claim_id, progress_claim_id, job_expense_id) = 1);
CREATE INDEX payment_events_job_expense_idx ON payment_events (job_expense_id, id);

ALTER TABLE files DROP CONSTRAINT IF EXISTS files_entity_type_check;
ALTER TABLE files ADD CONSTRAINT files_entity_type_check
  CHECK (entity_type IN ('project', 'user', 'tenant', 'licence', 'material', 'order', 'variation', 'expense_claim', 'job_expense'));
