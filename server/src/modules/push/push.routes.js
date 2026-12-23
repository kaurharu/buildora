// /api/v1/push (3.20): turn messages on this device on and off
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { env } from '../../config/env.js';
import { query } from '../../db/pool.js';
import { businessRule } from '../../lib/errors.js';
import { pushReady, sendTo } from '../../lib/push.js';

// Our server calls this address, so it must be one of the real push services and nothing else
const SERVICES = [/^fcm\.googleapis\.com$/, /\.push\.apple\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];
function isPushService(address) {
  try {
    const url = new URL(address);
    return url.protocol === 'https:' && !url.port && !url.username && SERVICES.some((s) => s.test(url.hostname));
  } catch {
    return false;
  }
}
const endpoint = z.string().max(1000).refine(isPushService, 'This browser is not supported');
const key = z.string().regex(/^[A-Za-z0-9_-]{16,200}={0,2}$/);
const subscribeSchema = z.object({ endpoint, keys: z.object({ p256dh: key, auth: key }), hello: z.boolean().default(false) });

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin', 'supervisor', 'employee', 'client'));

router.get('/', (req, res) => res.json({ publicKey: pushReady ? env.pushPublicKey : null }));

// A browser has one address. On a shared device it belongs to the person who signed in last.
router.post('/', validateBody(subscribeSchema), async (req, res) => {
  if (!pushReady) throw businessRule('PUSH_NOT_READY', 'Messages on your device are not set up yet.');
  const { endpoint: address, keys, hello } = req.body;
  await query(
    `INSERT INTO push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth, for_client, token_version)
     SELECT $1, id, $3, $4, $5, $6, token_version FROM users WHERE id = $2
     ON CONFLICT (endpoint) DO UPDATE SET tenant_id = EXCLUDED.tenant_id, user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, for_client = EXCLUDED.for_client,
       auth = EXCLUDED.auth, token_version = EXCLUDED.token_version`,
    [req.auth.tenantId, req.auth.userId, address, keys.p256dh, keys.auth, req.auth.role === 'client'],
  );
  // The first one shows the person that it works
  if (hello && !(await sendTo({ endpoint: address, ...keys }, { title: 'Messages are on. This is how they look.', link: '/notifications' }))) {
    throw businessRule('PUSH_FAILED', 'The test message could not be sent. Please try again later.');
  }
  res.status(204).end();
});

router.post('/off', validateBody(z.object({ endpoint })), async (req, res) => {
  await query('DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2', [req.body.endpoint, req.auth.userId]);
  res.status(204).end();
});

export default router;
