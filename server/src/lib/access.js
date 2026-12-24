// What an Office Admin or a Site Supervisor may open. The employer ticks areas; the owner always has everything.
// Every request passes checkAccess (middleware/authenticate.js), so hiding a menu item is never the only protection.
// An address that is not listed here is refused for both roles: a new screen has to be added on purpose.
import { errors } from './errors.js';

// One area for each menu item of an Office Admin
export const ADMIN_AREAS = [
  'calendar', 'reports', 'projects', 'stages', 'map', 'quotes', 'variations', 'diary', 'budgets', 'documents',
  'clients', 'users', 'compliance', 'employees', 'roster', 'timesheets', 'leave', 'payroll', 'payments', 'notices', 'messages',
  'suppliers', 'materials', 'orders', 'email', 'subcontractors', 'enquiries', 'jobs-for-others', 'whs',
  'assets', 'hires', 'cost-codes', 'invoices', 'marketing', 'settings',
];
// A supervisor also always has their own things (clock, leave, payslips...), SWMS and inductions.
// Orders are not here: they are allowed for each project (project_assignments.can_see_orders).
export const SUPERVISOR_AREAS = ['stages', 'map', 'diary', 'photos', 'documents', 'crew', 'equipment', 'toolbox-talks', 'incidents'];

export const AREAS = { office_admin: ADMIN_AREAS, supervisor: SUPERVISOR_AREAS };
export const startAreas = (role) => (role === 'supervisor' ? SUPERVISOR_AREAS : []);

const ALL = true;
// Screens that show or choose a project
const PROJECT_LISTS = ['projects', 'stages', 'map', 'documents', 'calendar', 'diary', 'budgets', 'variations', 'invoices', 'orders', 'quotes', 'whs'];
const PROJECT = ['projects', 'stages', 'map', 'documents', 'budgets', 'subcontractors'];
const COSTS = ['cost-codes', 'budgets', 'quotes', 'variations', 'orders', 'payments', 'hires', 'subcontractors'];
const id = '[^/]+';

