// Connecting and disconnecting a person's own mailbox (CR-09)
import crypto from 'node:crypto';
import { query, withTransaction } from '../../db/pool.js';
import { AppError, businessRule } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { notify } from '../../lib/notify.js';
import { open, seal } from '../../lib/secretBox.js';
import { availableProviders, exchangeCode, MailProviderError, newCodeVerifier, refreshAccess, revoke, signInUrl } from '../../lib/mail/providers.js';

export const PROVIDER_NAMES = { gmail: 'Gmail', microsoft: 'Microsoft 365' };
const hash = (state) => crypto.createHash('sha256').update(state).digest('hex');
const tokenContext = (tenantId, userId) => `mail:${tenantId}:${userId}`;

async function findConnection(auth, db = { query }, lock = '') {
  const { rows } = await db.query(`SELECT * FROM mail_connections WHERE tenant_id = $1 AND user_id = $2 ${lock}`, [auth.tenantId, auth.userId]);
  return rows[0] || null;
}

const view = (c) => c && { provider: c.provider, email: c.email, status: c.status, connectedAt: c.connected_at };

export async function get(auth) {
  return { connection: view(await findConnection(auth)), providers: availableProviders() };
}

// Step 1: remember who is leaving, and give them the address of the sign-in page
export async function start(auth, provider) {
  if (!availableProviders().includes(provider)) {
    throw businessRule('MAIL_NOT_SET_UP', `${PROVIDER_NAMES[provider]} is not set up on this server yet.`);
  }
  const state = crypto.randomBytes(32).toString('base64url');
  const codeVerifier = newCodeVerifier();
  await query('DELETE FROM mail_connect_attempts WHERE expires_at < now() OR (tenant_id = $1 AND user_id = $2)', [auth.tenantId, auth.userId]);
  await query(
    `INSERT INTO mail_connect_attempts (state_hash, tenant_id, user_id, provider, code_verifier, expires_at)
     VALUES ($1, $2, $3, $4, $5, now() + interval '10 minutes')`,
    [hash(state), auth.tenantId, auth.userId, provider, codeVerifier],
  );
  return { url: signInUrl(provider, { state, codeVerifier }) };
}

// Step 2: they are back with a one-time code. The state must be the one we gave this same person.
export async function finish(auth, { code, state }) {
  const { rows } = await query(
    `DELETE FROM mail_connect_attempts WHERE state_hash = $1 AND tenant_id = $2 AND user_id = $3 AND expires_at > now()
     RETURNING provider, code_verifier`,
    [hash(state), auth.tenantId, auth.userId],
  );
  if (!rows[0]) throw businessRule('MAIL_LINK_EXPIRED', 'That sign-in took too long or was already used. Please connect again.');
  const { provider, code_verifier: codeVerifier } = rows[0];

  let result;
  try {
    result = await exchangeCode(provider, { code, codeVerifier });
  } catch (err) {
    if (!(err instanceof MailProviderError)) throw err;
    console.error('Mailbox sign-in failed:', err.message);
    throw new AppError(502, 'MAIL_PROVIDER_ERROR', `${PROVIDER_NAMES[provider]} did not finish the sign-in. Please try again.`);
  }
  if (!result.allowed) {
    throw businessRule('MAIL_ACCESS_MISSING', 'Buildora needs both permissions: send email, and read email to find replies. Please connect again and tick both.');
  }

  const old = await withTransaction(async (db) => {
    const before = await findConnection(auth, db, 'FOR UPDATE');
    await db.query(
      `INSERT INTO mail_connections (tenant_id, user_id, provider, email, refresh_token_enc) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id, tenant_id) DO UPDATE
         SET provider = $3, email = $4, refresh_token_enc = $5, status = 'active', connected_at = now()`,
      [auth.tenantId, auth.userId, provider, result.email, seal(result.refreshToken, tokenContext(auth.tenantId, auth.userId))],
    );
    await audit(db, auth, `Connected the ${PROVIDER_NAMES[provider]} mailbox ${result.email}`);
    return before;
  });
  if (old && (old.provider !== provider || old.email.toLowerCase() !== result.email.toLowerCase())) await giveUpAccess(auth, old);
  return get(auth);
}

// A short-lived key to the person's mailbox, for sending or reading. Returns { provider, email, accessToken }
export async function openMailbox(auth) {
  const c = await findConnection(auth);
  if (!c) throw businessRule('MAIL_NOT_CONNECTED', 'Connect your mailbox first.');
  const again = () => businessRule('MAIL_EXPIRED', `Buildora has lost access to ${c.email}. Connect your mailbox again.`);
  if (c.status === 'expired') throw again();
  const context = tokenContext(auth.tenantId, auth.userId);
  try {
    const { accessToken, newRefreshToken } = await refreshAccess(c.provider, open(c.refresh_token_enc, context));
    if (newRefreshToken) await query('UPDATE mail_connections SET refresh_token_enc = $2 WHERE id = $1', [c.id, seal(newRefreshToken, context)]);
    return { provider: c.provider, email: c.email, accessToken };
  } catch (err) {
    if (!(err instanceof MailProviderError)) throw err;
    if (err.code === 'invalid_grant') {
      // The person removed Buildora in their Google account, or the access ran out
      await withTransaction(async (db) => {
        const { rowCount } = await db.query(`UPDATE mail_connections SET status = 'expired' WHERE id = $1 AND status = 'active'`, [c.id]);
        if (rowCount) {
          await notify(db, { tenantId: auth.tenantId, userIds: [auth.userId], kind: 'mailbox_expired', link: '/settings/email',
            title: 'Connect your mailbox again', body: `Buildora has lost access to ${c.email}, so it cannot see supplier replies.` });
        }
      });
      throw again();
    }
    console.error('Could not open a mailbox:', err.message);
    throw new AppError(502, 'MAIL_PROVIDER_ERROR', `${PROVIDER_NAMES[c.provider]} is not answering. Please try again.`);
  }
}

export async function disconnect(auth) {
  const old = await withTransaction(async (db) => {
    const { rows } = await db.query('DELETE FROM mail_connections WHERE tenant_id = $1 AND user_id = $2 RETURNING *', [auth.tenantId, auth.userId]);
    if (rows[0]) await audit(db, auth, `Disconnected the ${PROVIDER_NAMES[rows[0].provider]} mailbox ${rows[0].email}`);
    return rows[0];
  });
  if (old) await giveUpAccess(auth, old);
}

// Revoking ends Buildora's access to that mailbox everywhere, so skip it while another connection still uses it
async function giveUpAccess(auth, connection) {
  try {
    const { rowCount } = await query('SELECT 1 FROM mail_connections WHERE provider = $1 AND email = $2 LIMIT 1', [connection.provider, connection.email]);
    if (!rowCount) await revoke(connection.provider, open(connection.refresh_token_enc, tokenContext(auth.tenantId, auth.userId)));
  } catch (err) {
    console.error('Could not revoke mailbox access:', err.name);
  }
}

const audit = (db, auth, summary) =>
  recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, action: 'update', entityType: 'user', entityId: auth.userId, summary });
