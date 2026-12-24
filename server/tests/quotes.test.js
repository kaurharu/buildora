// Quotes (1.19, B2): costs plus markup, GST only when registered, private to the business
import { describe, it, expect, afterAll, beforeAll, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { addDays, todayLocal } from '../src/lib/dates.js';
import { createTenant, createUser, signedIn } from './helpers.js';

const as = ({ token }) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: send('get'), post: send('post'), put: send('put'), patch: send('patch'), delete: send('delete') };
};
const today = todayLocal();

let tenantId, owner, clientId, codes;
beforeAll(async () => {
  tenantId = await createTenant();
  await query('UPDATE tenants SET gst_registered = true WHERE id = $1', [tenantId]);
  owner = await signedIn(app, request, { tenantId });
  clientId = (await createUser({ tenantId, role: 'client' })).userId;
  codes = (await as(owner).post('/cost-codes/starter')).body.items;
});
afterAll(() => pool.end());
const code = (c) => codes.find((x) => x.code === c).id;
const body = (extra) => ({
  clientId, title: '12 Wattle St extension', street: '12 Wattle St', suburb: 'Paddington', state: 'QLD', postcode: '4064',
  startDate: '2027-02-01', targetEndDate: '2027-08-31', validUntil: addDays(today, 30), notes: '', markupPct: '12.5',
  lines: [{ description: 'Site works', costCodeId: code('01'), costAmount: '$38,000' }, { description: 'Skip bins', costCodeId: '', costAmount: '100.33' }], ...extra,
});

