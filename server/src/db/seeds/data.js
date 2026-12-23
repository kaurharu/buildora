// Starting data for every new database (SRS OI-3 and FR-AUTH-12).

export const TRADES = [
  'Builder', 'Carpenter', 'Concreter', 'Electrician', 'Painter',
  'Plasterer', 'Plumber', 'Roofer', 'Tiler', 'Landscaper',
  'Bricklayer and Blocklayer', 'Waterproofer', 'Glazier', 'Insulation Installer', 'HVAC Technician',
  'Flooring Installer', 'Cabinetmaker and Joiner', 'Steel Fixer', 'Excavation and Earthmoving Operator', 'Scaffolding Contractor',
  'Demolition Contractor', 'Pest Control Technician', 'Fire Services Technician', 'Fencing Contractor', 'Pool Builder',
  'Surveyor', 'Termite Manager', 'Gasfitter', 'Cabler', 'Solar Installer', 'Renderer', 'Cleaner',
];

export const INVITATION_BODY = `Hi {first_name},

{intro_line}

Open Buildora: {app_url}
Sign in as: {role_name}
Email: {login_email}
Starting password: {temporary_password}

You'll choose your own password the first time you sign in.
Tip: on your phone, add Buildora to your Home Screen to use it like an app.

Regards,
{sender_name}
{sender_email}
{sender_business}`;

// Clients have a sign-in page of their own, so they choose no role. Someone who already uses Buildora keeps their password.
// The sentence is the same for everybody, so the business never learns who already had a login.
export const CLIENT_INVITATION_BODY = INVITATION_BODY
  .replace('Sign in as: {role_name}\n', '')
  .replace('first time you sign in.', 'first time you sign in. If you already use Buildora with this email, sign in with your usual password instead. You will then be asked for the starting password above.');

export const INVITATION_TEMPLATES = [
  { roleKey: 'owner', roleName: 'Contractor',
    introLine: 'Buildora has set up a workspace for {business_name}, where you can run your projects, team, clients and orders.' },
  { roleKey: 'office_admin', roleName: 'Admin',
    introLine: "{business_name} has added you to Buildora, where you'll manage projects, clients and paperwork." },
  { roleKey: 'supervisor', roleName: 'Site Supervisor',
    introLine: "{business_name} has added you to Buildora, where you'll see your sites and update stages and jobs." },
  { roleKey: 'employee', roleName: 'Employee',
    introLine: "{business_name} has added you to Buildora, where you'll see your jobs and record your hours." },
  { roleKey: 'client', roleName: 'Client', body: CLIENT_INVITATION_BODY,
    introLine: '{business_name} has added you to Buildora, where you can follow the progress of your project.' },
  { roleKey: 'invited_subcontractor', roleName: 'Contractor',
    introLine: '{inviting_business} has invited {business_name} to Buildora as a contractor. Your access starts once your account is activated.' },
];
