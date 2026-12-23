-- The employer decides what each Office Admin and Site Supervisor can open. The names are in src/lib/access.js.
ALTER TABLE memberships ADD COLUMN permissions text[] NOT NULL DEFAULT '{}';
ALTER TABLE team_invitations ADD COLUMN permissions text[] NOT NULL DEFAULT '{}';

-- An Office Admin starts with nothing until the employer ticks something. A supervisor keeps the site screens.
UPDATE memberships SET permissions = '{stages,map,diary,photos,documents,crew,equipment,toolbox-talks,incidents}' WHERE role = 'supervisor';
UPDATE team_invitations SET permissions = '{stages,map,diary,photos,documents,crew,equipment,toolbox-talks,incidents}' WHERE role = 'supervisor';

-- Orders, their emails and deliveries: only on the projects where the employer allows it
ALTER TABLE project_assignments ADD COLUMN can_see_orders boolean NOT NULL DEFAULT false;
