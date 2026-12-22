-- 017: One budget per project, split by cost code (1.11, CR-07). Every amount is without GST.
-- Only what was planned is stored here. What was spent is calculated from orders and invoices.
CREATE TABLE project_budgets (
  project_id      uuid PRIMARY KEY, -- one budget per project
  tenant_id       uuid NOT NULL,
  target_amount   numeric(12, 2) NOT NULL CHECK (target_amount > 0),
  contract_price  numeric(12, 2) CHECK (contract_price > 0),
  -- Extra money kept for surprises, on top of the target
  contingency_pct numeric(4, 1) NOT NULL DEFAULT 0 CHECK (contingency_pct BETWEEN 0 AND 50),
  created_by      uuid REFERENCES users (id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, project_id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id) ON DELETE CASCADE
);
CREATE TRIGGER project_budgets_updated_at BEFORE UPDATE ON project_budgets FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE budget_lines (
  tenant_id     uuid NOT NULL,
  project_id    uuid NOT NULL,
  cost_code_id  uuid NOT NULL,
  target_amount numeric(12, 2) NOT NULL CHECK (target_amount > 0),
  PRIMARY KEY (project_id, cost_code_id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES project_budgets (tenant_id, project_id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, cost_code_id) REFERENCES cost_codes (tenant_id, id)
);
CREATE INDEX budget_lines_cost_code_idx ON budget_lines (tenant_id, cost_code_id);
