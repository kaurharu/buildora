// Push messages (3.20). Only the call to Google or Apple is replaced; the message is really built and encrypted.
import crypto from 'node:crypto';
import { describe, it, expect, afterAll, beforeAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { generateRequestDetails } from 'web-push';
import webPush from '../src/lib/webPush.js';
import { app } from '../src/app.js';
import { pool, query, withTransaction } from '../src/db/pool.js';
import { notify } from '../src/lib/notify.js';
import { runPushJobs } from '../src/lib/push.js';
import { createTenant, signedIn } from './helpers.js';

const post = ({ token }, url, body) => request(app).post(`/api/v1/push${url}`).set('Authorization', `Bearer ${token}`).send(body);
function browser() {
  const ecdh = crypto.createECDH('prime256v1');
  return {
    endpoint: `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`,
    keys: { p256dh: ecdh.generateKeys('base64url'), auth: crypto.randomBytes(16).toString('base64url') },
  };
}

let tenantId; let worker; let sent; let answer;
const tell = (title = 'New roster', db = null) => notify(db, { tenantId, userIds: [worker.userId], kind: 'roster', title, body: 'Private details', link: '/roster' });

beforeAll(async () => {
  tenantId = await createTenant();
  worker = await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'tfn' });
});
beforeEach(async () => {
  await query('DELETE FROM push_subscriptions');
  await query('UPDATE notifications SET push_due = false WHERE push_due');
  sent = [];
  answer = () => ({ statusCode: 201 });
  vi.spyOn(webPush, 'sendNotification').mockImplementation(async (subscription, payload, options) => {
    generateRequestDetails(subscription, payload, options); // throws if a key or the message is not valid
    sent.push({ endpoint: subscription.endpoint, ...JSON.parse(payload) });
    return answer();
  });
});
afterAll(() => pool.end());

describe('Push messages', () => {
  it('sends a saved notification once, and only its title', async () => {
    const phone = browser();
    expect((await post(worker, '', { ...phone, hello: true })).status).toBe(204);
    expect(sent.splice(0)).toHaveLength(1); // the test message
    await tell();
    await Promise.all([runPushJobs(), runPushJobs()]); // like two servers at the same moment
    expect(sent).toEqual([{ endpoint: phone.endpoint, title: 'New roster', link: '/roster' }]);
  });

  it('sends nothing when the change behind it was not saved', async () => {
    await post(worker, '', browser());
    await withTransaction(async (db) => { await tell('Never happened', db); throw new Error('stop'); }).catch(() => {});
    await runPushJobs();
    expect(sent).toHaveLength(0);
  });

  it('forgets a browser that is gone, and keeps one that only had a bad moment', async () => {
    await post(worker, '', browser());
    const count = async () => (await query('SELECT 1 FROM push_subscriptions')).rowCount;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    answer = () => { throw Object.assign(new Error('busy'), { statusCode: 503 }); };
    await tell();
    await runPushJobs();
    expect(await count()).toBe(1);
    answer = () => { throw Object.assign(new Error('gone'), { statusCode: 410 }); };
    await tell();
    await runPushJobs();
    expect(await count()).toBe(0);
  });

  it('follows the person: a shared phone, switching off, and a new password', async () => {
    const phone = browser();
    const other = await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'tfn' });
    await post(worker, '', phone);
    await post(other, '', phone); // now the other person uses this phone
    await tell();
    await runPushJobs();
    expect(sent).toHaveLength(0);
    await post(worker, '/off', { endpoint: phone.endpoint }); // not theirs any more
    expect((await query('SELECT user_id FROM push_subscriptions')).rows).toEqual([{ user_id: other.userId }]);

    const mine = browser();
    await post(worker, '', mine);
    await query('UPDATE users SET token_version = token_version + 1 WHERE id = $1', [worker.userId]);
    await tell();
    await runPushJobs();
    expect(sent).toHaveLength(0);
    await query('UPDATE users SET token_version = token_version - 1 WHERE id = $1', [worker.userId]);
    await post(worker, '/off', { endpoint: mine.endpoint });
    await tell();
    await runPushJobs();
    expect(sent).toHaveLength(0);
  });

  it('calls only real push services', async () => {
    for (const endpoint of ['http://fcm.googleapis.com/x', 'https://localhost/x', 'https://fcm.googleapis.com.evil.example/x', 'https://evil.example/fcm.googleapis.com', 'https://fcm.googleapis.com:8080/x', 'https://169.254.169.254/latest']) {
      expect((await post(worker, '', { ...browser(), endpoint })).status, endpoint).toBe(400);
    }
    expect((await request(app).get('/api/v1/push')).status).toBe(401);
  });
});
