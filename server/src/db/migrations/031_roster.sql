-- 031: Roster (3.5): who is planned to work where, and when
-- Plain day and time, as written on the wall of the site shed. Hours that were really worked are in time_entries.
CREATE TABLE roster_shifts (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL,
  user_id    uuid NOT NULL,
  project_id uuid NOT NULL,
  work_date  date NOT NULL,
  starts_at  time NOT NULL,
  ends_at    time NOT NULL,
  note       text CHECK (char_length(note) <= 200),
  created_by uuid REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (user_id, tenant_id) REFERENCES memberships (user_id, tenant_id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT roster_shifts_order_ck CHECK (ends_at > starts_at)
);
CREATE INDEX roster_shifts_tenant_date_idx ON roster_shifts (tenant_id, work_date);
CREATE INDEX roster_shifts_user_date_idx ON roster_shifts (tenant_id, user_id, work_date);
CREATE INDEX roster_shifts_project_idx ON roster_shifts (tenant_id, project_id);

-- New kinds of notification for the rest of Stage 5
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'assigned', 'shared_photo', 'shared_document', 'notice', 'delivery_problem',
  'order_reply', 'order_reminder', 'order_overdue', 'mailbox_expired', 'quote', 'variation', 'invoice', 'hours',
  'roster', 'leave', 'pay', 'expense', 'message', 'payroll_reminder'));
