-- 058: Equipment check-out and check-in with photos of its condition (G2; feature 4.3).
-- preparing: photos are being taken; out: on the site; back: returned; cancelled: it never left.
CREATE TABLE asset_checkouts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL,
  asset_id      uuid NOT NULL,
  project_id    uuid NOT NULL,
  due_back      date NOT NULL, -- the last day of its booking
  status        text NOT NULL DEFAULT 'preparing' CHECK (status IN ('preparing', 'out', 'back', 'cancelled')),
  started_by    uuid NOT NULL REFERENCES users (id),
  out_at        timestamptz,
  out_by        uuid REFERENCES users (id),
  out_condition text CHECK (out_condition IN ('good', 'worn', 'damaged')),
  out_note      text CHECK (char_length(out_note) BETWEEN 1 AND 500),
  in_at         timestamptz,
  in_by         uuid REFERENCES users (id),
  in_condition  text CHECK (in_condition IN ('good', 'worn', 'damaged')),
  in_note       text CHECK (char_length(in_note) BETWEEN 1 AND 500),
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, asset_id) REFERENCES assets (tenant_id, id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id),
  CONSTRAINT asset_checkouts_out_ck CHECK (num_nonnulls(out_at, out_by, out_condition) = CASE WHEN status IN ('out', 'back') THEN 3 ELSE 0 END),
  CONSTRAINT asset_checkouts_in_ck CHECK (num_nonnulls(in_at, in_by, in_condition) = CASE WHEN status = 'back' THEN 3 ELSE 0 END)
);
-- One machine is with one project at a time, whoever clicks first
CREATE UNIQUE INDEX asset_checkouts_one_out_uq ON asset_checkouts (asset_id) WHERE status IN ('preparing', 'out');
CREATE INDEX asset_checkouts_asset_idx ON asset_checkouts (tenant_id, asset_id, created_at);
CREATE INDEX asset_checkouts_project_idx ON asset_checkouts (tenant_id, project_id, status);

-- asset_out: photos when it left; asset_in: photos when it came back
ALTER TABLE files DROP CONSTRAINT IF EXISTS files_entity_type_check;
ALTER TABLE files ADD CONSTRAINT files_entity_type_check
  CHECK (entity_type IN ('project', 'user', 'tenant', 'licence', 'material', 'order', 'variation', 'expense_claim', 'job_expense', 'defect', 'defect_fix', 'swms', 'toolbox_talk', 'incident', 'asset_out', 'asset_in'));

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'assigned', 'shared_photo', 'shared_document', 'notice', 'delivery_problem', 'order_reply', 'order_reminder', 'order_overdue',
  'mailbox_expired', 'quote', 'variation', 'invoice', 'hours', 'roster', 'leave', 'pay',
  'expense', 'message', 'payroll_reminder', 'subcontractor', 'work_package', 'compliance', 'progress_claim', 'defect',
  'rating', 'safety', 'equipment'));
