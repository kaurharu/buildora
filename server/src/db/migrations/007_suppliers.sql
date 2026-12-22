-- 007: Suppliers (A7, E1, E12; features 2.1 to 2.3 and 2.24). A supplier is a record, not a user:
-- no login. Each contractor keeps its own private list, so the same shop may exist in two businesses.
CREATE TABLE suppliers (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES tenants (id),
  business_name text NOT NULL CHECK (char_length(business_name) BETWEEN 2 AND 120),
  contact_name  text CHECK (char_length(contact_name) <= 120),
  business_type text CHECK (char_length(business_type) <= 80),
  products      text CHECK (char_length(products) <= 1000),
  email         citext NOT NULL CHECK (char_length(email::text) <= 254),
  phone         text CHECK (char_length(phone) <= 30),
  abn           char(11) CHECK (abn ~ '^[0-9]{11}$'),
  address       text CHECK (char_length(address) <= 300),
  notes         text CHECK (char_length(notes) <= 2000),
  -- Archived instead of deleted, so old orders keep their supplier
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_by    uuid REFERENCES users (id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);
-- One name once per business; it also serves the alphabetical list
CREATE UNIQUE INDEX suppliers_name_uq ON suppliers (tenant_id, lower(business_name));
CREATE TRIGGER suppliers_updated_at BEFORE UPDATE ON suppliers FOR EACH ROW EXECUTE FUNCTION set_updated_at();
