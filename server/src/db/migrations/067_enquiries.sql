-- 067: Enquiries between contractors (5.16): "Can you do this job?" to a business from the directory.
-- One record with two sides. Each side reads it through its own tenant id, and sees the other's public name only.
CREATE TABLE enquiries (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_tenant_id uuid NOT NULL REFERENCES tenants (id),
  to_tenant_id   uuid NOT NULL REFERENCES tenants (id),
  subject        text NOT NULL CHECK (char_length(subject) BETWEEN 3 AND 100),
  place          text CHECK (char_length(place) <= 80),
  needed_from    date,
  closed_at      timestamptz,
  closed_by_tenant_id uuid REFERENCES tenants (id),
  -- The newest message each side has seen
  from_read_id   bigint NOT NULL DEFAULT 0,
  to_read_id     bigint NOT NULL DEFAULT 0,
  created_by     uuid REFERENCES users (id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (from_tenant_id <> to_tenant_id),
  CHECK ((closed_at IS NULL) = (closed_by_tenant_id IS NULL)),
  CHECK (closed_by_tenant_id IN (from_tenant_id, to_tenant_id))
);
-- One open enquiry at a time to the same business
CREATE UNIQUE INDEX enquiries_open_uq ON enquiries (from_tenant_id, to_tenant_id) WHERE closed_at IS NULL;
CREATE INDEX enquiries_from_idx ON enquiries (from_tenant_id, created_at DESC);
CREATE INDEX enquiries_to_idx ON enquiries (to_tenant_id, created_at DESC);

CREATE TABLE enquiry_messages (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  enquiry_id uuid NOT NULL REFERENCES enquiries (id) ON DELETE CASCADE,
  tenant_id  uuid NOT NULL REFERENCES tenants (id), -- the business that wrote it
  author_id  uuid REFERENCES users (id),
  body       text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX enquiry_messages_enquiry_idx ON enquiry_messages (enquiry_id, id);

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'assigned', 'shared_photo', 'shared_document', 'notice', 'delivery_problem', 'order_reply', 'order_reminder', 'order_overdue',
  'mailbox_expired', 'quote', 'variation', 'invoice', 'hours', 'roster', 'leave', 'pay',
  'expense', 'message', 'payroll_reminder', 'subcontractor', 'work_package', 'compliance', 'progress_claim', 'defect',
  'rating', 'safety', 'equipment', 'forecast', 'enquiry'));
