-- 075: The job roles of an employee. The employer ticks as many as fit; the job title stays free text.
-- The list to choose from is the same for every business.
CREATE TABLE job_roles (
  name       text PRIMARY KEY CHECK (char_length(name) BETWEEN 2 AND 80),
  group_name text NOT NULL,
  sort_order int  NOT NULL UNIQUE
);

INSERT INTO job_roles (group_name, name, sort_order)
SELECT g.group_name, r.name, g.n * 100 + r.n
  FROM (VALUES
    (1, 'Site management', ARRAY['Construction Manager', 'Project Manager', 'Site Manager', 'Foreperson', 'Leading Hand', 'Contracts Administrator', 'Estimator', 'WHS Officer', 'Surveyor']),
    (2, 'General site work', ARRAY['Labourer', 'Trades Assistant', 'Apprentice', 'Handyperson', 'Cleaner', 'Storeperson', 'Traffic Controller']),
    (3, 'Carpentry and joinery', ARRAY['Carpenter', 'Formworker', 'Joiner', 'Cabinetmaker', 'Shopfitter', 'Door and Window Installer']),
    (4, 'Structure', ARRAY['Concreter', 'Steel Fixer', 'Bricklayer', 'Blocklayer', 'Stonemason', 'Structural Steel Erector', 'Welder and Boilermaker', 'Scaffolder', 'Demolition Worker']),
    (5, 'Roof and outside walls', ARRAY['Roof Tiler', 'Metal Roofer', 'Roof Plumber', 'Cladding Installer', 'Renderer', 'Glazier', 'Solar Installer']),
    (6, 'Plumbing, electrical and services', ARRAY['Plumber', 'Drainer', 'Gasfitter', 'Electrician', 'Data and Communications Cabler', 'Air Conditioning and Refrigeration Mechanic', 'Fire Protection Technician', 'Pest Control Technician']),
    (7, 'Finishes', ARRAY['Plasterer', 'Painter', 'Wall and Floor Tiler', 'Floor Layer', 'Waterproofer', 'Insulation Installer']),
    (8, 'Outdoor work', ARRAY['Landscaper', 'Paver', 'Fencer', 'Pool Builder', 'Arborist']),
    (9, 'Machines and transport', ARRAY['Excavator Operator', 'Earthmoving Plant Operator', 'Crane Operator', 'Dogger', 'Rigger', 'Forklift Operator', 'Elevating Work Platform Operator', 'Truck Driver']),
    (10, 'Office', ARRAY['Office Administrator', 'Bookkeeper', 'Payroll Officer', 'Purchasing Officer', 'Drafter', 'Sales Consultant'])
  ) AS g(n, group_name, names)
  CROSS JOIN LATERAL unnest(g.names) WITH ORDINALITY AS r(name, n);

ALTER TABLE employee_records ADD COLUMN job_roles text[] NOT NULL DEFAULT '{}';
-- Kept with the invitation until a person who already has a login joins
ALTER TABLE team_invitations ADD COLUMN job_roles text[] NOT NULL DEFAULT '{}';