// [address, areas that may read, areas that may change (the same when left out), supervisor: ALL, an area, or nothing]
const RULES = [
  ['/(auth|me|notifications|push|dashboard|search|trade-categories|addresses|help)(/.*)?', ALL, ALL, ALL],

  [`/projects/${id}/budget`, ['budgets']],
  [`/projects/${id}/work-packages`, ['subcontractors'], ['subcontractors'], ALL],
  [`/projects/${id}/defects`, ['projects', 'subcontractors'], undefined, ALL],
  [`/projects/${id}/files`, ['projects', 'stages', 'documents'], undefined, ALL], // photo or document: files.service.js
  [`/projects/${id}/(stages(/.*)?|apply-template)`, ['stages'], ['stages'], 'stages'],
  [`/projects/${id}/(specs|spec-items|dimensions|apply-spec-template)`, ['projects'], ['projects'], ALL],
  ['/projects', PROJECT_LISTS, ['projects'], ALL],
  [`/projects/${id}`, PROJECT, ['projects'], ALL],
  [`/projects/${id}/.*`, ['projects']],
  ['/(stages|jobs)/.*', ['stages'], ['stages'], 'stages'],
  ['/stage-templates(/.*)?', ['projects', 'stages', 'quotes'], ['stages', 'projects'], 'stages'],
  ['/spec-templates(/.*)?', ['projects', 'quotes'], ['projects'], ALL],
  ['/spec-items/.*', ['projects'], ['projects'], ALL],
  ['/files/.*', ['projects', 'stages', 'documents'], undefined, ALL],
  ['/schedule/.*', ['projects', 'stages'], undefined, 'stages'],
  ['/calendar(/.*)?', ['calendar']],
  ['/reports(/.*)?', ['reports']],
  ['/quotes(/.*)?', ['quotes']],
  ['/variations(/.*)?', ['variations']],
  ['/invoices(/.*)?', ['invoices']],
  ['/diary(/.*)?', ['diary'], undefined, 'diary'],

  ['/clients', ['clients', 'projects', 'quotes'], ['clients']],
  ['/clients/.*', ['clients']],
  ['/users', ['users', 'projects'], ['users']],
  ['/users/.*', ['users']],
  ['/compliance', ['compliance']],
  ['/employees(/.*)?', ['employees']],
  ['/job-roles', ['users', 'employees']],
  ['/person-documents(/.*)?', ['employees'], undefined, ALL],
  ['/time-entries/crew(/.*)?', [], [], 'crew'],
  ['/time-entries(/.*)?', [], [], ALL],
  ['/roster(/.*)?', ['roster'], undefined, ALL],
  ['/timesheets(/.*)?', ['timesheets'], undefined, ALL],
  ['/leave/balances/.*', ['leave', 'employees'], undefined, ALL],
  ['/leave(/.*)?', ['leave'], undefined, ALL],
  ['/pay-runs(/.*)?', ['payroll']],
  ['/payslips(/.*)?', ['payroll'], undefined, ALL],
  ['/expense-claims(/.*)?', ['payments'], undefined, ALL],
  ['/expense-categories(/.*)?', ['payments']],
  ['/worker-invoices(/.*)?', ['payments']],
  ['/(progress-claims|job-expenses)', ['payments'], ['jobs-for-others']],
  ['/(progress-claims|job-expenses)/.*', ['payments', 'jobs-for-others', 'subcontractors']],
  ['/notices(/.*)?', ['notices'], undefined, ALL],
  ['/messages(/.*)?', ['messages'], undefined, ALL],

  ['/suppliers(/.*)?', ['suppliers', 'materials', 'orders', 'hires'], ['suppliers'], 'orders'],
  ['/(materials|material-categories|item-types)(/.*)?', ['materials', 'orders'], ['materials'], 'orders'],
  ['/orders(/.*)?', ['orders'], undefined, 'orders'],
  ['/mail-connections(/.*)?', ['email', 'orders', 'hires'], ['email'], 'orders'],
  ['/cost-codes(/.*)?', COSTS, ['cost-codes'], 'orders'],

  ['/(subcontractors|contractors)(/.*)?', ['subcontractors', 'enquiries'], ['subcontractors']],
  ['/document-requests(/.*)?', ['jobs-for-others', 'compliance'], undefined],
  ['/work-packages(/.*)?', ['subcontractors']],
  ['/jobs-for-others(/.*)?', ['jobs-for-others']],
  ['/ratings(/.*)?', ['subcontractors', 'jobs-for-others']],
  ['/defects/job/.*', ['jobs-for-others']],
  ['/defects/.*', ['projects', 'subcontractors', 'jobs-for-others'], undefined, ALL],
  ['/enquiries(/.*)?', ['enquiries']],
  ['/(swms|inductions)(/.*)?', ['whs'], undefined, ALL],
  ['/incidents(/.*)?', ['whs'], undefined, 'incidents'],
  ['/toolbox-talks(/.*)?', ['whs'], undefined, 'toolbox-talks'],
  ['/whs-records(/.*)?', ['whs']],
  ['/(assets|asset-checks)(/.*)?', ['assets']],
  ['/equipment(/.*)?', ['assets'], undefined, 'equipment'],
  ['/hires(/.*)?', ['hires']],
  ['/marketing(/.*)?', ['marketing']],
  ['/settings(/.*)?', ['settings']],
].map(([path, read, write = read, supervisor = []]) => ({ path: new RegExp(`^${path}$`), read, write, supervisor }));

const isLimited = (auth) => auth.role === 'office_admin' || auth.role === 'supervisor';

// Has the person one of these areas? The owner, employees and clients are not limited here: their role decides.
export function hasArea(auth, ...areas) {
  if (!isLimited(auth)) return true;
  return areas.some((a) => (a === 'orders' && auth.role === 'supervisor' ? auth.orderProjectIds.length > 0 : auth.permissions.includes(a)));
}

export function ruleFor(path) {
  const clean = path.toLowerCase().replace(/\/+$/, '');
  return RULES.find((r) => r.path.test(clean)) ?? null;
}

export function mayUse(auth, method, path) {
  if (!isLimited(auth)) return true;
  const rule = ruleFor(path);
  if (!rule) return false;
  const areas = auth.role === 'supervisor' ? rule.supervisor : ['GET', 'HEAD'].includes(method) ? rule.read : rule.write;
  return areas === ALL || hasArea(auth, ...[areas].flat());
}

const API = '/api/v1';
export function checkAccess(req) {
  const [path] = req.originalUrl.split('?');
  if (!mayUse(req.auth, req.method, path.slice(API.length))) throw errors.noAccess();
}

// Only areas that exist for the role, each once and in the order of the menu
export const cleanAreas = (role, areas) => (AREAS[role] ?? []).filter((a) => areas.includes(a));
