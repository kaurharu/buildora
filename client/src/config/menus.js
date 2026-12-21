// Every role's menu in one place (FR-NAV-01 to 06, UI Design 5.2 and 5.3).
// status 'W' = working now; 'P' = Preview screen with sample data until the stage shown.
// The menu, the bottom tab bar and the route guard all read this file.

const W = (label, path, extra = {}) => ({ label, path, status: 'W', ...extra });
const P = (label, slug, stage, features) => ({ label, path: `/p/${slug}`, slug, status: 'P', stage, features });

const contractorGroups = (role) => [
  { group: 'Overview', items: [
    W('Dashboard', '/', { icon: 'home', short: 'Home' }),
    P('Calendar', 'calendar', 7, ['Site events, deliveries, payroll and subcontractor bookings in one calendar']),
    P('Reports', 'reports', 4, ['Budget vs committed vs actual', 'Progress by project', 'Payroll summary']),
  ]},
  { group: 'Projects', items: [
    W('Projects', '/projects', { icon: 'folder' }),
    W('Project map', '/projects/map', { icon: 'map' }),
    P('Quotes', 'quotes', 4, ['Quote list and quote builder', 'An accepted quote creates the project, budget and schedule']),
    P('Variations', 'variations', 4, ['Variation register', 'Approve or reject with a reason', 'Cost and time impact']),
    P('Budgets', 'budgets', 4, ['Cost codes', 'Budget vs committed vs actual']),
    W('Documents', '/documents', { icon: 'folder' }),
  ]},
  { group: 'Clients and people', items: [
    W('Clients', '/clients', { icon: 'user' }),
    W('Users (Staff)', '/users', { icon: 'users', short: 'Staff' }),
    W('Compliance', '/compliance', { icon: 'tag' }),
    P('Employees', 'employees', 5, ['Employee records, TFN or ABN', 'Pay rates', 'Job Ready Program flag']),
    P('Timesheets', 'timesheets', 5, ['Geofence clock-ins', 'Roster', 'Approve hours']),
    P('Leave', 'leave', 5, ['Leave requests and balances']),
    P('Payroll', 'payroll', 5, ['Pay runs and payslips', 'STP export file', 'Payroll and super reminders']),
    P('Expenses and payments', 'expenses-payments', 5, ['Employee invoices, expense claims, subcontractor reimbursables', 'Pay or mark Payment Delayed']),
    W('Notice board', '/notices', { icon: 'mail' }),
    P('Messages', 'messages', 5, ['Communication log', 'In-app messaging']),
  ]},
  { group: 'Suppliers and orders', items: [
    P('Suppliers', 'suppliers', 3, ['Supplier records', 'Searchable supplier selector', 'Price history']),
    P('Materials', 'materials', 3, ['Your own categories and sub-categories', 'Item types and material library']),
    P('Orders', 'orders', 3, ['Order builder', 'Templated email with PDF', 'Status pipeline, reminders and deliveries']),
  ]},
  { group: 'Subcontractors and safety', items: [
    P('Subcontractors', 'subcontractors', 6, ['My subcontractors (Expire, Un-expire)', 'Contractor directory with trade filter', 'Progress claims, compliance gate, ratings']),
    P('Jobs for other contractors', 'jobs-for-others', 6, ['Linked jobs', 'Progress claims and reimbursable expenses', 'Ratings received']),
    P('WHS', 'whs', 6, ['SWMS library', 'Toolbox talks and incidents', 'Site inductions']),
  ]},
  { group: 'Equipment', items: [
    P('Assets', 'assets', 7, ['Asset register', 'Booking calendar', 'Check-out and check-in photos, service alerts']),
    P('Hire', 'hire', 7, ['Hire providers', 'Hire quotes', 'Hire cost per project']),
  ]},
  { group: 'Money', items: [
    P('Invoices', 'invoices', 4, ['Tax invoices with GST', 'Progress claims to clients']),
  ]},
  { group: 'Business', items: [
    P('Marketing', 'marketing', 7, ['Project brochure PDF', 'Group portfolio PDF']),
    ...(role === 'owner' ? [W('Activity log', '/activity', { icon: 'clock' })] : []),
    P('Settings', 'settings', 2, role === 'owner'
      ? ['Business profile and trades', 'Stage list and specification templates', 'Roles and permissions, Billing']
      : ['Business profile and trades', 'Stage list and specification templates']),
  ]},
];