describe('Quotes (1.19, B2)', () => {
  let quote;
  it('creates Q-0001: cost, markup per line, then GST on the subtotal', async () => {
    const res = await as(owner).post('/quotes', body());
    expect(res.status).toBe(201);
    quote = res.body.quote;
    expect(quote).toMatchObject({
      number: 'Q-0001', status: 'draft', title: '12 Wattle St extension', markupPct: 12.5, gstRate: 10, notes: null,
      // 42750.00 + 112.87 (100.33 x 1.125 = 112.87125)
      costTotal: '38100.33', subtotal: '42862.87', profit: '4762.54', gst: '4286.29', total: '47149.16',
    });
    expect(quote.lines).toEqual([
      { description: 'Site works', costCodeId: code('01'), costCode: '01 Site works', costAmount: '38000.00', price: '42750.00' },
      { description: 'Skip bins', costCodeId: null, costCode: null, costAmount: '100.33', price: '112.87' },
    ]);
  });

  it('changes a draft and keeps its lines in order', async () => {
    const res = await as(owner).put(`/quotes/${quote.id}`, body({ title: 'Wattle deck', markupPct: 0, lines: [...body().lines].reverse() }));
    expect(res.body.quote).toMatchObject({ number: 'Q-0001', title: 'Wattle deck', profit: '0.00', subtotal: '38100.33' });
    expect(res.body.quote.lines.map((l) => l.description)).toEqual(['Skip bins', 'Site works']);
    const log = (await as(owner).get('/audit?type=quote')).body.items;
    expect(log.map((i) => i.summary)).toEqual(['Changed quote Q-0001', 'Created quote Q-0001']);
  });

  it('charges no GST while the business is not registered for it, and keeps the rate of a sent quote', async () => {
    const login = await signedIn(app, request);
    const client = (await createUser({ tenantId: login.tenantId, role: 'client' })).userId;
    expect((await as(login).get('/quotes/defaults')).body).toEqual({ gstRate: 0 });
    const { id } = (await as(login).post('/quotes', body({ clientId: client, markupPct: '', lines: [{ description: 'Deck', costAmount: '1000' }] }))).body.quote;
    const now = async () => (await as(login).get(`/quotes/${id}`)).body.quote;
    expect(await now()).toMatchObject({ gst: '0.00', total: '1000.00' });
    await query('UPDATE tenants SET gst_registered = true WHERE id = $1', [login.tenantId]);
    expect(await now()).toMatchObject({ gst: '100.00', total: '1100.00' });
    await query(`UPDATE quotes SET status = 'sent', sent_at = now(), gst_rate = 0 WHERE id = $1`, [id]);
    expect(await now()).toMatchObject({ gst: '0.00', total: '1000.00' });
  });

  it('shows a message on each wrong field and line', async () => {
    const res = await as(owner).post('/quotes', body({ clientId: '', title: '', postcode: '12', targetEndDate: '', markupPct: '900', lines: [{ description: 'Slab', costAmount: '5' }, { description: '', costAmount: '0' }] }));
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['clientId', 'lines.1.costAmount', 'lines.1.description', 'markupPct', 'postcode', 'targetEndDate', 'title']);
    const later = await as(owner).post('/quotes', body({ validUntil: addDays(today, -1) }));
    expect(later.body.error.fields.validUntil).toMatch(/today or a later/);
    expect((await as(owner).post('/quotes', body({ targetEndDate: '2027-01-01' }))).body.error.fields.targetEndDate).toMatch(/on or after/);
    expect((await as(owner).post('/quotes', body({ lines: [] }))).body.error.fields.lines).toMatch(/at least one/);
  });

  it('finds quotes by number, name or client, and by status', async () => {
    await as(owner).post('/quotes', body({ title: 'Pool house' }));
    const titles = async (qs) => (await as(owner).get(`/quotes?${qs}`)).body.items.map((x) => x.title);
    expect(await titles('')).toEqual(['Pool house', 'Wattle deck']);
    expect(await titles('q=q-0001')).toEqual(['Wattle deck']);
    expect(await titles('q=pool')).toEqual(['Pool house']);
    expect(await titles('status=sent')).toEqual([]);
  });

  it('locks a sent quote, and deletes only drafts', async () => {
    const { id } = (await as(owner).post('/quotes', body())).body.quote;
    await query(`UPDATE quotes SET status = 'sent', sent_at = now(), gst_rate = 10 WHERE id = $1`, [id]);
    expect((await as(owner).put(`/quotes/${id}`, body())).status).toBe(422);
    expect((await as(owner).delete(`/quotes/${id}`)).status).toBe(422);
    const draft = (await as(owner).post('/quotes', body())).body.quote.id;
    expect((await as(owner).delete(`/quotes/${draft}`)).status).toBe(204);
    expect((await as(owner).get(`/quotes/${draft}`)).status).toBe(404);
  });

  it('refuses people and cost codes from another business, and hides quotes from them and from other roles', async () => {
    const other = await signedIn(app, request);
    expect((await as(other).get(`/quotes/${quote.id}`)).status).toBe(404);
    expect((await as(other).put(`/quotes/${quote.id}`, body())).status).toBe(404);
    expect((await as(other).delete(`/quotes/${quote.id}`)).status).toBe(404);
    const res = await as(other).post('/quotes', body());
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['clientId', 'lines.0.costCodeId']);
    const staff = (await createUser({ tenantId, role: 'employee' })).userId;
    expect((await as(owner).post('/quotes', body({ clientId: staff }))).body.error.fields.clientId).toMatch(/client/);

    const admin = await signedIn(app, request, { tenantId, role: 'office_admin' });
    expect((await as(admin).get('/quotes')).status).toBe(200);
    for (const role of ['supervisor', 'employee', 'client']) {
      const login = await signedIn(app, request, { tenantId, role });
      expect((await as(login).get(`/quotes/${quote.id}`)).status).toBe(403);
    }
  });
});

