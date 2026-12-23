-- 061: The office's own events, such as an inspection (K6). Everything else in the calendar is read from its own table.
CREATE TABLE calendar_events (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES tenants (id),
  project_id uuid, -- empty: not about one project
  title      text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 120),
  day        date NOT NULL,
  start_time time, -- empty: any time that day
  notes      text CHECK (char_length(notes) BETWEEN 1 AND 1000),
  created_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX calendar_events_day_idx ON calendar_events (tenant_id, day);
CREATE TRIGGER calendar_events_updated_at BEFORE UPDATE ON calendar_events FOR EACH ROW EXECUTE FUNCTION set_updated_at();
