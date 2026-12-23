-- 056: Asset register (G1; features 4.1). Machines, vehicles and tools a business owns.
-- Every asset gets a short number (A-001) from a counter on the tenant row, for the label on the machine.
ALTER TABLE tenants ADD COLUMN last_asset_number integer NOT NULL DEFAULT 0;

CREATE TABLE assets (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL REFERENCES tenants (id),
  asset_number   integer NOT NULL CHECK (asset_number > 0),
  name           text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  category       text NOT NULL CHECK (category IN ('vehicle', 'machine', 'power_tool', 'hand_tool', 'access', 'other')),
  make_model     text CHECK (char_length(make_model) BETWEEN 1 AND 120),
  serial_number  text CHECK (char_length(serial_number) BETWEEN 1 AND 60), -- also the rego of a vehicle
  purchased_on   date,
  purchase_price numeric(12, 2) CHECK (purchase_price >= 0), -- AUD without GST
  kept_at        text CHECK (char_length(kept_at) BETWEEN 1 AND 120), -- where it stands when nobody uses it
  notes          text CHECK (char_length(notes) BETWEEN 1 AND 2000),
  -- Archived when sold or broken, never deleted, so its history stays
  status         text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_by     uuid REFERENCES users (id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, asset_number)
);
-- The same serial number twice is the same machine typed in twice
CREATE UNIQUE INDEX assets_serial_uq ON assets (tenant_id, lower(serial_number)) WHERE serial_number IS NOT NULL;
CREATE INDEX assets_list_idx ON assets (tenant_id, status, category, asset_number);
CREATE TRIGGER assets_updated_at BEFORE UPDATE ON assets FOR EACH ROW EXECUTE FUNCTION set_updated_at();
