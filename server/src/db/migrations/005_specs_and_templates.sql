-- 005: Area and dimensions (1.4), interior and exterior specifications (1.5, 1.6),
-- and saved stage lists (1.7, FR-STG-04)

-- Area and dimensions of the site and the build
ALTER TABLE projects
  ADD COLUMN land_area_m2  numeric(10, 2) CHECK (land_area_m2 > 0),
  ADD COLUMN floor_area_m2 numeric(10, 2) CHECK (floor_area_m2 > 0),
  ADD COLUMN frontage_m    numeric(8, 2) CHECK (frontage_m > 0),
  ADD COLUMN depth_m       numeric(8, 2) CHECK (depth_m > 0),
  ADD COLUMN storeys       smallint CHECK (storeys BETWEEN 1 AND 99),
  ADD COLUMN bedrooms      smallint CHECK (bedrooms BETWEEN 0 AND 99),
  ADD COLUMN bathrooms     smallint CHECK (bathrooms BETWEEN 0 AND 99),
  ADD COLUMN car_spaces    smallint CHECK (car_spaces BETWEEN 0 AND 99);

-- One line of the specification: "Interior · Flooring · Engineered oak, 14 mm, living areas"
CREATE TABLE project_spec_items (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL,
  project_id  uuid NOT NULL,
  side        text NOT NULL CHECK (side IN ('interior', 'exterior')),
  category    text NOT NULL CHECK (char_length(category) BETWEEN 2 AND 60),
  description text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 500),
  sort_order  integer NOT NULL,
  created_by  uuid REFERENCES users (id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX project_spec_items_project_idx ON project_spec_items (tenant_id, project_id, side, sort_order);
CREATE TRIGGER project_spec_items_updated_at BEFORE UPDATE ON project_spec_items FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- A contractor's saved stage list. Applying one copies its stages and jobs into a project,
-- so later edits to the template never change existing projects.
CREATE TABLE stage_templates (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES tenants (id),
  name       text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
  created_by uuid REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);
CREATE UNIQUE INDEX stage_templates_name_uq ON stage_templates (tenant_id, lower(name));
CREATE TRIGGER stage_templates_updated_at BEFORE UPDATE ON stage_templates FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- One stage of a template with its job titles in order
CREATE TABLE stage_template_items (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL,
  template_id uuid NOT NULL,
  stage_name  text NOT NULL CHECK (char_length(stage_name) BETWEEN 1 AND 80),
  sort_order  integer NOT NULL,
  job_titles  jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(job_titles) = 'array'),
  FOREIGN KEY (tenant_id, template_id) REFERENCES stage_templates (tenant_id, id) ON DELETE CASCADE,
  UNIQUE (template_id, sort_order)
);