describe('Sending and answering a quote (B2, B3)', () => {
  let client;
  beforeAll(async () => {
    client = await signedIn(app, request, { tenantId, role: 'client' });
  });
  const newSent = async (extra) => {
    const { id } = (await as(owner).post('/quotes', body({ clientId: client.userId, ...extra }))).body.quote;
    const sent = await as(owner).post(`/quotes/${id}/send`);
    expect(sent.body.quote).toMatchObject({ status: 'sent', gstRate: 10 });
    return { id, sentAt: sent.body.quote.sentAt };
  };
  const latest = async (login) => (await as(login).get('/notifications')).body.items[0];

  it('shows a sent quote to its client, with prices but never costs, markup or cost codes', async () => {
    const draft = (await as(owner).post('/quotes', body({ clientId: client.userId, title: 'Still a draft' }))).body.quote;
    expect((await as(client).get(`/client-quotes/${draft.id}`)).status).toBe(404);
    const { id } = await newSent({ title: 'Deck' });
    expect(await latest(client)).toMatchObject({ kind: 'quote', title: 'New quote from Test Builders Pty Ltd', link: `/quotes/${id}` });

    const list = (await as(client).get('/client-quotes')).body.items;
    expect(list.map((x) => x.title)).toEqual(['Deck']);
    const { quote } = (await as(client).get(`/client-quotes/${id}`)).body;
    expect(quote).toMatchObject({ total: '47149.16', from: { businessName: 'Test Builders Pty Ltd' }, expired: false });
    expect(quote.lines[0]).toEqual({ description: 'Site works', price: '42750.00' });
    expect(JSON.stringify([quote, list])).not.toMatch(/cost|markup|profit|38000|38100/i);
  });

  it('accepts once, tells the business, and then nothing can change it', async () => {
    const { id, sentAt } = await newSent({ title: 'Garage' });
    const res = await as(client).post(`/client-quotes/${id}/accept`, { sentAt });
    expect(res.body.quote.status).toBe('accepted');
    expect((await as(client).post(`/client-quotes/${id}/accept`, { sentAt })).status).toBe(200); // double tap
    expect((await as(client).post(`/client-quotes/${id}/decline`, { sentAt })).body.error.code).toBe('QUOTE_DECIDED');
    expect((await as(owner).post(`/quotes/${id}/take-back`)).body.error.code).toBe('QUOTE_ACCEPTED');
    const notes = (await as(owner).get('/notifications')).body.items.filter((n) => n.link === `/quotes/${id}`);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ title: expect.stringMatching(/^Test client accepted quote Q-/), body: 'Garage · $47,149.16. The project and its budget are ready.' });
  });

  it('declines with a reason; the business takes it back, changes it and sends it again', async () => {
    const { id, sentAt } = await newSent({ title: 'Fence' });
    await as(client).post(`/client-quotes/${id}/decline`, { sentAt, reason: 'Over our budget' });
    expect((await as(owner).get(`/quotes/${id}`)).body.quote).toMatchObject({ status: 'declined', declineReason: 'Over our budget' });
    expect((await latest(owner)).body).toBe('Over our budget');
    expect((await as(owner).post(`/quotes/${id}/take-back`)).body.quote).toMatchObject({ status: 'draft', declineReason: null, sentAt: null });
    expect((await as(client).get(`/client-quotes/${id}`)).status).toBe(404);
    expect((await as(owner).put(`/quotes/${id}`, body({ clientId: client.userId, markupPct: 0 }))).status).toBe(200);
    const again = (await as(owner).post(`/quotes/${id}/send`)).body.quote;

    // The old screen is still open on the client's phone: its price is not the one on offer now
    expect((await as(client).post(`/client-quotes/${id}/accept`, { sentAt })).body.error.code).toBe('QUOTE_CHANGED');
    expect((await as(client).post(`/client-quotes/${id}/accept`, { sentAt: again.sentAt })).body.quote.status).toBe('accepted');
  });

  it('cannot be accepted after its last day, or sent with a date that has passed', async () => {
    const { id, sentAt } = await newSent();
    await query('UPDATE quotes SET valid_until = $2 WHERE id = $1', [id, addDays(today, -1)]);
    expect((await as(client).get(`/client-quotes/${id}`)).body.quote.expired).toBe(true);
    expect((await as(client).post(`/client-quotes/${id}/accept`, { sentAt })).body.error.code).toBe('QUOTE_EXPIRED');
    await as(owner).post(`/quotes/${id}/take-back`);
    expect((await as(owner).post(`/quotes/${id}/send`)).body.error.code).toBe('QUOTE_EXPIRED');
  });

  it('keeps every other client and role out', async () => {
    const { id, sentAt } = await newSent();
    const neighbour = await signedIn(app, request, { tenantId, role: 'client' });
    const stranger = await signedIn(app, request, { role: 'client' });
    for (const login of [neighbour, stranger]) {
      expect((await as(login).get(`/client-quotes/${id}`)).status).toBe(404);
      expect((await as(login).post(`/client-quotes/${id}/accept`, { sentAt })).status).toBe(404);
    }
    expect((await as(owner).post(`/client-quotes/${id}/accept`, { sentAt })).status).toBe(403);
    expect((await as(client).post(`/quotes/${id}/send`)).status).toBe(403);
    expect((await as(client).post(`/client-quotes/${id}/accept`, {})).status).toBe(400);
  });
});

