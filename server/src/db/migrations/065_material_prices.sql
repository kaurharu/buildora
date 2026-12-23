-- 065: Supplier prices over time (E10, feature 2.23).
-- Prices of sent orders are read from the orders themselves. This table holds the two other kinds:
-- 'library' when the price of a material changes, 'quote' when the office writes down a price it was told.
CREATE TABLE material_prices (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          uuid NOT NULL,
  material_id        uuid NOT NULL,
  supplier_id        uuid,
  source             text NOT NULL CHECK (source IN ('library', 'quote')),
  day                date NOT NULL,
  unit               text NOT NULL, -- a price per box and a price per piece must never be compared
  unit_price         numeric(12, 2) NOT NULL CHECK (unit_price >= 0),
  price_includes_gst boolean NOT NULL,
  note               text CHECK (char_length(note) <= 200),
  created_by         uuid REFERENCES users (id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  CHECK (source = 'library' OR supplier_id IS NOT NULL),
  FOREIGN KEY (tenant_id, material_id) REFERENCES materials (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, supplier_id) REFERENCES suppliers (tenant_id, id)
);
CREATE INDEX material_prices_material_idx ON material_prices (tenant_id, material_id, day DESC);

-- The history starts with the prices the library has now
INSERT INTO material_prices (tenant_id, material_id, supplier_id, source, day, unit, unit_price, price_includes_gst, created_by)
SELECT m.tenant_id, m.id, m.supplier_id, 'library', (m.updated_at AT TIME ZONE 'Australia/Brisbane')::date, t.unit, m.unit_price, m.price_includes_gst, m.created_by
  FROM materials m JOIN item_types t ON t.tenant_id = m.tenant_id AND t.id = m.item_type_id
 WHERE m.unit_price IS NOT NULL;
