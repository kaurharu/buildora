-- 022: Saved specifications (1.7, B4). Applying one copies its lines into a project,
-- so later changes to the template never change existing projects.
CREATE TABLE spec_templates (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES tenants (id),
  name       text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
  created_by uuid REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);
CREATE UNIQUE INDEX spec_templates_name_uq ON spec_templates (tenant_id, lower(name));
CREATE TRIGGER spec_templates_updated_at BEFORE UPDATE ON spec_templates FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE spec_template_items (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL,
  template_id uuid NOT NULL,
  side        text NOT NULL CHECK (side IN ('interior', 'exterior')),
  category    text NOT NULL CHECK (char_length(category) BETWEEN 2 AND 60),
  description text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 500),
  sort_order  integer NOT NULL,
  FOREIGN KEY (tenant_id, template_id) REFERENCES spec_templates (tenant_id, id) ON DELETE CASCADE,
  UNIQUE (template_id, sort_order)
);

-- The specification the quote's new project starts with
ALTER TABLE quotes
  ADD COLUMN spec_template_id uuid,
  ADD CONSTRAINT quotes_spec_template_fk FOREIGN KEY (tenant_id, spec_template_id)
    REFERENCES spec_templates (tenant_id, id) ON DELETE SET NULL (spec_template_id);
