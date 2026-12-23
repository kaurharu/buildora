// Every role's menu in one place (FR-NAV-01 to 06, UI Design 5.2 and 5.3).
// The menu, the bottom tab bar and the employer's tick list (access.js) all read this file.
import { mayOpen } from './access.js';

const item = (label, path, extra = {}) => ({ label, path, ...extra });

const contractorGroups = (role) => [
  { group: 'Overview', items: [
    item('Dashboard', '/', { icon: 'home', short: 'Home' }),
    item('Calendar', '/calendar', { icon: 'clock' }),
    item('Reports', '/reports', { icon: 'chart' }),
  ]},
  { group: 'Projects', items: [
    item('Projects', '/projects', { icon: 'folder' }),
    item('Stages', '/stages', { icon: 'list' }),
    item('Project map', '/projects/map', { icon: 'map' }),
    item('Quotes', '/quotes', { icon: 'list' }),
    item('Variations', '/variations', { icon: 'list' }),
    item('Site diary', '/diary', { icon: 'list' }),
    item('Budgets', '/budgets', { icon: 'chart' }),
    item('Documents', '/documents', { icon: 'folder' }),
  ]},
  { group: 'Clients and people', items: [
    item('Clients', '/clients', { icon: 'user' }),
    item('Users (Staff)', '/users', { icon: 'users', short: 'Staff' }),
    item('Compliance', '/compliance', { icon: 'tag' }),
    item('Employees', '/employees', { icon: 'users' }),
    item('Roster', '/roster', { icon: 'list' }),
    item('Timesheets', '/timesheets', { icon: 'clock' }),
    item('Leave', '/leave', { icon: 'clock' }),
    item('Payroll', '/payroll', { icon: 'list' }),
    item('Expenses and payments', '/payments', { icon: 'list' }),
    item('Notice board', '/notices', { icon: 'mail' }),
    item('Messages', '/messages', { icon: 'mail' }),
  ]},
  { group: 'Suppliers and orders', items: [
    item('Suppliers', '/suppliers', { icon: 'truck' }),
    item('Materials', '/materials', { icon: 'grid' }),
    item('Orders', '/orders', { icon: 'list' }),
    item('Email account', '/settings/email', { icon: 'mail' }),
  ]},
  { group: 'Subcontractors and safety', items: [
    item('Subcontractors', '/subcontractors', { icon: 'users' }),
    item('Enquiries', '/enquiries', { icon: 'mail' }),
    item('Jobs for other contractors', '/jobs-for-others', { icon: 'list' }),
    item('WHS', '/whs', { icon: 'list' }),
  ]},
  { group: 'Equipment', items: [
    item('Assets', '/assets', { icon: 'truck' }),
    item('Hire', '/hires', { icon: 'truck' }),
  ]},
  { group: 'Money', items: [
    item('Cost codes', '/cost-codes', { icon: 'tag' }),
    item('Invoices', '/invoices', { icon: 'list' }),
  ]},
  { group: 'Business', items: [
    item('Marketing', '/marketing', { icon: 'image' }),
    ...(role === 'owner' ? [item('Activity log', '/activity', { icon: 'clock' })] : []),
    item('Settings', '/settings', { icon: 'list' }),
  ]},
];

