-- 054: One login for several businesses (A5, FR-USR-02). When a new team member already has a Buildora login, the business
-- invites that login. The person joins only after they typed the code that the business gave them.
CREATE TABLE team_invitations (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES tenants (id),
  user_id       uuid NOT NULL REFERENCES users (id),
  full_name     text NOT NULL, -- as the business typed it: the real name stays private until the person says yes
  role          text NOT NULL CHECK (role IN ('office_admin', 'supervisor', 'employee')),
  employee_type text CHECK (employee_type IN ('tfn', 'abn')),
  code_hash     char(64) NOT NULL, -- the code itself is only in the message
  attempts      int NOT NULL DEFAULT 0,
  expires_at    timestamptz NOT NULL,
  created_by    uuid NOT NULL REFERENCES users (id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, user_id),
  CHECK ((role = 'employee') = (employee_type IS NOT NULL))
);
CREATE INDEX team_invitations_user_idx ON team_invitations (user_id);
