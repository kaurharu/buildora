-- 001: Stage 1 core tables (System Design v1.1, sections 4.3 to 4.5)

CREATE EXTENSION IF NOT EXISTS citext;

-- Keeps updated_at current on every UPDATE
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- One person, identified by one email, across the platform
CREATE TABLE users (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email                    citext NOT NULL UNIQUE,
  password_hash            text NOT NULL,
  full_name                text NOT NULL,
  preferred_name           text,
  phone                    text,
  home_address             text,
  is_platform_admin        boolean NOT NULL DEFAULT false,
  must_change_password     boolean NOT NULL DEFAULT true,
  temp_password_expires_at timestamptz,
  failed_logins            integer NOT NULL DEFAULT 0,
  locked_until             timestamptz,
  token_version            integer NOT NULL DEFAULT 0,
  status                   text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deactivated')),
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now()
);

-- One contractor business of any trade
CREATE TABLE tenants (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_name    text NOT NULL,
  abn              char(11) CHECK (abn ~ '^[0-9]{11}$'),
  status           text NOT NULL DEFAULT 'active' CHECK (status IN ('pending', 'active', 'suspended')),
  suspended_reason text,
  may_invite_subs  boolean NOT NULL DEFAULT false,
  created_by       uuid REFERENCES users (id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'suspended' OR suspended_reason IS NOT NULL)
);
CREATE INDEX tenants_business_name_idx ON tenants (lower(business_name));

-- Platform-wide list of trades, managed by the Platform Admin
CREATE TABLE trade_categories (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL,
  status     text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX trade_categories_name_uq ON trade_categories (lower(name));

-- Which trades a tenant does
CREATE TABLE tenant_trades (
  tenant_id         uuid NOT NULL REFERENCES tenants (id),
  trade_category_id uuid NOT NULL REFERENCES trade_categories (id),
  PRIMARY KEY (tenant_id, trade_category_id)
);
CREATE INDEX tenant_trades_trade_idx ON tenant_trades (trade_category_id);

-- A user's role in one tenant
CREATE TABLE memberships (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users (id),
  tenant_id     uuid NOT NULL REFERENCES tenants (id),
  role          text NOT NULL CHECK (role IN ('owner', 'office_admin', 'supervisor', 'employee', 'client')),
  employee_type text CHECK (employee_type IN ('tfn', 'abn')),
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deactivated')),
  created_by    uuid REFERENCES users (id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, tenant_id),
  CHECK (employee_type IS NULL OR role = 'employee')
);
CREATE INDEX memberships_tenant_role_status_idx ON memberships (tenant_id, role, status);
CREATE INDEX memberships_user_idx ON memberships (user_id);

-- Extra details for a client inside one tenant
CREATE TABLE client_profiles (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL REFERENCES tenants (id),
  user_id        uuid NOT NULL REFERENCES users (id),
  postal_address text,
  notes          text,
  created_by     uuid REFERENCES users (id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, user_id)
);
CREATE INDEX client_profiles_user_idx ON client_profiles (user_id);

-- A job site owned by one tenant
CREATE TABLE projects (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES tenants (id),
  name            text NOT NULL,
  street          text,
  suburb          text,
  state           char(3) CHECK (state IN ('NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT')),
  postcode        char(4) CHECK (postcode ~ '^[0-9]{4}$'),
  property_type   text CHECK (property_type IN ('house', 'townhouse_duplex', 'apartment', 'extension_renovation', 'commercial', 'other')),
  ncc_class       text CHECK (ncc_class IN ('1a', '1b', '2', '3', '4', '5', '6', '7', '8', '9', '10a', '10b', '10c')),
  start_date      date NOT NULL,
  target_end_date date NOT NULL,
  notes           text,
  crew_needed     smallint CHECK (crew_needed BETWEEN 0 AND 999),
  status          text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'in_progress', 'completed', 'closed')),
  jobs_total      integer NOT NULL DEFAULT 0,
  jobs_done       integer NOT NULL DEFAULT 0,
  progress_pct    smallint NOT NULL DEFAULT 0 CHECK (progress_pct BETWEEN 0 AND 100),
  completed_at    timestamptz,
  closed_at       timestamptz,
  created_by      uuid REFERENCES users (id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  CHECK (target_end_date >= start_date)
);
CREATE INDEX projects_tenant_status_idx ON projects (tenant_id, status);
CREATE INDEX projects_tenant_name_idx ON projects (tenant_id, lower(name));
CREATE INDEX projects_tenant_suburb_idx ON projects (tenant_id, lower(suburb));

-- Gives a supervisor, worker or client access to one project
CREATE TABLE project_assignments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL,
  project_id      uuid NOT NULL,
  user_id         uuid NOT NULL REFERENCES users (id),
  role_on_project text NOT NULL CHECK (role_on_project IN ('supervisor', 'worker', 'client')),
  status          text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_by      uuid REFERENCES users (id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, user_id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX project_assignments_user_status_idx ON project_assignments (user_id, status);
CREATE INDEX project_assignments_tenant_project_idx ON project_assignments (tenant_id, project_id);

-- Ordered phases of a project
CREATE TABLE stages (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL,
  project_id   uuid NOT NULL,
  name         text NOT NULL,
  sort_order   integer NOT NULL,
  jobs_total   integer NOT NULL DEFAULT 0,
  jobs_done    integer NOT NULL DEFAULT 0,
  progress_pct smallint NOT NULL DEFAULT 0 CHECK (progress_pct BETWEEN 0 AND 100),
  created_by   uuid REFERENCES users (id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  CONSTRAINT stages_order_uq UNIQUE (project_id, sort_order) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX stages_tenant_project_idx ON stages (tenant_id, project_id);

-- Ordered checklist items inside a stage
CREATE TABLE jobs (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL,
  project_id uuid NOT NULL,
  stage_id   uuid NOT NULL,
  title      text NOT NULL,
  sort_order integer NOT NULL,
  is_done    boolean NOT NULL DEFAULT false,
  done_at    timestamptz,
  done_by    uuid REFERENCES users (id),
  created_by uuid REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT jobs_order_uq UNIQUE (stage_id, sort_order) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (tenant_id, stage_id) REFERENCES stages (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id) ON DELETE CASCADE,
  CHECK (is_done = (done_at IS NOT NULL))
);
CREATE INDEX jobs_project_done_idx ON jobs (project_id, is_done);
CREATE INDEX jobs_tenant_stage_idx ON jobs (tenant_id, stage_id);
CREATE INDEX jobs_done_by_idx ON jobs (done_by);

-- Invitation message wording per role, edited by the Platform Admin
CREATE TABLE invitation_templates (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role_key   text NOT NULL UNIQUE CHECK (role_key IN ('owner', 'office_admin', 'supervisor', 'employee', 'client', 'invited_subcontractor')),
  role_name  text NOT NULL,
  intro_line text NOT NULL,
  body       text NOT NULL,
  updated_by uuid REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- updated_at triggers
CREATE TRIGGER users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER tenants_updated_at BEFORE UPDATE ON tenants FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trade_categories_updated_at BEFORE UPDATE ON trade_categories FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER memberships_updated_at BEFORE UPDATE ON memberships FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER client_profiles_updated_at BEFORE UPDATE ON client_profiles FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER projects_updated_at BEFORE UPDATE ON projects FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER project_assignments_updated_at BEFORE UPDATE ON project_assignments FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER stages_updated_at BEFORE UPDATE ON stages FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER jobs_updated_at BEFORE UPDATE ON jobs FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER invitation_templates_updated_at BEFORE UPDATE ON invitation_templates FOR EACH ROW EXECUTE FUNCTION set_updated_at();
