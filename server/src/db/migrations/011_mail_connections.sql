-- 011: Each person connects their own mailbox once (CR-09, System Design 10.4)

CREATE TABLE mail_connections (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid NOT NULL,
  user_id           uuid NOT NULL,
  provider          text NOT NULL CHECK (provider IN ('gmail', 'microsoft')),
  email             citext NOT NULL,
  -- Encrypted by the API with MAIL_TOKEN_KEY, so a copy of the database alone cannot open a mailbox
  refresh_token_enc text NOT NULL,
  status            text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired')),
  connected_at      timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, tenant_id),
  FOREIGN KEY (user_id, tenant_id) REFERENCES memberships (user_id, tenant_id) ON DELETE CASCADE
);
CREATE TRIGGER mail_connections_updated_at BEFORE UPDATE ON mail_connections FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- One row while somebody is away at Google or Microsoft. Used once, and only for 10 minutes.
CREATE TABLE mail_connect_attempts (
  state_hash    text PRIMARY KEY,
  tenant_id     uuid NOT NULL,
  user_id       uuid NOT NULL,
  provider      text NOT NULL CHECK (provider IN ('gmail', 'microsoft')),
  code_verifier text NOT NULL,
  expires_at    timestamptz NOT NULL,
  FOREIGN KEY (user_id, tenant_id) REFERENCES memberships (user_id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX mail_connect_attempts_expires_idx ON mail_connect_attempts (expires_at);
