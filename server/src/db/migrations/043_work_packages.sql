-- 043: Trades on a project (CR-06): who does the painting, for what price, when, and in which stage.
-- One trade can have several rows, for example two carpenters with a different scope of work.
CREATE TABLE work_packages (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid NOT NULL REFERENCES tenants (id),
  project_id        uuid NOT NULL,
  trade_category_id uuid NOT NULL REFERENCES trade_categories (id),
  sub_tenant_id     uuid, -- empty: nobody yet, or our own team
  stage_id          uuid,
  cost_code_id      uuid,
  scope             text CHECK (char_length(scope) <= 4000),
  starts_on         date,
  ends_on           date,
  agreed_price      numeric(12, 2) CHECK (agreed_price > 0), -- without GST
  -- The part of each payment that is kept back until the work is proven good
  retention_pct     numeric(4, 1) NOT NULL DEFAULT 0 CHECK (retention_pct BETWEEN 0 AND 20),
  -- planned: a subcontractor is chosen, and does not know about it yet
  status            text NOT NULL DEFAULT 'not_assigned' CHECK (status IN ('not_assigned', 'in_house', 'planned')),
  created_by        uuid REFERENCES users (id),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, stage_id) REFERENCES stages (tenant_id, id) ON DELETE SET NULL (stage_id),
  FOREIGN KEY (tenant_id, cost_code_id) REFERENCES cost_codes (tenant_id, id),
  -- Only a contractor on this business's own list
  FOREIGN KEY (tenant_id, sub_tenant_id) REFERENCES tenant_subcontractors (main_tenant_id, sub_tenant_id),
  CHECK (ends_on >= starts_on),
  CONSTRAINT work_packages_sub_ck CHECK ((sub_tenant_id IS NULL) = (status IN ('not_assigned', 'in_house')))
);
CREATE INDEX work_packages_project_idx ON work_packages (tenant_id, project_id);
CREATE INDEX work_packages_sub_idx ON work_packages (sub_tenant_id) WHERE sub_tenant_id IS NOT NULL;
CREATE INDEX work_packages_stage_idx ON work_packages (stage_id) WHERE stage_id IS NOT NULL;
CREATE TRIGGER work_packages_updated_at BEFORE UPDATE ON work_packages FOR EACH ROW EXECUTE FUNCTION set_updated_at();
