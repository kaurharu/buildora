-- 066: Project brochures (J1) and the templates behind them (J3)

-- Templates of the platform: colours and fixed words. The Platform Admin changes them without a new release.
CREATE TABLE pdf_templates (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind       text NOT NULL CHECK (kind IN ('brochure', 'portfolio')),
  name       text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 60),
  colours    jsonb NOT NULL,
  words      jsonb NOT NULL,
  published  boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX pdf_templates_name_uq ON pdf_templates (kind, lower(name));
CREATE TRIGGER pdf_templates_updated_at BEFORE UPDATE ON pdf_templates FOR EACH ROW EXECUTE FUNCTION set_updated_at();

INSERT INTO pdf_templates (kind, name, colours, words, published) VALUES
  ('brochure', 'Classic', '{"main": "#034247", "accent": "#FD7B5D", "highlight": "#FBBB39", "paper": "#FFF8EC"}',
   '{"about": "About this project", "features": "What went into it", "contactTitle": "Thinking of building?", "contactText": "Talk to us about your site, your ideas and your budget."}', true),
  ('portfolio', 'Classic', '{"main": "#034247", "accent": "#FD7B5D", "highlight": "#FBBB39", "paper": "#FFF8EC"}',
   '{"title": "Our work", "about": "About us", "list": "In this portfolio", "contactTitle": "Let’s talk about your project", "contactText": "Send us a message or give us a call."}', true);

-- What a business prints about itself. It can differ from the owner's private phone and email.
CREATE TABLE marketing_profiles (
  tenant_id  uuid PRIMARY KEY REFERENCES tenants (id),
  phone      text CHECK (char_length(phone) <= 30),
  email      citext CHECK (char_length(email::text) <= 254),
  website    text CHECK (char_length(website) <= 120),
  area       text CHECK (char_length(area) <= 80),
  licence    text CHECK (char_length(licence) <= 60),
  about      text CHECK (char_length(about) <= 700),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER marketing_profiles_updated_at BEFORE UPDATE ON marketing_profiles FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- The public version of a project: its own title and story, so the name with the street stays inside
CREATE TABLE project_brochures (
  project_id    uuid PRIMARY KEY,
  tenant_id     uuid NOT NULL,
  title         text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 60),
  story         text CHECK (char_length(story) <= 500),
  features      text[] NOT NULL DEFAULT '{}' CHECK (cardinality(features) <= 6),
  photo_ids     uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(photo_ids) <= 4), -- in the order they are printed
  template_id   uuid REFERENCES pdf_templates (id),
  client_agreed boolean NOT NULL DEFAULT false,
  updated_by    uuid REFERENCES users (id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX project_brochures_tenant_idx ON project_brochures (tenant_id);
CREATE TRIGGER project_brochures_updated_at BEFORE UPDATE ON project_brochures FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- The logo of the business, uploaded by the owner. Shown instead of the owner's initials and printed on every page.
ALTER TABLE tenants ADD COLUMN logo_file_id uuid REFERENCES files (id) ON DELETE SET NULL;