export const MENUS = {
  platform_admin: [
    { group: 'Platform', items: [
      item('Dashboard', '/admin', { icon: 'home', short: 'Home' }),
      item('Tenants', '/admin/tenants', { icon: 'building' }),
      item('Trade categories', '/admin/trades', { icon: 'tag', short: 'Trades' }),
      item('Tax rates', '/admin/tax-rates', { icon: 'list' }),
      item('Invitation messages', '/admin/invitation-messages', { icon: 'mail' }),
      item('Reset a password', '/admin/reset-password', { icon: 'user' }),
      item('Plans', '/admin/plans', { icon: 'tag' }),
      item('Platform audit', '/admin/audit', { icon: 'clock' }),
      item('Brochure templates', '/admin/pdf-templates', { icon: 'image' }),
    ]},
  ],
  owner: contractorGroups('owner'),
  office_admin: contractorGroups('office_admin'),
  supervisor: [
    { group: 'My work', items: [
      item('My Sites', '/', { icon: 'home' }),
      item('Sites map', '/projects/map', { icon: 'map' }),
      item('Stages', '/stages', { icon: 'list' }),
      item('Site Diary', '/diary', { icon: 'list' }),
      item('Photos', '/photos', { icon: 'image' }),
      item('Documents', '/documents', { icon: 'folder' }),
    ]},
    { group: 'Site operations', items: [
      item('Orders', '/orders', { icon: 'list' }),
      item('Email account', '/settings/email', { icon: 'mail' }),
      item('Deliveries', '/deliveries', { icon: 'truck' }),
      item('Crew Clock-in', '/crew', { icon: 'users', short: 'Crew' }),
      item('Equipment', '/equipment', { icon: 'truck' }),
    ]},
    { group: 'Safety', items: [
      item('SWMS', '/swms', { icon: 'list' }),
      item('Toolbox Talks', '/toolbox-talks', { icon: 'users' }),
      item('Incidents', '/incidents', { icon: 'list' }),
      item('Site Inductions', '/inductions', { icon: 'list', short: 'Inductions' }),
    ]},
    { group: 'Me', items: [
      item('Clock In/Out', '/clock', { icon: 'clock' }),
      item('My Roster', '/roster', { icon: 'list', short: 'Roster' }),
      item('Timesheets', '/timesheets', { icon: 'list' }),
      item('Leave', '/leave', { icon: 'clock' }),
      item('Payslips', '/payslips', { icon: 'list' }),
      item('My Expenses', '/my-expenses', { icon: 'list', short: 'Expenses' }),
      item('My documents', '/my-documents', { icon: 'folder' }),
      item('Notice board', '/notices', { icon: 'mail' }),
      item('Messages', '/messages', { icon: 'mail' }),
    ]},
  ],
  employee_tfn: [
    { group: 'My work', items: [
      item('My Jobs', '/', { icon: 'list' }),
      item('Jobs map', '/projects/map', { icon: 'map' }),
      item('Clock In/Out', '/clock', { icon: 'clock' }),
      item('My Roster', '/roster', { icon: 'list', short: 'Roster' }),
      item('Timesheets', '/timesheets', { icon: 'list' }),
      item('Leave', '/leave', { icon: 'clock' }),
      item('Payslips', '/payslips', { icon: 'list' }),
      item('My Expenses', '/my-expenses', { icon: 'list', short: 'Expenses' }),
    ]},
    { group: 'Safety and info', items: [
      item('SWMS', '/swms', { icon: 'list' }),
      item('Induction', '/inductions', { icon: 'list' }),
      item('Notice board', '/notices', { icon: 'mail' }),
      item('Messages', '/messages', { icon: 'mail' }),
      item('My documents', '/my-documents', { icon: 'folder' }),
    ]},
  ],
  employee_abn: [
    { group: 'My work', items: [
      item('My Jobs', '/', { icon: 'list' }),
      item('Jobs map', '/projects/map', { icon: 'map' }),
      item('Clock In/Out', '/clock', { icon: 'clock' }),
      item('My Roster', '/roster', { icon: 'list', short: 'Roster' }),
      item('My Invoices', '/my-invoices', { icon: 'list', short: 'Invoices' }),
      item('My Expenses', '/my-expenses', { icon: 'list', short: 'Expenses' }),
      item('Leave', '/leave', { icon: 'clock' }),
    ]},
    { group: 'Safety and info', items: [
      item('SWMS', '/swms', { icon: 'list' }),
      item('Induction', '/inductions', { icon: 'list' }),
      item('Notice board', '/notices', { icon: 'mail' }),
      item('Messages', '/messages', { icon: 'mail' }),
      item('My documents', '/my-documents', { icon: 'folder' }),
    ]},
  ],
  client: [
    { group: 'My project', items: [
      item('My Project', '/', { icon: 'home', short: 'Project' }),
      item('Progress', '/progress', { icon: 'chart' }),
      item('Photos', '/photos', { icon: 'image' }),
      item('Documents', '/documents', { icon: 'folder' }),
      item('Notice board', '/notices', { icon: 'mail' }),
      item('Quotes', '/quotes', { icon: 'list' }),
      item('Variations', '/variations', { icon: 'list' }),
      item('Invoices', '/invoices', { icon: 'list' }),
      item('Rate Subcontractors', '/rate-subcontractors', { icon: 'list' }),
    ]},
  ],
};

// Bottom tab bar on phones (UI Design 5.2): the role's main items, then Menu
const TABS = {
  platform_admin: ['/admin', '/admin/tenants', '/admin/trades'],
  owner: ['/', '/projects', '/clients', '/users'],
  office_admin: ['/', '/projects', '/clients', '/users'],
  supervisor: ['/', '/stages', '/crew'],
  employee_tfn: ['/', '/clock', '/timesheets'],
  employee_abn: ['/', '/clock', '/my-invoices'],
  client: ['/', '/progress', '/photos'],
};

export function menuKey(user) {
  if (!user) return null;
  if (user.role === 'employee') return user.employeeType === 'abn' ? 'employee_abn' : 'employee_tfn';
  return user.role;
}

// An Admin and a supervisor see only what the employer ticked for them
export function menuFor(user) {
  return (MENUS[menuKey(user)] || [])
    .map((g) => ({ ...g, items: g.items.filter((i) => mayOpen(user, i.path)) }))
    .filter((g) => g.items.length);
}

export function itemsFor(user) {
  return menuFor(user).flatMap((g) => g.items);
}

export function tabsFor(user) {
  const items = itemsFor(user);
  const tabs = TABS[menuKey(user)] || [];
  const shown = tabs.map((path) => items.find((i) => i.path === path)).filter(Boolean);
  // Not everything ticked: the next items of their menu take the free places
  return [...shown, ...items.filter((i) => !shown.includes(i))].slice(0, tabs.length);
}

// Menu links that should light up only on their exact page, because another menu item lives under them
// (Project map at /projects/map sits under Projects at /projects)
export const exactMatch = (path) => ['/', '/admin', '/projects'].includes(path);