describe('An accepted quote becomes a project (B3)', () => {
  let client, templateId, specTemplateId;
  beforeAll(async () => {
    client = await signedIn(app, request, { tenantId, role: 'client' });
    const old = (await as(owner).post('/projects', { name: 'Old house', startDate: '2026-01-01', targetEndDate: '2026-12-31' })).body.project.id;
    const added = await as(owner).post(`/projects/${old}/stages`, { name: 'Slab' });
    await as(owner).post(`/stages/${added.body.stages[0].id}/jobs`, { title: 'Pour concrete' });
    await as(owner).post(`/projects/${old}/stages`, { name: 'Frame' });
    await as(owner).post(`/projects/${old}/spec-items`, { side: 'interior', category: 'Flooring', description: 'Engineered oak' });
    specTemplateId = (await as(owner).post('/spec-templates', { name: 'Standard finish', projectId: old })).body.items[0].id;
    templateId = (await as(owner).post('/stage-templates', { name: 'Single storey', projectId: old })).body.items[0].id;
  });
  const lines = [
    { description: 'Clear site', costCodeId: '', costAmount: '500' },
    { description: 'Slab', costAmount: '1000.10' }, { description: 'Extra slab', costAmount: '200.20' },
  ];
  async function accepted(extra) {
    const withCodes = lines.map((l, i) => (i ? { ...l, costCodeId: code('02') } : l));
    const { id } = (await as(owner).post('/quotes', body({ clientId: client.userId, lines: withCodes, markupPct: 10, ...extra }))).body.quote;
    const { sentAt } = (await as(owner).post(`/quotes/${id}/send`)).body.quote;
    return { id, res: await as(client).post(`/client-quotes/${id}/accept`, { sentAt }), sentAt };
  }
  const projectCount = async () => (await query('SELECT count(*)::int AS n FROM projects WHERE tenant_id = $1', [tenantId])).rows[0].n;

  it('creates the project with its client, budget and stages, and only once', async () => {
    const before = await projectCount();
    const { id, res, sentAt } = await accepted({ title: 'Granny flat', stageTemplateId: templateId, specTemplateId });
    const { projectId } = res.body.quote;
    await as(client).post(`/client-quotes/${id}/accept`, { sentAt });
    await as(owner).post(`/quotes/${id}/project`);
    expect(await projectCount()).toBe(before + 1);
    expect((await as(owner).get(`/quotes/${id}`)).body.quote.projectId).toBe(projectId);

    const { project, stages, team } = (await as(owner).get(`/projects/${projectId}`)).body;
    expect(project).toMatchObject({ name: 'Granny flat', street: '12 Wattle St', state: 'QLD', postcode: '4064', startDate: '2027-02-01', targetEndDate: '2027-08-31', jobsTotal: 1 });
    expect(stages.map((s) => [s.name, s.jobs.map((j) => j.title)])).toEqual([['Slab', ['Pour concrete']], ['Frame', []]]);
    expect(team.map((m) => [m.id, m.roleOnProject])).toEqual([[client.userId, 'client']]);

    expect((await as(owner).get(`/projects/${projectId}/specs`)).body.items).toMatchObject([{ category: 'Flooring', description: 'Engineered oak' }]);

    const { budget } = (await as(owner).get(`/projects/${projectId}/budget`)).body;
    expect(budget).toMatchObject({ targetAmount: '1700.30', contractPrice: '1870.33', expectedProfit: '170.03', unsplitAmount: '500.00' });
    expect(budget.lines).toMatchObject([{ code: '02', targetAmount: '1200.30' }]);

    // The client can open the project, but never its budget
    expect((await as(client).get(`/projects/${projectId}`)).status).toBe(200);
    expect((await as(client).get(`/projects/${projectId}/budget`)).status).toBe(403);
  });

  it('creates nothing at all when one part fails', async () => {
    const before = await projectCount();
    await query(`CREATE FUNCTION refuse_budget() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'test failure'; END $$ LANGUAGE plpgsql`);
    await query('CREATE TRIGGER refuse_budget BEFORE INSERT ON project_budgets FOR EACH ROW EXECUTE FUNCTION refuse_budget()');
    let failed;
    try {
      failed = await accepted({ title: 'Half made' });
    } finally {
      await query('DROP FUNCTION refuse_budget() CASCADE');
    }
    expect(failed.res.status).toBe(500);
    expect(await projectCount()).toBe(before);
    expect((await as(client).get(`/client-quotes/${failed.id}`)).body.quote.status).toBe('sent');
    expect((await as(client).post(`/client-quotes/${failed.id}/accept`, { sentAt: failed.sentAt })).body.quote.projectId).toBeTruthy();
  });

  it('makes the project later for a quote accepted before this step, or whose project was deleted', async () => {
    const { id, res } = await accepted({ title: 'Shed' });
    expect((await as(owner).delete(`/projects/${res.body.quote.projectId}`)).status).toBe(204);
    expect((await as(owner).get(`/quotes/${id}`)).body.quote.projectId).toBeNull();
    const again = (await as(owner).post(`/quotes/${id}/project`)).body.quote.projectId;
    expect((await as(owner).get(`/projects/${again}`)).body.project.name).toBe('Shed');
    const draft = (await as(owner).post('/quotes', body())).body.quote.id;
    expect((await as(owner).post(`/quotes/${draft}/project`)).status).toBe(422);
    expect((await as(client).post(`/quotes/${id}/project`)).status).toBe(403);
  });

  it('refuses templates from another business, and survives a deleted one', async () => {
    const other = await signedIn(app, request);
    const theirs = (await createUser({ tenantId: other.tenantId, role: 'client' })).userId;
    const wrong = await as(other).post('/quotes', body({ clientId: theirs, stageTemplateId: templateId, specTemplateId, lines: [{ description: 'Deck', costAmount: '5' }] }));
    expect(Object.keys(wrong.body.error.fields)).toEqual(['stageTemplateId', 'specTemplateId']);
    const { id } = (await as(owner).post('/quotes', body({ stageTemplateId: templateId, specTemplateId }))).body.quote;
    await as(owner).delete(`/stage-templates/${templateId}`);
    await as(owner).delete(`/spec-templates/${specTemplateId}`);
    expect((await as(owner).get(`/quotes/${id}`)).body.quote).toMatchObject({ stageTemplateId: null, specTemplateId: null });
  });
});

