-- 028: Clock in and out with GPS (F1, 3.4)
-- How close to the map pin a worker must be. Existing projects start with 150 metres.
ALTER TABLE projects ADD COLUMN geofence_m integer NOT NULL DEFAULT 150 CHECK (geofence_m BETWEEN 50 AND 1000);

-- One row per visit to a site: clocked in, and later clocked out.
-- Only the distance from the pin is kept, never the worker's position.
CREATE TABLE time_entries (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL,
  project_id     uuid NOT NULL,
  user_id        uuid NOT NULL,
  work_date      date NOT NULL,
  clocked_in_at  timestamptz NOT NULL DEFAULT now(),
  in_distance_m  integer CHECK (in_distance_m >= 0),
  clocked_out_at timestamptz,
  out_distance_m integer CHECK (out_distance_m >= 0),
  -- Worked out when clocking out: true = on site, false = away from the site, null = location not known
  out_on_site    boolean,
  break_minutes  smallint NOT NULL DEFAULT 0 CHECK (break_minutes BETWEEN 0 AND 240),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id),
  FOREIGN KEY (user_id, tenant_id) REFERENCES memberships (user_id, tenant_id),
  CONSTRAINT time_entries_order_ck CHECK (clocked_out_at >= clocked_in_at),
  CONSTRAINT time_entries_out_ck CHECK (clocked_out_at IS NOT NULL OR (out_distance_m IS NULL AND out_on_site IS NULL AND break_minutes = 0))
);
-- A person can be clocked in only once at a time, even if they tap twice
CREATE UNIQUE INDEX time_entries_open_uq ON time_entries (tenant_id, user_id) WHERE clocked_out_at IS NULL;
CREATE INDEX time_entries_user_date_idx ON time_entries (tenant_id, user_id, work_date);
CREATE INDEX time_entries_project_date_idx ON time_entries (tenant_id, project_id, work_date);
CREATE TRIGGER time_entries_updated_at BEFORE UPDATE ON time_entries FOR EACH ROW EXECUTE FUNCTION set_updated_at();
