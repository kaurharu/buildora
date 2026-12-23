-- 035: Expense claims with receipts (3.23, F11)
-- Each business makes its own categories (CT-05). The cost code says where the money lands in a project's budget.
CREATE TABLE expense_categories (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES tenants (id),
  name         text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 60),
  cost_code_id uuid,
  status       text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, cost_code_id) REFERENCES cost_codes (tenant_id, id)
);
CREATE UNIQUE INDEX expense_categories_name_uq ON expense_categories (tenant_id, lower(name));
CREATE TRIGGER expense_categories_updated_at BEFORE UPDATE ON expense_categories FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE expense_claims (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL,
  user_id         uuid NOT NULL,
  project_id      uuid NOT NULL,
  category_id     uuid NOT NULL,
  spent_on        date NOT NULL,
  description     text NOT NULL CHECK (char_length(description) BETWEEN 2 AND 300),
  amount          numeric(12, 2) NOT NULL CHECK (amount > 0), -- what was paid, with GST
  gst_amount      numeric(12, 2) NOT NULL CHECK (gst_amount >= 0 AND gst_amount < amount), -- the GST inside it
  payment_details text NOT NULL CHECK (char_length(payment_details) BETWEEN 5 AND 500),
  status          text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted')), -- only its owner sees a draft
  submitted_on    date,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (user_id, tenant_id) REFERENCES memberships (user_id, tenant_id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id),
  FOREIGN KEY (tenant_id, category_id) REFERENCES expense_categories (tenant_id, id),
  CONSTRAINT expense_claims_submitted_ck CHECK ((status = 'draft') = (submitted_on IS NULL))
);
CREATE INDEX expense_claims_user_idx ON expense_claims (tenant_id, user_id, created_at);
CREATE INDEX expense_claims_status_idx ON expense_claims (tenant_id, status, submitted_on);
CREATE INDEX expense_claims_project_idx ON expense_claims (tenant_id, project_id);
CREATE TRIGGER expense_claims_updated_at BEFORE UPDATE ON expense_claims FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE files DROP CONSTRAINT IF EXISTS files_entity_type_check;
ALTER TABLE files ADD CONSTRAINT files_entity_type_check
  CHECK (entity_type IN ('project', 'user', 'tenant', 'licence', 'material', 'order', 'variation', 'expense_claim'));
