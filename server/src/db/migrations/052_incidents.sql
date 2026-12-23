-- 052: Incident reports (I3): what happened, who saw it, photos, and the actions that stop it from happening again.
CREATE TABLE incidents (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           uuid NOT NULL,
  project_id          uuid NOT NULL,
  title               text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 120),
  severity            text NOT NULL CHECK (severity IN ('near_miss', 'minor', 'serious', 'critical')),
  happened_on         date NOT NULL,
  happened_at         time NOT NULL,
  place               text CHECK (char_length(place) BETWEEN 1 AND 120),
  description         text NOT NULL CHECK (char_length(description) BETWEEN 5 AND 4000),
  injured             text CHECK (char_length(injured) BETWEEN 1 AND 300), -- who was hurt, and how
  first_response      text CHECK (char_length(first_response) BETWEEN 1 AND 1000), -- what was done right away
  regulator_told_on   date, -- the state's WHS regulator has to hear about a serious one immediately
  regulator_reference text CHECK (char_length(regulator_reference) BETWEEN 1 AND 60),
  status              text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  reported_by         uuid NOT NULL REFERENCES users (id),
  closed_at           timestamptz,
  closed_by           uuid REFERENCES users (id),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id),
  CONSTRAINT incidents_closed_ck CHECK (num_nonnulls(closed_at, closed_by) = CASE WHEN status = 'closed' THEN 2 ELSE 0 END),
  CONSTRAINT incidents_regulator_ck CHECK (regulator_reference IS NULL OR regulator_told_on IS NOT NULL)
);
CREATE INDEX incidents_project_idx ON incidents (tenant_id, project_id, status, happened_on);
CREATE TRIGGER incidents_updated_at BEFORE UPDATE ON incidents FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE incident_witnesses (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id uuid NOT NULL REFERENCES incidents (id),
  name        text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  contact     text CHECK (char_length(contact) BETWEEN 1 AND 120),
  statement   text CHECK (char_length(statement) BETWEEN 1 AND 2000),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX incident_witnesses_idx ON incident_witnesses (incident_id);

CREATE TABLE incident_actions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id uuid NOT NULL REFERENCES incidents (id),
  task        text NOT NULL CHECK (char_length(task) BETWEEN 2 AND 300),
  assigned_to uuid NOT NULL REFERENCES users (id),
  due_on      date NOT NULL,
  done_at     timestamptz,
  done_by     uuid REFERENCES users (id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT incident_actions_done_ck CHECK ((done_at IS NULL) = (done_by IS NULL))
);
CREATE INDEX incident_actions_idx ON incident_actions (incident_id);

ALTER TABLE files DROP CONSTRAINT IF EXISTS files_entity_type_check;
ALTER TABLE files ADD CONSTRAINT files_entity_type_check
  CHECK (entity_type IN ('project', 'user', 'tenant', 'licence', 'material', 'order', 'variation', 'expense_claim', 'job_expense', 'defect', 'defect_fix', 'swms', 'toolbox_talk', 'incident'));
