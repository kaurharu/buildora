-- 008: Material library (E3, CR-08; features 2.5 to 2.7). Nothing is predefined: each contractor
-- creates its own categories, item types and materials (CT-05).

-- A tree: parent_id points at another category of the same business, to any depth
CREATE TABLE material_categories (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES tenants (id),
  parent_id  uuid,
  name       text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 60),
  status     text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_by uuid REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, parent_id) REFERENCES material_categories (tenant_id, id),
  CHECK (parent_id <> id)
);
-- One name once at each level. Top-level rows have no parent, so an all-zero id stands in for it
CREATE UNIQUE INDEX material_categories_name_uq ON material_categories
  (tenant_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));
CREATE TRIGGER material_categories_updated_at BEFORE UPDATE ON material_categories FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- How something is counted and priced: "Timber length" in m, "Screws" by the box
CREATE TABLE item_types (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES tenants (id),
  name       text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 60),
  unit       text NOT NULL CHECK (char_length(unit) BETWEEN 1 AND 20),
  status     text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_by uuid REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);
CREATE UNIQUE INDEX item_types_name_uq ON item_types (tenant_id, lower(name));
CREATE TRIGGER item_types_updated_at BEFORE UPDATE ON item_types FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE materials (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          uuid NOT NULL REFERENCES tenants (id),
  name               text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  category_id        uuid NOT NULL,
  item_type_id       uuid NOT NULL,
  supplier_id        uuid,
  dimensions         text CHECK (char_length(dimensions) <= 200),
  specification      text CHECK (char_length(specification) <= 2000),
  -- numeric, never float: money must add up to the cent
  unit_price         numeric(12, 2) CHECK (unit_price >= 0),
  price_includes_gst boolean NOT NULL DEFAULT false,
  notes              text CHECK (char_length(notes) <= 2000),
  status             text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_by         uuid REFERENCES users (id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  -- The tenant is part of each link, so a material can never point at another business's records
  FOREIGN KEY (tenant_id, category_id) REFERENCES material_categories (tenant_id, id),
  FOREIGN KEY (tenant_id, item_type_id) REFERENCES item_types (tenant_id, id),
  FOREIGN KEY (tenant_id, supplier_id) REFERENCES suppliers (tenant_id, id)
);
CREATE UNIQUE INDEX materials_name_uq ON materials (tenant_id, lower(name));
CREATE INDEX materials_category_idx ON materials (tenant_id, category_id);
CREATE INDEX materials_supplier_idx ON materials (tenant_id, supplier_id);
CREATE TRIGGER materials_updated_at BEFORE UPDATE ON materials FOR EACH ROW EXECUTE FUNCTION set_updated_at();
