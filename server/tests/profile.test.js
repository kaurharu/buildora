import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { signedIn } from './helpers.js';

afterAll(async () => {
  await pool.end();
});

describe('My profile, Personal tab (FR-USR-08)', () => {
  it('shows and saves my own details, and keeps the email read-only', async () => {
    const me = await signedIn(app, request, { role: 'employee', employeeType: 'tfn' });
    const auth = (r) => r.set('Authorization', `Bearer ${me.token}`);

    const before = await auth(request(app).get('/api/v1/me/profile'));
    expect(before.status).toBe(200);
    expect(before.body.profile.email).toBe(me.email);

    const saved = await auth(request(app).patch('/api/v1/me/profile')).send({
      fullName: 'Jordan Mills', preferredName: 'Jordy', phone: '0412 345 678', homeAddress: '5 Gum Rd, Ipswich QLD 4305', email: 'new@example.com',
    });
    expect(saved.status).toBe(200);
    expect(saved.body.profile).toEqual({
      fullName: 'Jordan Mills', preferredName: 'Jordy', email: me.email, phone: '0412 345 678', homeAddress: '5 Gum Rd, Ipswich QLD 4305',
    });

    const me2 = await auth(request(app).get('/api/v1/auth/me'));
    expect(me2.body.user.preferredName).toBe('Jordy');
  });

  it('needs a full name and a signed-in user', async () => {
    const me = await signedIn(app, request, { role: 'client' });
    const res = await request(app).patch('/api/v1/me/profile').set('Authorization', `Bearer ${me.token}`).send({ fullName: '' });
    expect(res.status).toBe(400);
    expect(res.body.error.fields.fullName).toBeTruthy();
    expect((await request(app).get('/api/v1/me/profile')).status).toBe(401);
  });
});
