-- 010: Orders to suppliers (E4, features 2.8, 2.16 and 2.17)

-- Each business counts its own orders: PO-0001, PO-0002...
ALTER TABLE tenants ADD COLUMN last_order_number integer NOT NULL DEFAULT 0;

CREATE TABLE orders (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES tenants (id),
  order_number integer NOT NULL CHECK (order_number > 0),
  supplier_id  uuid NOT NULL,
  project_id   uuid NOT NULL,
  deliver_on   date NOT NULL,
  time_of_day  text NOT NULL DEFAULT 'any' CHECK (time_of_day IN ('any', 'morning', 'afternoon')),
  notes        text CHECK (char_length(notes) <= 2000),
  status       text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'replied', 'confirmed', 'dispatched', 'delivered')),
  created_by   uuid REFERENCES users (id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, order_number),
  FOREIGN KEY (tenant_id, supplier_id) REFERENCES suppliers (tenant_id, id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id)
);
CREATE INDEX orders_project_idx ON orders (tenant_id, project_id);
CREATE INDEX orders_supplier_idx ON orders (tenant_id, supplier_id);
CREATE INDEX orders_status_idx ON orders (tenant_id, status, deliver_on);
CREATE TRIGGER orders_updated_at BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- name, unit and price are copied from the material, so a later price change never rewrites an old order
CREATE TABLE order_items (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          uuid NOT NULL,
  order_id           uuid NOT NULL,
  material_id        uuid NOT NULL,
  sort_order         integer NOT NULL,
  name               text NOT NULL,
  unit               text NOT NULL,
  quantity           numeric(10, 2) NOT NULL CHECK (quantity > 0),
  unit_price         numeric(12, 2) CHECK (unit_price >= 0),
  price_includes_gst boolean NOT NULL DEFAULT false,
  UNIQUE (order_id, material_id),
  FOREIGN KEY (tenant_id, order_id) REFERENCES orders (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, material_id) REFERENCES materials (tenant_id, id)
);
CREATE INDEX order_items_material_idx ON order_items (tenant_id, material_id);
