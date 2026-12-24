// Staff rules (SRS 4.3): who may create, change and deactivate which logins
import { AppError, errors, businessRule } from '../../lib/errors.js';
import { createLogin, resetPassword } from '../people/people.service.js';
import { inviteExisting, sharedLogin } from '../people/teamInvitations.js';
import { checkJobRoles } from '../jobRoles/jobRoles.js';
import * as repo from './users.repository.js';
import { withTransaction } from '../../db/pool.js';
import { AREAS, cleanAreas, startAreas } from '../../lib/access.js';
import { setSeesOrders } from '../projects/projects.service.js';
import { recordAudit } from '../../lib/audit.js';

const audit = (auth, entry) => recordAudit(null, { tenantId: auth.tenantId, actorUserId: auth.userId, ...entry });

const forbidden = (message) => new AppError(403, 'FORBIDDEN', message);

export function staffView(r) {
  return {
    id: r.id,
    fullName: r.full_name,
    preferredName: r.preferred_name,
    email: r.email,
    phone: r.phone,
    role: r.role,
    employeeType: r.employee_type,
    status: r.status,
    areas: AREAS[r.role] ? r.permissions : null, // null: this role is not limited by ticks
    awaitingFirstLogin: r.must_change_password,
    sharedLogin: r.is_shared, // the login opens more than this business, so their name and password are theirs alone
    createdAt: r.created_at,
  };
}

// FR-USR-01 and FR-USR-03: only the owner manages Office Admin (and owner) logins
function assertCanManage(auth, targetRole) {
  if (auth.role === 'office_admin' && ['owner', 'office_admin'].includes(targetRole)) {
    throw forbidden('Only the business owner can manage Office Admin logins.');
  }
}

async function getMember(auth, userId) {
  const member = await repo.findMember(auth.tenantId, userId);
  if (!member) throw errors.notFound('User');
  return member;
}

export async function list(auth, filters) {
  return { items: (await repo.listStaff(auth.tenantId, filters)).map(staffView) };
}

export async function get(auth, userId) {
  const user = staffView(await getMember(auth, userId));
  return user.role === 'supervisor' ? { ...user, projects: await repo.supervisorProjects(auth.tenantId, userId) } : user;
}

// The owner ticks what this person may open. It counts from the next request on.
export async function setAccess(auth, userId, { areas, orderProjectIds }) {
  const member = await getMember(auth, userId);
  if (!AREAS[member.role]) throw businessRule('NO_TICKS', 'Only Admins and supervisors have a list of what they can open.');
  const permissions = cleanAreas(member.role, areas);
  await repo.updateMembership(auth.tenantId, userId, { permissions });
  await audit(auth, { action: 'update', entityType: 'user', entityId: userId, summary: `Changed what ${member.full_name} can open`,
    before: { areas: member.permissions.join(', ') }, after: { areas: permissions.join(', ') } });
  if (member.role === 'supervisor') {
    const projects = await repo.supervisorProjects(auth.tenantId, userId);
    await withTransaction(async (db) => {
      for (const p of projects) await setSeesOrders(db, auth, p.id, userId, orderProjectIds.includes(p.id));
    });
  }
  return get(auth, userId);
}

export async function create(auth, input) {
  assertCanManage(auth, input.role);
  // Only the owner chooses what somebody may open
  const permissions = auth.role === 'owner' && input.areas ? cleanAreas(input.role, input.areas) : startAreas(input.role);
  // An Office Admin has no employee record, so no job roles either
  const jobRoles = input.role === 'office_admin' ? [] : await checkJobRoles(input.jobRoles ?? []);
  // FR-USR-02: a person who already has a login gets an invitation instead of a second login
  const existing = await inviteExisting(auth, { ...input, permissions, jobRoles });
  if (existing) return { user: null, waiting: true, invitation: existing };
  const { userId, invitation } = await createLogin(auth, { ...input, permissions, jobRoles });
  await audit(auth, { action: 'create', entityType: 'user', entityId: userId, summary: `Added ${input.fullName} as ${input.role.replace('_', ' ')}`,
    after: { fullName: input.fullName, email: input.email, role: input.role, ...(jobRoles.length && { jobRoles: jobRoles.join(', ') }) } });
  return { user: staffView(await repo.findMember(auth.tenantId, userId)), invitation };
}

export async function update(auth, userId, input) {
  const member = await getMember(auth, userId);
  assertCanManage(auth, member.role);
  const isNew = (value, old) => value !== undefined && value !== (old ?? '');
  if (member.is_shared && userId !== auth.userId && (isNew(input.fullName, member.full_name) || isNew(input.phone, member.phone))) throw sharedLogin();
  if (input.role && input.role !== member.role) {
    if (auth.role !== 'owner') throw forbidden('Only the business owner can change roles.');
    if (member.role === 'owner' && member.status === 'active' && (await repo.countActiveOwners(auth.tenantId)) <= 1) {
      throw businessRule('LAST_OWNER', 'A business always needs at least one active owner.');
    }
  }
  await repo.updateUserDetails(userId, input);
  await repo.updateMembership(auth.tenantId, userId, {
    role: input.role, employeeType: input.employeeType,
    permissions: input.role && input.role !== member.role ? startAreas(input.role) : undefined, // the ticks of the old role mean nothing in the new one
  });
  const after = await get(auth, userId);
  const before = staffView(member);
  const keys = Object.keys(input).filter((k) => k in before);
  await audit(auth, { action: 'update', entityType: 'user', entityId: userId, summary: `Changed ${member.full_name}`,
    before: Object.fromEntries(keys.map((k) => [k, before[k]])), after: Object.fromEntries(keys.map((k) => [k, after[k]])) });
  return after;
}

// FR-USR-04 and FR-USR-05
export async function setStatus(auth, userId, status) {
  const member = await getMember(auth, userId);
  assertCanManage(auth, member.role);
  if (userId === auth.userId) throw businessRule('SELF_DEACTIVATE', 'You cannot deactivate your own login.');
  if (status === 'deactivated' && member.role === 'owner' && (await repo.countActiveOwners(auth.tenantId)) <= 1) {
    throw businessRule('LAST_OWNER', 'A business always needs at least one active owner.');
  }
  await repo.updateMembership(auth.tenantId, userId, { status });
  await audit(auth, { action: 'update', entityType: 'user', entityId: userId,
    summary: `${status === 'active' ? 'Reactivated' : 'Deactivated'} ${member.full_name}`, before: { status: member.status }, after: { status } });
  return get(auth, userId);
}

export async function reset(auth, userId) {
  const member = await getMember(auth, userId);
  assertCanManage(auth, member.role);
  if (member.status !== 'active') throw businessRule('DEACTIVATED', 'Reactivate this login before resetting its password.');
  if (member.is_shared) throw sharedLogin(); // a new password would open the other business too
  const invitation = await resetPassword(auth, { id: member.id, fullName: member.full_name, email: member.email, phone: member.phone }, member.role);
  await audit(auth, { action: 'update', entityType: 'user', entityId: userId, summary: `Reset the password of ${member.full_name}` });
  return { user: staffView(member), invitation };
}
