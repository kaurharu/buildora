-- 069: Push notifications (3.20): messages on a phone or computer, also when Buildora is closed.
-- One row per browser. The address belongs to the browser's maker (Google, Apple, Mozilla or Microsoft).
CREATE TABLE push_subscriptions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL,
  user_id       uuid NOT NULL,
  endpoint      text NOT NULL UNIQUE CHECK (char_length(endpoint) <= 1000),
  p256dh        text NOT NULL,
  auth          text NOT NULL,
  -- A new password ends every session, and with it the messages to a lost phone
  token_version integer NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (user_id, tenant_id) REFERENCES memberships (user_id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX push_subscriptions_user_idx ON push_subscriptions (user_id, tenant_id);

-- Set together with the notification, so a message is sent only if the change behind it was really saved
ALTER TABLE notifications ADD COLUMN push_due boolean NOT NULL DEFAULT false;
CREATE INDEX notifications_push_due_idx ON notifications (created_at) WHERE push_due;
