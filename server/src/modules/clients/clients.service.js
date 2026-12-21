import { errors } from '../../lib/errors.js';
import { createLogin, resetPassword } from '../people/people.service.js';
import * as repo from './clients.repository.js';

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
  const { userId, invitation } = await createLogin(auth, { ...input, role: 'client' }, (db, newUserId) =>
    db.query(
      `INSERT INTO client_profiles (tenant_id, user_id, postal_address, notes, created_by) VALUES ($1, $2, $3, $4, $5)`,
      [auth.tenantId, newUserId, input.postalAddress || null, input.notes || null, auth.userId],
    ),
  );
  return { client: await get(auth, userId), invitation };
}

export async function update(auth, id, input) {
  await getClient(auth, id);
  await repo.updateClient(auth.tenantId, id, input);
  return get(auth, id);
}

export async function reset(auth, id) {
  const c = await getClient(auth, id);
  const invitation = await resetPassword(auth, { id: c.id, fullName: c.full_name, email: c.email, phone: c.phone }, 'client');
  return { client: clientView(c), invitation };
}
