-- 006: Notice board (3.17) and in-app notification centre (6.4)

-- A notice the owner or Office Admin posts for the whole business
CREATE TABLE notices (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES tenants (id),
  title      text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 120),
  body       text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  audience   text NOT NULL DEFAULT 'staff' CHECK (audience IN ('staff', 'everyone')),
  pinned     boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notices_tenant_idx ON notices (tenant_id, pinned DESC, created_at DESC);
CREATE TRIGGER notices_updated_at BEFORE UPDATE ON notices FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- One message for one person, for example "You were added to 12 Wattle St"
CREATE TABLE notifications (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES tenants (id),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('assigned', 'shared_photo', 'shared_document', 'notice')),
  title      text NOT NULL CHECK (char_length(title) <= 200),
  body       text CHECK (char_length(body) <= 500),
  link       text CHECK (link LIKE '/%'),
  read_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- The bell asks "how many unread for me here?", so that question has its own index
CREATE INDEX notifications_unread_idx ON notifications (user_id, tenant_id, created_at DESC) WHERE read_at IS NULL;
CREATE INDEX notifications_user_idx ON notifications (user_id, tenant_id, created_at DESC);
