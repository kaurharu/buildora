-- One login, several roles. A person has one email and one password (users), and each role opens its own door:
-- the team of a business (memberships) and the clients of a business (client_profiles). Until now a client was a
-- membership too, so nobody could be on a team and a client with the same email.

-- ---------- 1. client_profiles becomes the list of clients ----------
ALTER TABLE client_profiles
  ADD COLUMN full_name       text, -- the name and phone this business uses for the client
  ADD COLUMN phone           text,
  ADD COLUMN status          text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deactivated')),
  -- Set while an existing login still has to connect: the hash of the starting password in the invitation
  ADD COLUMN link_code_hash  text,
  ADD COLUMN link_expires_at timestamptz,
  ADD COLUMN link_attempts   integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT client_profiles_link_ck CHECK ((link_code_hash IS NULL) = (link_expires_at IS NULL));

INSERT INTO client_profiles (tenant_id, user_id, created_by, created_at)
  SELECT m.tenant_id, m.user_id, m.created_by, m.created_at FROM memberships m
   WHERE m.role = 'client' AND NOT EXISTS (SELECT 1 FROM client_profiles c WHERE c.tenant_id = m.tenant_id AND c.user_id = m.user_id);

UPDATE client_profiles c SET full_name = u.full_name, phone = u.phone FROM users u WHERE u.id = c.user_id;
UPDATE client_profiles c SET status = m.status, created_at = m.created_at FROM memberships m WHERE m.tenant_id = c.tenant_id AND m.user_id = c.user_id;
ALTER TABLE client_profiles ALTER COLUMN full_name SET NOT NULL;

-- ---------- 2. Everything that points at a client ----------
ALTER TABLE quotes DROP CONSTRAINT quotes_client_id_tenant_id_fkey,
  ADD CONSTRAINT quotes_client_fkey FOREIGN KEY (tenant_id, client_id) REFERENCES client_profiles (tenant_id, user_id);
ALTER TABLE invoices DROP CONSTRAINT invoices_client_id_tenant_id_fkey,
  ADD CONSTRAINT invoices_client_fkey FOREIGN KEY (tenant_id, client_id) REFERENCES client_profiles (tenant_id, user_id);

ALTER TABLE variations ADD COLUMN from_client boolean NOT NULL DEFAULT false;
UPDATE variations v SET from_client = true FROM memberships m WHERE m.tenant_id = v.tenant_id AND m.user_id = v.created_by AND m.role = 'client';

-- One person can have messages as a client and as a member of the team, so each message says for which of the two it is
ALTER TABLE notifications ADD COLUMN for_client boolean NOT NULL DEFAULT false;
UPDATE notifications n SET for_client = true FROM memberships m WHERE m.tenant_id = n.tenant_id AND m.user_id = n.user_id AND m.role = 'client';

ALTER TABLE push_subscriptions ADD COLUMN for_client boolean NOT NULL DEFAULT false,
  DROP CONSTRAINT push_subscriptions_user_id_tenant_id_fkey,
  ADD CONSTRAINT push_subscriptions_user_fkey FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  ADD CONSTRAINT push_subscriptions_tenant_fkey FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE;
UPDATE push_subscriptions p SET for_client = true FROM memberships m WHERE m.tenant_id = p.tenant_id AND m.user_id = p.user_id AND m.role = 'client';

-- On one project a person can be on the team and be the client
ALTER TABLE project_assignments DROP CONSTRAINT project_assignments_project_id_user_id_key;
CREATE UNIQUE INDEX project_assignments_person_key ON project_assignments (project_id, user_id, (role_on_project = 'client'));

-- ---------- 3. Memberships are for the team only ----------
DELETE FROM memberships WHERE role = 'client';
ALTER TABLE memberships DROP CONSTRAINT memberships_role_check,
  ADD CONSTRAINT memberships_role_check CHECK (role IN ('owner', 'office_admin', 'supervisor', 'employee'));

-- ---------- 4. Invitation messages ----------
-- The sign-in page now calls the Office Admin "Admin"; clients have a page of their own, so they choose nothing there
UPDATE invitation_templates SET role_name = 'Admin' WHERE role_key = 'office_admin';
UPDATE invitation_templates SET body = replace(replace(body, E'Sign in as: {role_name}\n', ''),
    'You''ll choose your own password the first time you sign in.',
    'You''ll choose your own password the first time you sign in. If you already use Buildora with this email, sign in with your usual password instead. You will then be asked for the starting password above.')
 WHERE role_key = 'client';
