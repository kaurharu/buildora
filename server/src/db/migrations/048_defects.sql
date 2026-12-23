-- 048: Defects (H7): something on a project that has to be put right, by a subcontractor or by the own team.
CREATE TABLE defects (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL, -- the business that runs the project
  project_id      uuid NOT NULL,
  work_package_id uuid, -- the subcontractor's job that has to put it right; empty means the own team
  sub_tenant_id   uuid REFERENCES tenants (id),
  assigned_at     timestamptz NOT NULL DEFAULT now(), -- a subcontractor sees nothing from before this moment
  title           text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 120),
  place           text CHECK (char_length(place) BETWEEN 1 AND 120),
  details         text CHECK (char_length(details) BETWEEN 1 AND 2000),
  due_on          date,
  -- open: to be put right; fixed: waits for a check; closed: checked and good, or no longer needed
  status          text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'fixed', 'closed')),
  created_by      uuid NOT NULL REFERENCES users (id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, work_package_id) REFERENCES work_packages (tenant_id, id),
  CONSTRAINT defects_sub_ck CHECK ((work_package_id IS NULL) = (sub_tenant_id IS NULL))
);
CREATE INDEX defects_project_idx ON defects (tenant_id, project_id, status, created_at);
CREATE INDEX defects_job_idx ON defects (work_package_id, status) WHERE work_package_id IS NOT NULL;
CREATE INDEX defects_sub_idx ON defects (sub_tenant_id) WHERE sub_tenant_id IS NOT NULL;
CREATE TRIGGER defects_updated_at BEFORE UPDATE ON defects FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- The story of a defect, for both businesses. Rows are only added, never changed.
CREATE TABLE defect_events (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  defect_id  uuid NOT NULL REFERENCES defects (id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('reported', 'assigned', 'fixed', 'reopened', 'closed')),
  note       text CHECK (char_length(note) BETWEEN 1 AND 500),
  user_id    uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX defect_events_defect_idx ON defect_events (defect_id, id);

-- defect: photos of the problem; defect_fix: photos of the repair
ALTER TABLE files DROP CONSTRAINT IF EXISTS files_entity_type_check;
ALTER TABLE files ADD CONSTRAINT files_entity_type_check
  CHECK (entity_type IN ('project', 'user', 'tenant', 'licence', 'material', 'order', 'variation', 'expense_claim', 'job_expense', 'defect', 'defect_fix'));
