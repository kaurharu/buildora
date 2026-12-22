// Connecting a mailbox (CR-09). Google is played by a fake fetch.
import { describe, it, expect, afterAll, afterEach, beforeAll, vi } from 'vitest';
import crypto from 'node:crypto';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { env } from '../src/config/env.js';
import { mailSetupMessage } from '../src/lib/mail/providers.js';
import { open, seal } from '../src/lib/secretBox.js';
import { createTenant, signedIn, uniqueEmail } from './helpers.js';

const MAILBOX = uniqueEmail('mailbox'); // new each run, because the test database keeps old rows

const URL_ = '/api/v1/mail-connections';
const as = (token) => {
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  return {
    get: () => auth(request(app).get(URL_)),
    start: (provider = 'gmail') => auth(request(app).post(`${URL_}/start`)).send({ provider }),
    finish: (body) => auth(request(app).post(`${URL_}/finish`)).send(body),
    disconnect: () => auth(request(app).delete(URL_)),
  };
};

const FULL = 'openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly';
function fakeGoogle({ email = MAILBOX, scope = FULL, status = 200, refresh = 'refresh-secret-1' } = {}) {
  const claims = Buffer.from(JSON.stringify({ email })).toString('base64url');
  const mock = vi.fn(async () => new Response(JSON.stringify(status === 200
    ? { access_token: 'a', refresh_token: refresh, scope, id_token: `h.${claims}.s` } : { error: 'invalid_grant' }), { status }));
  vi.stubGlobal('fetch', mock);
  return mock;
}
const stateOf = (res) => new URL(res.body.url).searchParams.get('state');

let tenantId;
let person;
let api;
beforeAll(async () => {
  tenantId = await createTenant();
  person = await signedIn(app, request, { tenantId });
  api = as(person.token);
});
afterEach(() => vi.unstubAllGlobals());
afterAll(async () => {
  await pool.end();
});

describe('Mailbox connection', () => {
  it('offers only the providers that are set up', async () => {
    expect((await api.get()).body).toEqual({ connection: null, providers: ['gmail'] });
    expect((await api.start('microsoft')).body.error.code).toBe('MAIL_NOT_SET_UP');
  });

  it('sends the person to Google with the right permissions, then keeps the token locked', async () => {
    const started = await api.start();
    const url = new URL(started.body.url);
    expect(url.origin).toBe('https://accounts.google.com');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: 'test-google-id', access_type: 'offline', code_challenge_method: 'S256', redirect_uri: 'http://localhost:5173/settings/email/callback',
    });
    expect(started.body.url).not.toContain('test-google-secret');

    const google = fakeGoogle();
    const res = await api.finish({ code: 'one-time', state: stateOf(started) });
    expect(res.body.connection).toMatchObject({ provider: 'gmail', email: MAILBOX, status: 'active' });
    expect(JSON.stringify(res.body)).not.toContain('refresh-secret');
    // The verifier we sent matches the challenge Google saw (PKCE)
    const sent = google.mock.calls[0][1].body;
    expect(crypto.createHash('sha256').update(sent.get('code_verifier')).digest('base64url')).toBe(url.searchParams.get('code_challenge'));

    const { rows } = await query('SELECT refresh_token_enc FROM mail_connections WHERE user_id = $1', [person.userId]);
    expect(rows[0].refresh_token_enc).not.toContain('refresh-secret');
    expect(open(rows[0].refresh_token_enc, `mail:${tenantId}:${person.userId}`)).toBe('refresh-secret-1');
  });

  it('accepts a sign-in once, in time, and only from the person who started it', async () => {
    const other = as((await signedIn(app, request, { tenantId, role: 'office_admin' })).token);
    fakeGoogle();
    const state = stateOf(await api.start());
    expect((await other.finish({ code: 'c', state })).body.error.code).toBe('MAIL_LINK_EXPIRED');
    expect((await other.get()).body.connection).toBeNull();
    expect((await api.finish({ code: 'c', state })).status).toBe(200);
    expect((await api.finish({ code: 'c', state })).body.error.code).toBe('MAIL_LINK_EXPIRED');
    const late = stateOf(await api.start());
    await query(`UPDATE mail_connect_attempts SET expires_at = now() - interval '1 minute' WHERE user_id = $1`, [person.userId]);
    expect((await api.finish({ code: 'c', state: late })).body.error.code).toBe('MAIL_LINK_EXPIRED');
  });

  it('explains a missing permission and a failed sign-in, and keeps the old connection', async () => {
    fakeGoogle({ scope: FULL.replace(/ \S*gmail.readonly/, '') });
    expect((await api.finish({ code: 'c', state: stateOf(await api.start()) })).body.error.code).toBe('MAIL_ACCESS_MISSING');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fakeGoogle({ status: 400 });
    expect((await api.finish({ code: 'c', state: stateOf(await api.start()) })).status).toBe(502);
    vi.restoreAllMocks();
    expect((await api.get()).body.connection.status).toBe('active');
  });

  it('disconnects: deletes the token and tells Google', async () => {
    const google = fakeGoogle();
    expect((await api.disconnect()).status).toBe(204);
    expect(google.mock.calls[0][0]).toBe('https://oauth2.googleapis.com/revoke');
    expect((await api.get()).body.connection).toBeNull();
  });

  it('says in the log which setting to fix, without showing any value', () => {
    expect(mailSetupMessage()).toBe('Mailboxes: gmail ready');
    const saved = { ...env };
    Object.assign(env, { mailTokenKey: 'not-a-key', googleClientSecret: '' });
    expect(mailSetupMessage()).toBe('Mailboxes: not set up. MAIL_TOKEN_KEY must be 64 characters, 0-9 and a-f (it has 9). GOOGLE_CLIENT_SECRET is missing');
    Object.assign(env, saved);
  });

  it('is not for workers', async () => {
    const worker = as((await signedIn(app, request, { tenantId, role: 'employee' })).token);
    expect((await worker.get()).status).toBe(403);
  });

  it('will not open a locked value that was changed or moved to another person', () => {
    const locked = seal('secret', 'mail:t:u1');
    expect(seal('secret', 'mail:t:u1')).not.toBe(locked);
    expect(() => open(locked, 'mail:t:u2')).toThrow();
    const parts = locked.split('.');
    parts[3] = Buffer.from('forged').toString('base64url');
    expect(() => open(parts.join('.'), 'mail:t:u1')).toThrow();
  });
});
