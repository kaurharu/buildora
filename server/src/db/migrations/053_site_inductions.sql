-- 053: Site inductions (I4): the safety introduction of a project. Workers sign it, and it ends after some months.
CREATE TABLE site_inductions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL,
  project_id   uuid NOT NULL UNIQUE,
  points       jsonb NOT NULL CHECK (jsonb_typeof(points) = 'array' AND jsonb_array_length(points) BETWEEN 1 AND 30), -- ["Wear a helmet", ...]
  emergency    text NOT NULL CHECK (char_length(emergency) BETWEEN 5 AND 1000), -- meeting point, first aid, who to call
  valid_months int NOT NULL CHECK (valid_months IN (3, 6, 12, 24)),
  version      int NOT NULL DEFAULT 1, -- goes up with every change
  min_version  int NOT NULL DEFAULT 1, -- signatures under an older version do not count any more
  updated_by   uuid NOT NULL REFERENCES users (id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id) ON DELETE CASCADE,
  CHECK (min_version BETWEEN 1 AND version)
);
CREATE TRIGGER site_inductions_updated_at BEFORE UPDATE ON site_inductions FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- One row for each time a person did it. The text is copied, so the record always shows what this person signed.
CREATE TABLE induction_records (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL,
  induction_id uuid NOT NULL,
  user_id      uuid NOT NULL REFERENCES users (id),
  version      int NOT NULL,
  points       jsonb NOT NULL,
  emergency    text NOT NULL,
  signed_name  text NOT NULL,
  signature    text NOT NULL CHECK (char_length(signature) <= 20000),
  signed_at    timestamptz NOT NULL DEFAULT now(),
  expires_on   date NOT NULL, -- the last day it counts
  FOREIGN KEY (tenant_id, induction_id) REFERENCES site_inductions (tenant_id, id)
);
CREATE INDEX induction_records_person_idx ON induction_records (induction_id, user_id, signed_at DESC);

-- Which notice a person already got, so nobody gets the same one twice
CREATE TABLE induction_alerts (
  induction_id uuid NOT NULL REFERENCES site_inductions (id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users (id),
  about        text NOT NULL, -- 'todo:<version>', 'soon:<date>' or 'expired:<date>'
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (induction_id, user_id, about)
);
