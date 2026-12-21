-- 004: My profile tabs (CR-03, FR-USR-09 to 11): Business, Licences and credentials, Emergency contacts

-- Business tab for a contractor owner: edits the tenant record (ABN already exists)
ALTER TABLE tenants
  ADD COLUMN acn              char(9) CHECK (acn ~ '^[0-9]{9}$'),
  ADD COLUMN business_address text CHECK (char_length(business_address) <= 300),
  ADD COLUMN gst_registered   boolean NOT NULL DEFAULT false;

-- Business tab for an ABN worker: kept on their membership with that employer
ALTER TABLE memberships
  ADD COLUMN business_name    text CHECK (char_length(business_name) <= 120),
  ADD COLUMN abn              char(11) CHECK (abn ~ '^[0-9]{11}$'),
  ADD COLUMN acn              char(9) CHECK (acn ~ '^[0-9]{9}$'),
  ADD COLUMN business_address text CHECK (char_length(business_address) <= 300),
  ADD COLUMN gst_registered   boolean NOT NULL DEFAULT false;

-- Licences, tickets and insurance. tenant_id is null for a personal credential (White Card,
-- trade licence) that every employer may see, or set for one that belongs to the business.
CREATE TABLE user_licences (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  tenant_id  uuid REFERENCES tenants (id),
  type       text NOT NULL CHECK (char_length(type) BETWEEN 2 AND 80),
  number     text CHECK (char_length(number) <= 60),
  expires_on date,
  file_id    uuid REFERENCES files (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX user_licences_user_idx ON user_licences (user_id);
CREATE INDEX user_licences_tenant_expiry_idx ON user_licences (tenant_id, expires_on);
CREATE INDEX user_licences_expiry_idx ON user_licences (expires_on) WHERE expires_on IS NOT NULL;
CREATE TRIGGER user_licences_updated_at BEFORE UPDATE ON user_licences FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- People to call if something happens on site
CREATE TABLE emergency_contacts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name         text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  relationship text NOT NULL CHECK (char_length(relationship) BETWEEN 2 AND 60),
  phone        text NOT NULL CHECK (char_length(phone) BETWEEN 6 AND 30),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX emergency_contacts_user_idx ON emergency_contacts (user_id);
CREATE TRIGGER emergency_contacts_updated_at BEFORE UPDATE ON emergency_contacts FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Licence files belong to a person, not a project
ALTER TABLE files DROP CONSTRAINT IF EXISTS files_entity_type_check;
ALTER TABLE files ADD CONSTRAINT files_entity_type_check CHECK (entity_type IN ('project', 'user', 'tenant', 'licence'));
