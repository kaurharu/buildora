-- 070: Settings of a business, plans of the platform, and personal documents of staff (3.21)

-- BR-06: how many points behind the plan a project may be before it turns yellow and red
ALTER TABLE tenants
  ADD COLUMN health_green_gap  smallint NOT NULL DEFAULT 5,
  ADD COLUMN health_yellow_gap smallint NOT NULL DEFAULT 15,
  ADD CONSTRAINT tenants_health_gaps_ck CHECK (health_green_gap >= 0 AND health_yellow_gap > health_green_gap AND health_yellow_gap <= 60);

-- What a business pays Buildora. The money itself moves outside the app; the Platform Admin notes it here.
CREATE TABLE plans (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 60),
  description text CHECK (char_length(description) <= 300),
  month_price numeric(8,2) NOT NULL CHECK (month_price >= 0), -- with GST
  status      text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX plans_name_uq ON plans (lower(name));
CREATE TRIGGER plans_updated_at BEFORE UPDATE ON plans FOR EACH ROW EXECUTE FUNCTION set_updated_at();
ALTER TABLE tenants
  ADD COLUMN plan_id    uuid REFERENCES plans (id),
  ADD COLUMN paid_until date,
  ADD CONSTRAINT tenants_paid_ck CHECK (paid_until IS NULL OR plan_id IS NOT NULL);

-- A contract, letter or certificate of one person. The person and the office see it, nobody else.
CREATE TABLE person_documents (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL,
  user_id     uuid NOT NULL, -- whose document it is
  file_id     uuid NOT NULL UNIQUE REFERENCES files (id),
  title       text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 120),
  category    text NOT NULL CHECK (category IN ('contract', 'letter', 'certificate', 'other')),
  uploaded_by uuid NOT NULL REFERENCES users (id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (user_id, tenant_id) REFERENCES memberships (user_id, tenant_id)
);
CREATE INDEX person_documents_person_idx ON person_documents (tenant_id, user_id, created_at DESC);
ALTER TABLE files DROP CONSTRAINT IF EXISTS files_entity_type_check;
ALTER TABLE files ADD CONSTRAINT files_entity_type_check
  CHECK (entity_type IN ('project', 'user', 'tenant', 'licence', 'material', 'order', 'variation', 'expense_claim', 'job_expense', 'defect', 'defect_fix', 'swms', 'toolbox_talk', 'incident', 'asset_out', 'asset_in', 'asset_check', 'diary', 'person'));
