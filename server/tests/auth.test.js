import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { TEST_ADMIN } from './globalSetup.js';
import { PASSWORD, createTenant, createUser, uniqueEmail } from './helpers.js';

afterAll(async () => {
  await pool.end();
});

const login = (body) => request(app).post('/api/v1/auth/login').send(body);
const adminLogin = (body) => request(app).post('/api/v1/auth/admin/login').send(body);
const me = (token) => request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`);

describe('POST /auth/login (public login page)', () => {
  it('signs in a contractor owner as Employer and returns a 10-hour token', async () => {
    const tenantId = await createTenant();
    const { email } = await createUser({ tenantId, role: 'owner' });

    const res = await login({ email, password: PASSWORD, category: 'employer' });

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email, role: 'owner', mustChangePassword: false });
    expect(res.body.user.tenant.id).toBe(tenantId);
    const claims = jwt.decode(res.body.token);
    expect(claims.exp - claims.iat).toBe(10 * 60 * 60);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('accepts the email in any letter case', async () => {
    const tenantId = await createTenant();
    const { email } = await createUser({ tenantId, role: 'supervisor' });
    const res = await login({ email: email.toUpperCase(), password: PASSWORD, category: 'employee' });
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('supervisor');
  });

  it('gives the same message for a wrong password and an unknown email', async () => {
    const tenantId = await createTenant();
    const { email } = await createUser({ tenantId });

    const wrongPassword = await login({ email, password: 'Wrong1234', category: 'employer' });
    const unknownEmail = await login({ email: uniqueEmail('nobody'), password: PASSWORD, category: 'employer' });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body.error.message).toBe('Email or password is incorrect');
    expect(unknownEmail.body.error.message).toBe('Email or password is incorrect');
  });

  it('refuses a login category that does not match the account, like a wrong password', async () => {
    const tenantId = await createTenant();
    const { email } = await createUser({ tenantId, role: 'client' });
    const res = await login({ email, password: PASSWORD, category: 'employer' });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Email or password is incorrect');
  });

  it('refuses the Platform Admin on the public page', async () => {
    const res = await login({ email: TEST_ADMIN.email, password: TEST_ADMIN.password, category: 'employer' });
    expect(res.status).toBe(401);
  });

  it('returns 400 with field messages when the category is missing', async () => {
    const res = await login({ email: 'someone@buildora.test', password: PASSWORD });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.fields.category).toBeDefined();
  });

  it('locks the email for 15 minutes after 5 failed attempts in a row', async () => {
    const tenantId = await createTenant();
    const { email } = await createUser({ tenantId });
    for (let i = 0; i < 5; i += 1) {
      await login({ email, password: 'Wrong1234', category: 'employer' });
    }
    const res = await login({ email, password: PASSWORD, category: 'employer' });
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('refuses a deactivated login', async () => {
    const tenantId = await createTenant();
    const { email } = await createUser({ tenantId, role: 'employee', membershipStatus: 'deactivated' });
    const res = await login({ email, password: PASSWORD, category: 'employee' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_DEACTIVATED');
  });

  it('refuses users of a suspended business', async () => {
    const tenantId = await createTenant({ status: 'suspended' });
    const { email } = await createUser({ tenantId });
    const res = await login({ email, password: PASSWORD, category: 'employer' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('TENANT_SUSPENDED');
  });

  it('refuses an expired starting password', async () => {
    const tenantId = await createTenant();
    const { email } = await createUser({
      tenantId, mustChangePassword: true, tempExpiresAt: new Date(Date.now() - 60_000),
    });
    const res = await login({ email, password: PASSWORD, category: 'employer' });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Your starting password has expired. Ask for a new one.');
  });
});

describe('POST /auth/admin/login (/admin-login page)', () => {
  it('signs in the Platform Admin with no tenant', async () => {
    const res = await adminLogin({ email: TEST_ADMIN.email, password: TEST_ADMIN.password });
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('platform_admin');
    expect(res.body.user.tenant).toBeNull();
  });

  it('refuses every other account with the same message', async () => {
    const tenantId = await createTenant();
    const { email } = await createUser({ tenantId });
    const res = await adminLogin({ email, password: PASSWORD });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Email or password is incorrect');
  });
});

describe('Sessions and the first password change', () => {
  it('rejects requests without a valid token', async () => {
    expect((await request(app).get('/api/v1/auth/me')).status).toBe(401);
    expect((await me('not-a-token')).status).toBe(401);
  });

  it('allows only change-password until a new password is set, then ends the old session', async () => {
    const tenantId = await createTenant();
    const { email } = await createUser({
      tenantId, role: 'employee', mustChangePassword: true, tempExpiresAt: new Date(Date.now() + 86_400_000),
    });

    const first = await login({ email, password: PASSWORD, category: 'employee' });
    expect(first.status).toBe(200);
    expect(first.body.user.mustChangePassword).toBe(true);
    const oldToken = first.body.token;

    const blocked = await me(oldToken);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');

    const weak = await request(app).post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${oldToken}`)
      .send({ newPassword: 'short' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.fields.newPassword).toBeDefined();

    const same = await request(app).post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${oldToken}`)
      .send({ newPassword: PASSWORD });
    expect(same.status).toBe(400);

    // The forced change does not ask for the starting password again
    const changed = await request(app).post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${oldToken}`)
      .send({ newPassword: 'MyNewPass2027' });
    expect(changed.status).toBe(200);

    expect((await me(oldToken)).status).toBe(401);
    const ok = await me(changed.body.token);
    expect(ok.status).toBe(200);
    expect(ok.body.user).toMatchObject({ email, role: 'employee', employeeType: 'tfn', mustChangePassword: false });
  });

  it('asks for the current password on a normal password change', async () => {
    const tenantId = await createTenant();
    const { email } = await createUser({ tenantId });
    const { body } = await login({ email, password: PASSWORD, category: 'employer' });
    const change = (b) => request(app).post('/api/v1/auth/change-password').set('Authorization', `Bearer ${body.token}`).send(b);

    const missing = await change({ newPassword: 'Another2027' });
    expect(missing.status).toBe(400);
    expect(missing.body.error.fields.currentPassword).toBeDefined();

    const ok = await change({ currentPassword: PASSWORD, newPassword: 'Another2027' });
    expect(ok.status).toBe(200);
  });

  it('ends existing sessions when the business is suspended', async () => {
    const tenantId = await createTenant();
    const { email } = await createUser({ tenantId });
    const { body } = await login({ email, password: PASSWORD, category: 'employer' });
    expect((await me(body.token)).status).toBe(200);

    await query(`UPDATE tenants SET status = 'suspended', suspended_reason = 'Test' WHERE id = $1`, [tenantId]);

    expect((await me(body.token)).status).toBe(401);
  });
});
