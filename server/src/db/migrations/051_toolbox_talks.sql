-- 051: Toolbox talks (I2): a short safety meeting on site, with the signature of everyone who was there and a photo.
CREATE TABLE toolbox_talks (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL,
  project_id  uuid NOT NULL,
  held_on     date NOT NULL,
  topic       text NOT NULL CHECK (char_length(topic) BETWEEN 2 AND 120),
  notes       text CHECK (char_length(notes) BETWEEN 1 AND 4000),
  led_by      uuid NOT NULL REFERENCES users (id),
  finished_at timestamptz, -- from then on it is a record and cannot change
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id)
);
CREATE INDEX toolbox_talks_project_idx ON toolbox_talks (tenant_id, project_id, held_on);
CREATE TRIGGER toolbox_talks_updated_at BEFORE UPDATE ON toolbox_talks FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE toolbox_attendees (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  talk_id   uuid NOT NULL REFERENCES toolbox_talks (id) ON DELETE CASCADE,
  user_id   uuid REFERENCES users (id), -- empty for a visitor or someone of a subcontractor
  name      text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  company   text CHECK (char_length(company) BETWEEN 1 AND 120),
  signature text NOT NULL CHECK (char_length(signature) BETWEEN 5 AND 20000), -- the lines of the finger, as an SVG path of 300 by 120
  signed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX toolbox_attendees_talk_idx ON toolbox_attendees (talk_id);
CREATE UNIQUE INDEX toolbox_attendees_once_uq ON toolbox_attendees (talk_id, user_id) WHERE user_id IS NOT NULL;

ALTER TABLE files DROP CONSTRAINT IF EXISTS files_entity_type_check;
ALTER TABLE files ADD CONSTRAINT files_entity_type_check
  CHECK (entity_type IN ('project', 'user', 'tenant', 'licence', 'material', 'order', 'variation', 'expense_claim', 'job_expense', 'defect', 'defect_fix', 'swms', 'toolbox_talk'));
