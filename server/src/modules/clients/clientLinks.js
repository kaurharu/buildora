// Connecting an existing login to a business that added the person as a client.
// The business is never told that the email has a login already: for them every invitation looks the same.
// The person proves both sides: their own password, and the starting password from the invitation.
import { query } from '../../db/pool.js';
import { businessRule, errors } from '../../lib/errors.js';
import { checkPassword } from '../../lib/password.js';

const MAX_ATTEMPTS = 5;
const wrongCode = () => errors.validation({ code: 'This is not the starting password from your invitation' });
const connect = (id, hash) => query(
  'UPDATE client_profiles SET link_code_hash = NULL, link_expires_at = NULL, link_attempts = 0 WHERE id = $1 AND link_code_hash = $2', [id, hash]);

// Counting comes first and stays, also when the code is wrong: so nobody can try many of them
async function openLinks(userId, id = null) {
  const { rows } = await query(
    `UPDATE client_profiles SET link_attempts = link_attempts + 1
      WHERE user_id = $1 AND ($2::uuid IS NULL OR id = $2) AND link_expires_at > now() AND link_attempts < $3 RETURNING id, link_code_hash AS hash`, [userId, id, MAX_ATTEMPTS]);
  return rows;
}

// On the client sign-in page: the code says which business it is
export async function connectWithCode(userId, code) {
  const links = await openLinks(userId);
  if (!links.length) return;
  for (const link of links) {
    if (await checkPassword(code, link.hash)) return void (await connect(link.id, link.hash));
  }
  throw wrongCode();
}

// On the Working with page. False when the invitation is not one for a client.
export async function connectOne(userId, id, code) {
  const { rowCount } = await query('SELECT 1 FROM client_profiles WHERE id = $1 AND user_id = $2 AND link_code_hash IS NOT NULL', [id, userId]);
  if (!rowCount) return false;
  const [link] = await openLinks(userId, id);
  if (!link) throw businessRule('INVITATION_ENDED', 'This invitation does not work any more. Ask the business for a new one.');
  if (!(await checkPassword(code, link.hash))) throw wrongCode();
  await connect(link.id, link.hash);
  return true;
}

export async function pendingFor(userId) {
  const { rows } = await query(
    `SELECT c.id, t.business_name AS "businessName", 'client' AS role, NULL AS "employeeType" FROM client_profiles c JOIN tenants t ON t.id = c.tenant_id AND t.status = 'active'
      WHERE c.user_id = $1 AND c.link_expires_at > now() AND c.link_attempts < $2 ORDER BY c.created_at, c.id`, [userId, MAX_ATTEMPTS]);
  return rows;
}
