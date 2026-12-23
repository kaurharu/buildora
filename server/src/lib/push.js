// Sends notifications to phones (3.20). notify() marks them inside its transaction; this file picks up what was saved.
// Each one is claimed before it is sent, so two servers never send the same message twice.
import webPush from './webPush.js';
import { env } from '../config/env.js';
import { query } from '../db/pool.js';

export const pushReady = Boolean(env.pushPublicKey && env.pushPrivateKey);

const BATCH = 100;
const WAKE_MS = 1500;
const OPTIONS = {
  TTL: 24 * 60 * 60, // a phone that is off gets it within a day, or not at all
  timeout: 10_000,
  vapidDetails: {
    subject: env.appUrl.startsWith('https://') ? env.appUrl : 'mailto:push@example.com',
    publicKey: env.pushPublicKey,
    privateKey: env.pushPrivateKey,
  },
};

// Only the title travels: it can be read on a locked screen. Everything else is one tap away, behind the sign-in.
export async function sendTo(subscription, { title, link }) {
  try {
    await webPush.sendNotification(
      { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
      JSON.stringify({ title, link }), OPTIONS,
    );
    return true;
  } catch (err) {
    // The person switched messages off in the browser, or removed the app
    if (err.statusCode === 404 || err.statusCode === 410) await query('DELETE FROM push_subscriptions WHERE endpoint = $1', [subscription.endpoint]);
    else console.error(`A push message was not sent: ${err.statusCode ?? err.message}`);
    return false;
  }
}

export async function runPushJobs() {
  if (!pushReady) return { pushes: 0 };
  let pushes = 0;
  for (;;) {
    const { rows, rowCount } = await query(
      `WITH due AS (
         UPDATE notifications SET push_due = false
          WHERE id IN (SELECT id FROM notifications WHERE push_due ORDER BY created_at LIMIT ${BATCH} FOR UPDATE SKIP LOCKED)
         RETURNING id, tenant_id, user_id, for_client, title, link, read_at, created_at)
       SELECT d.id, d.title, d.link, s.endpoint, s.p256dh, s.auth
         FROM due d
         LEFT JOIN (push_subscriptions s
                    JOIN users u ON u.id = s.user_id AND u.status = 'active' AND u.token_version = s.token_version
                    JOIN (SELECT user_id, tenant_id, false AS for_client FROM memberships WHERE status = 'active'
                          UNION ALL SELECT user_id, tenant_id, true FROM client_profiles WHERE status = 'active' AND link_code_hash IS NULL) m
                      ON m.user_id = s.user_id AND m.tenant_id = s.tenant_id AND m.for_client = s.for_client
                    JOIN tenants t ON t.id = s.tenant_id AND t.status = 'active')
           ON s.user_id = d.user_id AND s.tenant_id = d.tenant_id AND s.for_client = d.for_client AND d.read_at IS NULL AND d.created_at > now() - interval '1 hour'`);
    if (!rowCount) return { pushes };
    const sent = await Promise.all(rows.filter((r) => r.endpoint).map((r) => sendTo(r, r)));
    pushes += sent.filter(Boolean).length;
  }
}

// Shortly after a notification, instead of up to 5 minutes later. The job in the scheduler finds what this misses,
// for example when the server stopped in between.
let started = false;
let timer = null;
export const startPush = () => { started = true; };
export function wakePush() {
  if (!started || !pushReady || timer) return;
  timer = setTimeout(async () => {
    timer = null;
    await runPushJobs().catch((err) => console.error('Push messages failed, trying again in 5 minutes:', err.message));
  }, WAKE_MS);
}
