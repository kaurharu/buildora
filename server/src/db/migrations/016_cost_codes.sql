-- 016: Cost codes (1.11, CR-07). Each business keeps its own list, for example "03 Frame".
-- Budgets, orders and invoices point at these rows, so every dollar lands under the same headings.
CREATE TABLE cost_codes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES tenants (id),
  -- Text, not a number: "03" must keep its zero, and "03.1" or "FR-2" are allowed
  code       text NOT NULL CHECK (code ~ '^[0-9A-Z][0-9A-Z.-]{0,9}$'),
  name       text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 60),
  -- Archived instead of deleted, so old budgets keep their headings
  status     text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_by uuid REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  CONSTRAINT cost_codes_code_uq UNIQUE (tenant_id, code)
);
CREATE TRIGGER cost_codes_updated_at BEFORE UPDATE ON cost_codes FOR EACH ROW EXECUTE FUNCTION set_updated_at();