export const MENUS = {
  platform_admin: [
    { group: 'Platform', items: [
      W('Dashboard', '/admin', { icon: 'home', short: 'Home' }),
      W('Tenants', '/admin/tenants', { icon: 'building' }),
      W('Trade categories', '/admin/trades', { icon: 'tag', short: 'Trades' }),
      W('Invitation messages', '/admin/invitation-messages', { icon: 'mail' }),
      P('Plans', 'plans', 6, ['Plans and payment status used before activation']),
      P('Platform audit', 'platform-audit', 2, ['Platform-level audit of tenant changes']),
      P('Brochure templates', 'brochure-templates', 7, ['Publish brochure and portfolio templates']),
    ]},
  ],
  owner: contractorGroups('owner'),
  office_admin: contractorGroups('office_admin'),
  supervisor: [
    { group: 'My work', items: [
      W('My Sites', '/', { icon: 'home' }),
      W('Sites map', '/projects/map', { icon: 'map' }),
      W('Stages', '/stages', { icon: 'list' }),
      P('Site Diary', 'site-diary', 2, ['Daily notes and weather', 'Voice to text']),
      W('Photos', '/photos', { icon: 'image' }),
      W('Documents', '/documents', { icon: 'folder' }),
    ]},
    { group: 'Site operations', items: [
      P('Orders', 'orders', 3, ['Raise and track orders for your sites']),
      P('Deliveries', 'deliveries', 3, ['Delivery docket photo', 'Short or damaged flag']),
      P('Crew Clock-in', 'crew-clock-in', 5, ['Crew on site today', 'Clock-in exceptions']),
      P('Equipment', 'equipment', 7, ['Equipment on site', 'Check-out and check-in']),
    ]},
    { group: 'Safety', items: [
      P('Toolbox Talks', 'toolbox-talks', 6, ['Talk record with attendee signatures and photo']),
      P('Incidents', 'incidents', 6, ['Incident with severity, witnesses, photos and corrective actions']),
    ]},
    { group: 'Me', items: [
      P('My Expenses', 'my-expenses', 5, ['Expense claims with receipts']),
      W('Notice board', '/notices', { icon: 'mail' }),
      P('Messages', 'messages', 5, ['Messages with your employer']),
    ]},
  ],
  employee_tfn: [
    { group: 'My work', items: [
      W('My Jobs', '/', { icon: 'list' }),
      W('Jobs map', '/projects/map', { icon: 'map' }),
      P('Clock In/Out', 'clock', 5, ['GPS clock-in inside the site geofence']),
      P('Timesheets', 'timesheets', 5, ['My hours by week']),
      P('Leave', 'leave', 5, ['Request leave', 'See balances']),
      P('Payslips', 'payslips', 5, ['Payslips in the app and as PDF']),
      P('My Expenses', 'my-expenses', 5, ['Expense claims with receipts']),
    ]},
    { group: 'Safety and info', items: [
      P('SWMS', 'swms', 6, ['Read and sign SWMS for my jobs']),
      P('Induction', 'induction', 6, ['Site inductions and expiry']),
      W('Notice board', '/notices', { icon: 'mail' }),
      P('Messages', 'messages', 5, ['Messages with your employer']),
      P('My documents', 'my-documents', 2, ['Licences, tickets and other personal documents']),
    ]},
  ],
  employee_abn: [
    { group: 'My work', items: [
      W('My Jobs', '/', { icon: 'list' }),
      W('Jobs map', '/projects/map', { icon: 'map' }),
      P('Clock In/Out', 'clock', 5, ['GPS clock-in inside the site geofence']),
      P('My Invoices', 'my-invoices', 5, ['Invoice from approved hours', 'Paid or Payment Delayed']),
      P('My Expenses', 'my-expenses', 5, ['Expense claims with receipts']),
      P('Leave', 'leave', 5, ['Unavailable days']),
    ]},
    { group: 'Safety and info', items: [
      P('Induction', 'induction', 6, ['Site inductions and expiry']),
      W('Notice board', '/notices', { icon: 'mail' }),
      P('Messages', 'messages', 5, ['Messages with your employer']),
      P('My documents', 'my-documents', 2, ['ABN, licences and insurance']),
    ]},
  ],
  client: [
    { group: 'My project', items: [
      W('My Project', '/', { icon: 'home', short: 'Project' }),
      W('Progress', '/progress', { icon: 'chart' }),
      W('Photos', '/photos', { icon: 'image' }),
      W('Documents', '/documents', { icon: 'folder' }),
      W('Notice board', '/notices', { icon: 'mail' }),
      P('Quotes', 'quotes', 4, ['View and accept quotes']),
      P('Variations', 'variations', 4, ['Request a variation', 'See cost and time impact']),
      P('Rate Subcontractors', 'rate-subcontractors', 6, ['Rate quality, timeliness and communication']),
    ]},
  ],
};

// Bottom tab bar on phones (UI Design 5.2): the role's main items, then Menu
const TABS = {
  platform_admin: ['/admin', '/admin/tenants', '/admin/trades'],
  owner: ['/', '/projects', '/clients', '/users'],
  office_admin: ['/', '/projects', '/clients', '/users'],
  supervisor: ['/', '/stages', '/p/site-diary'],
  employee_tfn: ['/', '/p/clock', '/p/timesheets'],
  employee_abn: ['/', '/p/clock', '/p/my-invoices'],
  client: ['/', '/progress', '/photos'],
};

export function menuKey(user) {
  if (!user) return null;
  if (user.role === 'employee') return user.employeeType === 'abn' ? 'employee_abn' : 'employee_tfn';
  return user.role;
}

export function menuFor(user) {
  return MENUS[menuKey(user)] || [];
}

export function itemsFor(user) {
  return menuFor(user).flatMap((g) => g.items);
}

export function tabsFor(user) {
  const items = itemsFor(user);
  return (TABS[menuKey(user)] || []).map((path) => items.find((i) => i.path === path)).filter(Boolean);
}

// Is this preview screen in the user's menu? (route guard, FR-NAV-07)
export function previewItem(user, slug) {
  return itemsFor(user).find((i) => i.status === 'P' && i.slug === slug) || null;
}

export function countItems(user) {
  const items = itemsFor(user);
  return { working: items.filter((i) => i.status === 'W').length, preview: items.filter((i) => i.status === 'P').length };
}

// Menu links that should light up only on their exact page, because another menu item lives under them
// (Project map at /projects/map sits under Projects at /projects)
export const exactMatch = (path) => ['/', '/admin', '/projects'].includes(path);
