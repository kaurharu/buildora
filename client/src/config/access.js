// What an Admin (Office Admin) or a Site Supervisor may open. The employer ticks menu items; the server
// checks every request again (server/src/lib/access.js), so this file only decides what is shown.
import { MENUS } from './menus.js';

const LIMITED = ['office_admin', 'supervisor'];
export const isLimited = (user) => LIMITED.includes(user?.role);

// The tick box behind a menu item: /projects/map is "map", /settings/email is "email", the others are their own address
const NAMES = { '/projects/map': 'map', '/settings/email': 'email', '/deliveries': 'orders' };
export const areaOf = (path) => NAMES[path] ?? path.split('/')[1];

// A supervisor always has these: their own hours, leave, pay and documents, and the safety papers they sign
const SUPERVISOR_TICKS = ['stages', 'map', 'diary', 'photos', 'documents', 'crew', 'equipment', 'toolbox-talks', 'incidents'];
const isTick = (role, path) => path !== '/' && (role === 'office_admin' || SUPERVISOR_TICKS.includes(areaOf(path)));

// The tick list of a role, in the groups and words of its own menu
export const ticksFor = (role) =>
  MENUS[role].map(({ group, items }) => ({ group, items: items.filter((i) => isTick(role, i.path)).map((i) => ({ key: areaOf(i.path), label: i.label })) }))
    .filter((g) => g.items.length);

// What a new person starts with. An Admin starts with nothing, so the employer chooses on purpose.
export const startTicks = (role) => (role === 'supervisor' ? SUPERVISOR_TICKS : []);

// May this person use one of these areas? A session from before the ticks existed has none: the server decides then.
export function may(user, ...areas) {
  if (!isLimited(user) || !user.permissions) return true;
  return areas.some((a) => (user.role === 'supervisor' && ['orders', 'email'].includes(a) ? user.orderProjectIds?.length > 0 : user.permissions.includes(a)));
}

const PROJECT = ['projects', 'stages', 'map', 'documents', 'budgets', 'subcontractors'];
const JOB_MONEY = ['payments', 'jobs-for-others', 'subcontractors'];
// Addresses that do not start with the name of their tick box. First match wins; null: everybody of the role.
const SCREENS = {
  office_admin: [
    [/^\/projects\/new$/, ['projects']],
    [/^\/projects\/[^/]+$/, PROJECT],
    [/^\/projects\/[^/]+\/timeline$/, ['projects', 'stages']],
    [/^\/projects\/[^/]+\/subcontractors\//, ['subcontractors']],
    [/^\/projects\/[^/]+\/defects\//, ['projects', 'subcontractors']],
    [/^\/projects\/[^/]+\/budget\//, ['budgets']],
    [/^\/defects\//, ['projects', 'subcontractors', 'jobs-for-others']],
    [/^\/work-packages\//, ['subcontractors']],
    [/^\/document-requests\//, ['jobs-for-others', 'compliance']],
    [/^\/(progress-claims|job-expenses)\//, JOB_MONEY],
    [/^\/ratings$/, ['subcontractors', 'jobs-for-others']],
    [/^\/(swms|inductions|toolbox-talks|incidents)(\/|$)/, ['whs']],
    [/^\/(equipment|asset-checks)(\/|$)/, ['assets']],
    [/^\/(expense-claims|expense-categories|worker-invoices)(\/|$)/, ['payments']],
    [/^\/payslips\//, ['payroll']],
  ],
  supervisor: [
    [/^\/projects\/[^/]+\/timeline$/, ['stages']],
    [/^\/projects\/map$/, ['map']],
    [/^\/(projects|defects)\//, null],
  ],
};

function areasOf(role, path) {
  const special = SCREENS[role].find(([pattern]) => pattern.test(path));
  if (path !== '/projects/map' && special) return special[1];
  const area = path.startsWith('/settings/email') ? 'email' : areaOf(path);
  const known = role === 'office_admin' ? ticksFor(role).some((g) => g.items.some((i) => i.key === area)) : [...SUPERVISOR_TICKS, 'orders', 'email'].includes(area);
  return known ? [area] : null; // Home, My profile, Notifications, Help and so on
}

export function mayOpen(user, address) {
  if (!isLimited(user)) return true;
  const path = address.split('?')[0].replace(/(.)\/+$/, '$1');
  const areas = areasOf(user.role, path);
  return !areas || may(user, ...areas);
}
