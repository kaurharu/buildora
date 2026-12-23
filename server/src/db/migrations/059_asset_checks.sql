-- 059: Services and papers of assets (G3; features 4.4 to 4.6), with the day each one is due next.
CREATE TABLE asset_checks (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL,
  asset_id      uuid NOT NULL,
  -- service: work on the machine; paper: a document with a last valid day, such as the rego
  kind          text NOT NULL CHECK (kind IN ('service', 'paper')),
  title         text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 80),
  due_on        date NOT NULL,
  repeat_months integer CHECK (repeat_months BETWEEN 1 AND 120),
  -- The due day the office was already told about, so nobody hears it twice. A new due day starts again.
  told_soon_for date,
  told_late_for date,
  removed_at    timestamptz, -- removed from the list; its history stays
  created_by    uuid NOT NULL REFERENCES users (id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, asset_id) REFERENCES assets (tenant_id, id)
);
CREATE INDEX asset_checks_asset_idx ON asset_checks (tenant_id, asset_id) WHERE removed_at IS NULL;
CREATE INDEX asset_checks_due_idx ON asset_checks (due_on) WHERE removed_at IS NULL;

-- Every service and renewal that was done. Rows are only added, never changed.
CREATE TABLE asset_check_log (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  check_id   uuid NOT NULL REFERENCES asset_checks (id),
  due_on     date NOT NULL, -- when it was due
  done_on    date NOT NULL,
  note       text CHECK (char_length(note) BETWEEN 1 AND 500),
  done_by    uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX asset_check_log_idx ON asset_check_log (check_id, done_on);

ALTER TABLE files DROP CONSTRAINT IF EXISTS files_entity_type_check;
ALTER TABLE files ADD CONSTRAINT files_entity_type_check
  CHECK (entity_type IN ('project', 'user', 'tenant', 'licence', 'material', 'order', 'variation', 'expense_claim', 'job_expense', 'defect', 'defect_fix', 'swms', 'toolbox_talk', 'incident', 'asset_out', 'asset_in', 'asset_check'));
