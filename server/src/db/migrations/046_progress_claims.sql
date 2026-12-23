-- 046: Progress claims with retention (H4). The subcontractor asks for the part of the agreed price that is done so far.
-- tenant_id is the main contractor, who pays; sub_tenant_id is the subcontractor, who asks. All amounts are fixed when sent.
CREATE TABLE progress_claims (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid NOT NULL,
  sub_tenant_id     uuid NOT NULL REFERENCES tenants (id),
  work_package_id   uuid NOT NULL,
  claim_number      integer NOT NULL CHECK (claim_number > 0), -- counts per job
  -- progress: work done. retention: the money that was kept back, asked for at the end
  kind              text NOT NULL CHECK (kind IN ('progress', 'retention')),
  percent_done      numeric(4, 1) NOT NULL CHECK (percent_done > 0 AND percent_done <= 100), -- of the whole job, not of this claim
  work_amount       numeric(12, 2) NOT NULL CHECK (work_amount >= 0),
  -- Kept back from this claim. Negative on a retention claim, so the sum over all claims is what is still held.
  retention_amount  numeric(12, 2) NOT NULL,
  subtotal          numeric(12, 2) NOT NULL CHECK (subtotal > 0),
  gst_rate          numeric(4, 2) NOT NULL CHECK (gst_rate BETWEEN 0 AND 100),
  gst               numeric(12, 2) NOT NULL CHECK (gst >= 0),
  total             numeric(12, 2) NOT NULL,
  status            text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'approved', 'rejected', 'delayed', 'paid', 'withdrawn')),
  submitted_by      uuid NOT NULL REFERENCES users (id),
  submitted_on      date NOT NULL,
  due_on            date NOT NULL,
  withdrawn_on      date,
  payment_details   text NOT NULL CHECK (char_length(payment_details) BETWEEN 5 AND 500),
  note              text CHECK (char_length(note) <= 1000),
  seller_name       text NOT NULL,
  seller_abn        char(11) NOT NULL CHECK (seller_abn ~ '^[0-9]{11}$'),
  seller_address    text,
  buyer_name        text NOT NULL,
  buyer_abn         char(11),
  -- The answer of the main contractor, with the same steps as every other payment (034)
  status_reason     text CHECK (char_length(status_reason) BETWEEN 3 AND 300),
  rejected_on       date,
  expected_on       date,
  paid_on           date,
  payment_reference text CHECK (char_length(payment_reference) BETWEEN 2 AND 60),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (work_package_id, claim_number),
  FOREIGN KEY (tenant_id, work_package_id) REFERENCES work_packages (tenant_id, id),
  CONSTRAINT progress_claims_kind_ck CHECK (
    (kind = 'progress' AND work_amount > 0 AND retention_amount >= 0) OR (kind = 'retention' AND work_amount = 0 AND retention_amount < 0)),
  CONSTRAINT progress_claims_subtotal_ck CHECK (subtotal = work_amount - retention_amount),
  CONSTRAINT progress_claims_total_ck CHECK (total = subtotal + gst),
  CONSTRAINT progress_claims_due_ck CHECK (due_on >= submitted_on),
  CONSTRAINT progress_claims_withdrawn_ck CHECK ((status = 'withdrawn') = (withdrawn_on IS NOT NULL)),
  CONSTRAINT progress_claims_rejected_ck CHECK ((status = 'rejected') = (rejected_on IS NOT NULL)),
  CONSTRAINT progress_claims_delayed_ck CHECK ((status = 'delayed') = (expected_on IS NOT NULL)),
  CONSTRAINT progress_claims_reason_ck CHECK ((status IN ('rejected', 'delayed')) = (status_reason IS NOT NULL)),
  CONSTRAINT progress_claims_paid_ck CHECK (num_nonnulls(paid_on, payment_reference) = CASE WHEN status = 'paid' THEN 2 ELSE 0 END)
);
CREATE INDEX progress_claims_status_idx ON progress_claims (tenant_id, status, submitted_on);
CREATE INDEX progress_claims_sub_idx ON progress_claims (sub_tenant_id, created_at);
-- Only one claim of a job can wait for an answer, so every claim starts from an amount that is certain
CREATE UNIQUE INDEX progress_claims_one_open_uq ON progress_claims (work_package_id) WHERE status = 'submitted';
CREATE TRIGGER progress_claims_updated_at BEFORE UPDATE ON progress_claims FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE payment_events
  ADD COLUMN progress_claim_id uuid,
  ADD CONSTRAINT payment_events_progress_fk FOREIGN KEY (tenant_id, progress_claim_id) REFERENCES progress_claims (tenant_id, id) ON DELETE CASCADE,
  DROP CONSTRAINT payment_events_one_ck,
  ADD CONSTRAINT payment_events_one_ck CHECK (num_nonnulls(worker_invoice_id, expense_claim_id, progress_claim_id) = 1);
CREATE INDEX payment_events_progress_idx ON payment_events (progress_claim_id, id);
