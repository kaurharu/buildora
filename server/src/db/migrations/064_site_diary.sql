-- 064: The site diary (1.24): what happened on a site on one day
CREATE TABLE diary_entries (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL,
  project_id uuid NOT NULL,
  day        date NOT NULL,
  weather    text CHECK (weather IN ('sunny', 'cloudy', 'rain', 'storm', 'windy', 'hot', 'cold')),
  notes      text NOT NULL CHECK (char_length(notes) BETWEEN 2 AND 8000),
  hours_lost numeric(3, 1) CHECK (hours_lost BETWEEN 0 AND 24), -- for example because of rain
  written_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id)
);
CREATE INDEX diary_entries_project_idx ON diary_entries (tenant_id, project_id, day DESC);
CREATE INDEX diary_entries_day_idx ON diary_entries (tenant_id, day DESC);
CREATE TRIGGER diary_entries_updated_at BEFORE UPDATE ON diary_entries FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE files DROP CONSTRAINT IF EXISTS files_entity_type_check;
ALTER TABLE files ADD CONSTRAINT files_entity_type_check
  CHECK (entity_type IN ('project', 'user', 'tenant', 'licence', 'material', 'order', 'variation', 'expense_claim', 'job_expense', 'defect', 'defect_fix', 'swms', 'toolbox_talk', 'incident', 'asset_out', 'asset_in', 'asset_check', 'diary'));
