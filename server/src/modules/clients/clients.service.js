import { errors } from '../../lib/errors.js';
import { createClient, resetClient } from '../people/people.service.js';
import * as repo from './clients.repository.js';
import { recordAudit } from '../../lib/audit.js';

const audit = (auth, entry) => recordAudit(null, { tenantId: auth.tenantId, actorUserId: auth.userId, ...entry });

export function clientView(r) {
  return {
    id: r.id,
    fullName: r.full_name,
    email: r.email,
    phone: r.phone,
    postalAddress: r.postal_address,
    notes: r.notes,
    status: r.status,
    awaitingFirstLogin: r.must_change_password,
    // FR-CLI-03: Active while linked to an open project, Archived once all are closed
    portalAccess: r.active_projects > 0 ? 'active' : r.projects.length ? 'archived' : 'not_linked',
    projects: r.projects,
    createdAt: r.created_at,
  };
}

async function getClient(auth, id) {
  const c = await repo.findClient(auth.tenantId, id);
  if (!c) throw errors.notFound('Client');
  return c;
}

export async function list(auth, filters) {
  return { items: (await repo.listClients(auth.tenantId, filters)).map(clientView) };
}

export async function get(auth, id) {
  return clientView(await getClient(auth, id));
}

// FR-CLI-01: client profile and login together
export async function create(auth, input) {
  const { userId, invitation } = await createClient(auth, input);
  await audit(auth, { action: 'create', entityType: 'client', entityId: userId, summary: `Added client ${input.fullName}`,
    after: { fullName: input.fullName, email: input.email } });
  return { client: await get(auth, userId), invitation };
}

export async function update(auth, id, input) {
  const before = clientView(await getClient(auth, id));
  await repo.updateClient(auth.tenantId, id, input);
  const after = await get(auth, id);
  const keys = Object.keys(input).filter((k) => k in before);
  await audit(auth, { action: 'update', entityType: 'client', entityId: id, summary: `Changed client ${before.fullName}`,
    before: Object.fromEntries(keys.map((k) => [k, before[k]])), after: Object.fromEntries(keys.map((k) => [k, after[k]])) });
  return after;
}

export async function reset(auth, id) {
  const c = await getClient(auth, id);
  const invitation = await resetClient(auth, { id: c.id, fullName: c.full_name, email: c.email, phone: c.phone });
  await audit(auth, { action: 'update', entityType: 'client', entityId: id, summary: `Reset the password of client ${c.full_name}` });
  return { client: await get(auth, id), invitation };
}