describe('A quote for a project that exists', () => {
  let client, projectId;
  const SITE = { street: '8 Ocean Rd', suburb: 'Manly', state: 'NSW', postcode: '2095', startDate: '2027-03-01', targetEndDate: '2027-09-30' };
  beforeEach(async () => {
    client = await signedIn(app, request, { tenantId, role: 'client' });
    projectId = (await as(owner).post('/projects', { name: 'Ocean house', clientId: client.userId, ...SITE })).body.project.id;
  });
  const forIt = (extra) => body({ clientId: client.userId, forProjectId: projectId, markupPct: 10, lines: [{ description: 'Deck', costCodeId: code('02'), costAmount: '1000' }], ...extra });
  const accept = async (extra) => {
    const made = await as(owner).post('/quotes', forIt(extra));
    const { id } = made.body.quote;
    const { sentAt } = (await as(owner).post(`/quotes/${id}/send`)).body.quote;
    return { id, sentAt, res: await as(client).post(`/client-quotes/${id}/accept`, { sentAt }) };
  };
  const budget = async () => (await as(owner).get(`/projects/${projectId}/budget`)).body.budget;
  const count = async () => (await query('SELECT count(*)::int AS n FROM projects WHERE tenant_id = $1', [tenantId])).rows[0].n;

  it('takes the address and dates from the project, also when they change before it is sent', async () => {
    const { quote } = (await as(owner).post('/quotes', forIt())).body;
    expect(quote).toMatchObject({ ...SITE, forProjectId: projectId, forProjectName: 'Ocean house', title: '12 Wattle St extension', projectId: null });
    await as(owner).patch(`/projects/${projectId}`, { street: '10 Ocean Rd', targetEndDate: '2027-10-31' });
    expect((await as(owner).post(`/quotes/${quote.id}/send`)).body.quote).toMatchObject({ street: '10 Ocean Rd', targetEndDate: '2027-10-31' });
  });

  it('makes no second project: the first quote becomes the budget, the next one is added', async () => {
    const before = await count();
    const first = await accept();
    expect(first.res.body.quote).toMatchObject({ status: 'accepted', projectId });
    expect((await as(client).post(`/client-quotes/${first.id}/accept`, { sentAt: first.sentAt })).status).toBe(200); // double tap
    expect(await budget()).toMatchObject({ targetAmount: '1000.00', contractPrice: '1100.00' });
    await accept({ lines: [{ description: 'Stairs', costCodeId: code('02'), costAmount: '200' }, { description: 'Lights', costCodeId: code('01'), costAmount: '50' }] });
    const now = await budget();
    expect(now).toMatchObject({ targetAmount: '1250.00', contractPrice: '1375.00', unsplitAmount: '0.00' });
    expect(now.lines.map((l) => [l.code, l.targetAmount])).toEqual([['01', '50.00'], ['02', '1200.00']]);
    expect(await count()).toBe(before);
    expect((await as(owner).get('/notifications')).body.items[0].body).toMatch(/It is in the budget of Ocean house\./);
  });

  it('adds only costs to a budget without a contract price, or replaces it when it is the main price', async () => {
    const plan = { targetAmount: '5000', contractPrice: '', contingencyPct: '10', lines: [{ costCodeId: code('01'), targetAmount: '4000' }] };
    expect((await as(owner).put(`/projects/${projectId}/budget`, plan)).status).toBe(200);
    await accept();
    expect(await budget()).toMatchObject({ targetAmount: '6000.00', contractPrice: null });
    await accept({ replacesBudget: true });
    const now = await budget();
    expect(now).toMatchObject({ targetAmount: '1000.00', contractPrice: '1100.00', contingencyPct: 10 });
    expect(now.lines.map((l) => l.code)).toEqual(['02']);
  });

  it('may have its own dates, and moves the end of the project only to a later day', async () => {
    const end = async () => (await as(owner).get(`/projects/${projectId}`)).body.project.targetEndDate;
    await accept({ ownDates: true, startDate: '2027-04-01', targetEndDate: '2027-05-01' });
    expect(await end()).toBe('2027-09-30');
    const { id } = await accept({ ownDates: true, startDate: '2027-04-01', targetEndDate: '2027-11-15' });
    expect((await as(owner).get(`/quotes/${id}`)).body.quote).toMatchObject({ street: '8 Ocean Rd', startDate: '2027-04-01', targetEndDate: '2027-11-15' });
    expect(await end()).toBe('2027-11-15');
  });

  it('refuses a project of somebody else, a closed one, and replacing a budget without that right', async () => {
    const wrong = async (extra, who = owner) => (await as(who).post('/quotes', forIt(extra))).body.error?.fields;
    expect(await wrong({ clientId })).toHaveProperty('forProjectId');
    const admin = await signedIn(app, request, { tenantId, role: 'office_admin', areas: ['quotes'] });
    expect(await wrong({ replacesBudget: true }, admin)).toHaveProperty('replacesBudget');
    expect(await wrong({}, admin)).toBeUndefined();

    const { id } = (await as(owner).post('/quotes', forIt())).body.quote;
    const waiting = (await as(owner).post('/quotes', forIt())).body.quote.id;
    const { sentAt } = (await as(owner).post(`/quotes/${waiting}/send`)).body.quote;
    await as(owner).post(`/projects/${projectId}/close`);
    expect(await wrong()).toHaveProperty('forProjectId');
    expect((await as(owner).post(`/quotes/${id}/send`)).body.error.code).toBe('PROJECT_CLOSED');
    expect((await as(client).post(`/client-quotes/${waiting}/accept`, { sentAt })).body.error.code).toBe('PROJECT_CLOSED');
    expect((await as(client).get(`/client-quotes/${waiting}`)).body.quote.status).toBe('sent');
  });

  it('goes on as new work when the project is deleted', async () => {
    const { id } = (await as(owner).post('/quotes', forIt({ title: 'Ocean deck' }))).body.quote;
    expect((await as(owner).delete(`/projects/${projectId}`)).status).toBe(204);
    expect((await as(owner).get(`/quotes/${id}`)).body.quote).toMatchObject({ forProjectId: null, street: '8 Ocean Rd' });
    const { sentAt } = (await as(owner).post(`/quotes/${id}/send`)).body.quote;
    const made = (await as(client).post(`/client-quotes/${id}/accept`, { sentAt })).body.quote.projectId;
    expect((await as(owner).get(`/projects/${made}`)).body.project.name).toBe('Ocean deck');
  });
});
