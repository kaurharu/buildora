-- 057: Asset bookings (G1; feature 4.2). A machine is promised to one project from the first to the last day.
-- btree_gist lets one constraint compare an id (=) and a range of days (&&) together.
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE asset_bookings (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL,
  asset_id   uuid NOT NULL,
  project_id uuid NOT NULL,
  first_day  date NOT NULL,
  last_day   date NOT NULL, -- the machine is still in use on this day
  note       text CHECK (char_length(note) BETWEEN 1 AND 200),
  created_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, asset_id) REFERENCES assets (tenant_id, id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id),
  CONSTRAINT asset_bookings_days_ck CHECK (last_day >= first_day),
  -- Two bookings of one machine can never share a day, even when two people save at the same moment
  CONSTRAINT asset_bookings_no_overlap EXCLUDE USING gist (asset_id WITH =, daterange(first_day, last_day, '[]') WITH &&)
);
CREATE INDEX asset_bookings_days_idx ON asset_bookings (tenant_id, last_day, first_day);
CREATE INDEX asset_bookings_project_idx ON asset_bookings (tenant_id, project_id);
