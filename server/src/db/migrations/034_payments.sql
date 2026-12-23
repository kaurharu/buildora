-- 034: Approve, pay or delay a worker's invoice (F4, F5)
ALTER TABLE worker_invoices
  ADD COLUMN status_reason     text CHECK (char_length(status_reason) BETWEEN 3 AND 300), -- why it was rejected or delayed
  ADD COLUMN rejected_on       date,
  ADD COLUMN expected_on       date, -- the new day a delayed payment is promised for
  ADD COLUMN paid_on           date,
  ADD COLUMN payment_reference text CHECK (char_length(payment_reference) BETWEEN 2 AND 60);
ALTER TABLE worker_invoices DROP CONSTRAINT worker_invoices_status_check;
ALTER TABLE worker_invoices
  ADD CONSTRAINT worker_invoices_status_check CHECK (status IN ('submitted', 'approved', 'rejected', 'delayed', 'paid', 'withdrawn')),
  ADD CONSTRAINT worker_invoices_rejected_ck CHECK ((status = 'rejected') = (rejected_on IS NOT NULL)),
  ADD CONSTRAINT worker_invoices_delayed_ck CHECK ((status = 'delayed') = (expected_on IS NOT NULL)),
  ADD CONSTRAINT worker_invoices_reason_ck CHECK ((status IN ('rejected', 'delayed')) = (status_reason IS NOT NULL)),
  ADD CONSTRAINT worker_invoices_paid_ck CHECK (num_nonnulls(paid_on, payment_reference) = CASE WHEN status = 'paid' THEN 2 ELSE 0 END);

-- Every step a payment went through, in order. Rows are only added, never changed.
CREATE TABLE payment_events (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id         uuid NOT NULL,
  worker_invoice_id uuid NOT NULL,
  status            text NOT NULL,
  on_date           date,  -- the day it was paid, or is now expected
  reference         text,
  reason            text,
  actor_id          uuid NOT NULL REFERENCES users (id),
  created_at        timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, worker_invoice_id) REFERENCES worker_invoices (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX payment_events_invoice_idx ON payment_events (worker_invoice_id, id);
-- Invoices sent before this step start their story too
INSERT INTO payment_events (tenant_id, worker_invoice_id, status, actor_id, created_at)
SELECT tenant_id, id, 'submitted', user_id, created_at FROM worker_invoices ORDER BY created_at;
