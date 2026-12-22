-- 025: Tax invoices to clients (6.13, K1)
ALTER TABLE tenants ADD COLUMN last_invoice_number integer NOT NULL DEFAULT 0;

CREATE TABLE invoices (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES tenants (id),
  project_id      uuid NOT NULL,
  client_id       uuid NOT NULL,
  status          text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'issued')),
  due_on          date NOT NULL,
  notes           text CHECK (char_length(notes) <= 2000),
  payment_details text CHECK (char_length(payment_details) <= 500),
  -- Filled in when the invoice is issued and never changed after that: a tax invoice must stay as the client got it,
  -- even if the business later changes its name, address or GST registration.
  -- A draft has no number, so a deleted draft leaves no gap.
  invoice_number  integer CHECK (invoice_number > 0),
  issued_on       date,
  gst_rate        numeric(4, 2) CHECK (gst_rate BETWEEN 0 AND 100),
  seller_name     text,
  seller_abn      text CHECK (seller_abn ~ '^[0-9]{11}$'),
  seller_address  text,
  buyer_name      text,
  job_name        text,
  job_address     text,
  created_by      uuid REFERENCES users (id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, invoice_number),
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (client_id, tenant_id) REFERENCES memberships (user_id, tenant_id),
  CONSTRAINT invoices_issued_ck CHECK (
    status = 'draft' OR num_nulls(invoice_number, issued_on, gst_rate, seller_name, seller_abn, buyer_name, job_name) = 0),
  CONSTRAINT invoices_due_ck CHECK (due_on >= issued_on)
);
CREATE INDEX invoices_project_idx ON invoices (tenant_id, project_id);
CREATE INDEX invoices_client_idx ON invoices (tenant_id, client_id);
CREATE TRIGGER invoices_updated_at BEFORE UPDATE ON invoices FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE invoice_lines (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL,
  invoice_id  uuid NOT NULL,
  sort_order  integer NOT NULL,
  description text NOT NULL CHECK (char_length(description) BETWEEN 2 AND 200),
  amount      numeric(12, 2) NOT NULL CHECK (amount > 0), -- without GST
  UNIQUE (invoice_id, sort_order),
  FOREIGN KEY (tenant_id, invoice_id) REFERENCES invoices (tenant_id, id) ON DELETE CASCADE
);

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'assigned', 'shared_photo', 'shared_document', 'notice', 'delivery_problem',
  'order_reply', 'order_reminder', 'order_overdue', 'mailbox_expired', 'quote', 'variation', 'invoice'));
