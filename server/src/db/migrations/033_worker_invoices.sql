-- 033: Invoices from ABN workers, made from their approved hours (F3, F4)
-- The mirror of "invoices": here a worker is the seller and the business is the buyer.
CREATE TABLE worker_invoices (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL,
  user_id         uuid NOT NULL,
  invoice_number  integer NOT NULL CHECK (invoice_number > 0), -- each worker counts their own
  status          text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'withdrawn')),
  submitted_on    date NOT NULL,
  due_on          date NOT NULL,
  withdrawn_on    date,
  payment_details text NOT NULL CHECK (char_length(payment_details) BETWEEN 5 AND 500),
  note            text CHECK (char_length(note) <= 1000),
  -- Fixed on the day it was sent, even if a name, ABN or rate changes later
  seller_name     text NOT NULL,
  seller_abn      char(11) NOT NULL CHECK (seller_abn ~ '^[0-9]{11}$'),
  seller_address  text,
  buyer_name      text NOT NULL,
  buyer_abn       char(11),
  gst_rate        numeric(4, 2) NOT NULL CHECK (gst_rate BETWEEN 0 AND 100),
  subtotal        numeric(12, 2) NOT NULL CHECK (subtotal > 0),
  gst             numeric(12, 2) NOT NULL CHECK (gst >= 0),
  total           numeric(12, 2) NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, user_id, invoice_number),
  FOREIGN KEY (user_id, tenant_id) REFERENCES memberships (user_id, tenant_id),
  CONSTRAINT worker_invoices_total_ck CHECK (total = subtotal + gst),
  CONSTRAINT worker_invoices_due_ck CHECK (due_on >= submitted_on),
  CONSTRAINT worker_invoices_withdrawn_ck CHECK ((status = 'withdrawn') = (withdrawn_on IS NOT NULL))
);
CREATE INDEX worker_invoices_status_idx ON worker_invoices (tenant_id, status, submitted_on);
CREATE TRIGGER worker_invoices_updated_at BEFORE UPDATE ON worker_invoices FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- What the invoice says, one line for each visit
CREATE TABLE worker_invoice_lines (
  tenant_id    uuid NOT NULL,
  invoice_id   uuid NOT NULL,
  sort_order   integer NOT NULL,
  work_date    date NOT NULL,
  project_id   uuid,
  project_name text NOT NULL,
  minutes      integer NOT NULL CHECK (minutes > 0),
  hourly_rate  numeric(8, 2) NOT NULL,
  amount       numeric(12, 2) NOT NULL, -- without GST
  PRIMARY KEY (invoice_id, sort_order),
  FOREIGN KEY (tenant_id, invoice_id) REFERENCES worker_invoices (tenant_id, id) ON DELETE CASCADE
);

-- The stamp on the hours: a visit points at the one invoice that bills it, so it can never be billed twice.
-- Withdrawing the invoice clears it. Hours that are not approved can never have one.
ALTER TABLE time_entries
  ADD COLUMN worker_invoice_id uuid,
  ADD CONSTRAINT time_entries_worker_invoice_fk FOREIGN KEY (tenant_id, worker_invoice_id) REFERENCES worker_invoices (tenant_id, id),
  ADD CONSTRAINT time_entries_invoiced_ck CHECK (worker_invoice_id IS NULL OR approved_at IS NOT NULL);
CREATE INDEX time_entries_worker_invoice_idx ON time_entries (worker_invoice_id) WHERE worker_invoice_id IS NOT NULL;
