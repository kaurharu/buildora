import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, signInAs } from '../../test-utils.jsx';
import { estimate } from './quoteText.js';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const quote = {
  id: 'q1', number: 'Q-0001', status: 'draft', clientId: 'c1', clientName: 'Sam Lee', title: '12 Wattle St extension', street: null, suburb: null, state: null, postcode: null,
  startDate: '2027-02-01', targetEndDate: '2027-08-31', validUntil: '2027-01-31', notes: null, markupPct: 12.5, gstRate: 10,
  costTotal: '38100.33', profit: '4762.54', subtotal: '42862.87', gst: '4286.29', total: '47149.16',
  lines: [
    { description: 'Site works', costCodeId: 'k1', costCode: '01 Site works', costAmount: '38000.00', price: '42750.00' },
    { description: 'Skip bins', costCodeId: null, costCode: null, costAmount: '100.33', price: '112.87' },
  ],
};
const lists = {
  'GET /clients': { items: [{ id: 'c1', fullName: 'Sam Lee', status: 'active' }, { id: 'c2', fullName: 'Old Client', status: 'deactivated' }] },
  'GET /projects': { items: [] },
  'GET /cost-codes': { items: [{ id: 'k1', code: '01', name: 'Site works', status: 'active' }] },
  'GET /quotes/defaults': { gstRate: 10 },
  'GET /stage-templates': { items: [{ id: 's1', name: 'Single storey', stages: [] }] },
  'GET /spec-templates': { items: [{ id: 'sp1', name: 'Standard finish', items: [] }] },
};

function mockRoutes(routes) {
  const fetchMock = vi.fn(async (url, { method = 'GET' } = {}) => {
    const { status = 200, ...body } = routes[`${method} ${String(url).split('/api/v1')[1].split('?')[0]}`];
    return { ok: status < 400, status, json: async () => body };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
const sent = (fetchMock, method) => JSON.parse(fetchMock.mock.calls.find(([, o]) => o?.method === method)[1].body);

describe('Quotes', () => {
  it('adds up markup and GST the same way as the API', () => {
    expect(estimate([{ costAmount: '$38,000' }, { costAmount: '100.33' }], '12.5', 10)).toEqual({
      prices: [42750, 112.87], cost: 38100.33, profit: 4762.54, subtotal: 42862.87, gst: 4286.29, total: 47149.16,
    });
    expect(estimate([{ costAmount: 'abc' }], '', 0)).toMatchObject({ total: 0 });
  });

  it('builds a quote with a live total', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({ ...lists, 'POST /quotes': { status: 201, quote }, 'GET /quotes/q1': { quote } });
    renderApp('/quotes/new');
    await user.selectOptions(await screen.findByLabelText('Client'), 'c1');
    expect(screen.queryByRole('option', { name: 'Old Client' })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Name of the job'), 'Deck');
    await user.selectOptions(screen.getByLabelText(/Stages for the project/), 's1');
    await user.selectOptions(screen.getByLabelText(/Specification for the project/), 'sp1');
    await user.type(screen.getByLabelText('Description of line 1'), 'Timber');
    await user.type(screen.getByLabelText('Cost of line 1'), '1000');
    await user.selectOptions(screen.getByLabelText('Cost code of line 1'), 'k1');
    expect(screen.getByText('$1,265.00')).toBeInTheDocument(); // 1000 + 15% + GST
    await user.click(screen.getByRole('button', { name: '+ Add line' }));
    await user.type(screen.getByLabelText('Description of line 2'), 'Stairs');
    await user.click(screen.getByRole('button', { name: 'Remove line 1' }));
    expect(screen.getByLabelText('Description of line 1')).toHaveValue('Stairs');
    await user.type(screen.getByLabelText('Cost of line 1'), '200');
    await user.click(screen.getByRole('button', { name: 'Save draft quote' }));
    expect(await screen.findByRole('heading', { name: 'Q-0001' })).toBeInTheDocument();
    expect(sent(fetchMock, 'POST')).toMatchObject({ clientId: 'c1', title: 'Deck', stageTemplateId: 's1', specTemplateId: 'sp1', markupPct: '15', lines: [{ description: 'Stairs', costCodeId: '', costAmount: '200' }] });
    expect(screen.getByText('$4,762.54')).toBeInTheDocument();
  });

  it('shows a wrong cost on its own line, and says when no GST is added', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    mockRoutes({ ...lists, 'GET /quotes/defaults': { gstRate: 0 }, 'GET /quotes/q1': { quote },
      'PUT /quotes/q1': { status: 400, error: { code: 'VALIDATION_ERROR', message: 'Please check the highlighted fields.', fields: { 'lines.1.costAmount': 'Enter your cost, for example 38000' } } } });
    renderApp('/quotes/q1/edit');
    expect(await screen.findByText(/No GST is added/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Enter your cost, for example 38000')).toBeInTheDocument();
    expect(screen.getByLabelText('Cost of line 2')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Cost of line 1')).not.toHaveAttribute('aria-invalid');
  });

  it('lists quotes and deletes a draft after asking', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({ 'GET /quotes': { items: [quote], hasMore: false }, 'GET /quotes/q1': { quote }, 'DELETE /quotes/q1': { status: 204 } });
    renderApp('/quotes');
    await user.click(await screen.findByRole('link', { name: /Q-0001 · 12 Wattle St extension/ }));
    await user.click(await screen.findByRole('button', { name: 'Delete draft' }));
    expect(fetchMock.mock.calls.some(([, o]) => o?.method === 'DELETE')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }));
    expect(await screen.findByRole('heading', { name: 'Quotes' })).toBeInTheDocument();
  });

  it('sends a draft after asking, then offers a message for the client', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const sentQuote = { ...quote, status: 'sent', sentAt: '2026-12-22T07:00:00.123Z', clientEmail: 'sam@example.com', clientPhone: '0400 000 000' };
    const fetchMock = mockRoutes({ 'GET /quotes/q1': { quote }, 'POST /quotes/q1/send': { quote: sentQuote }, 'POST /quotes/q1/take-back': { quote } });
    renderApp('/quotes/q1');
    await user.click(await screen.findByRole('button', { name: 'Send to client' }));
    expect(fetchMock.mock.calls.some(([, o]) => o?.method === 'POST')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Yes, send' }));
    expect((await screen.findByRole('link', { name: 'Email' })).href).toMatch(/^mailto:sam%40example\.com\?subject=Quote%20Q-0001/);
    expect(screen.queryByRole('link', { name: 'Edit quote' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Take back to change it' }));
    expect(await screen.findByRole('link', { name: 'Edit quote' })).toBeInTheDocument();
  });
});

describe('A quote for a project that exists', () => {
  const link = (id, access = 'active') => ({ id, name: id, status: 'planned', access });
  const site = { street: '12 Wattle St', suburb: 'Paddington', state: 'QLD', postcode: '4064', startDate: '2027-02-01', targetEndDate: '2027-08-31', status: 'planned' };
  const withProjects = {
    ...lists,
    'GET /clients': { items: [{ id: 'c1', fullName: 'Sam Lee', status: 'active', projects: [link('p1')] }, { id: 'c2', fullName: 'Nina Kaur', status: 'active', projects: [link('p1'), link('p2'), link('p3', 'archived')] },
      { id: 'c3', fullName: 'New Person', status: 'active', projects: [] }] },
    'GET /projects': { items: [{ id: 'p1', name: 'Wattle house', ...site }, { id: 'p2', name: 'Ocean flat', ...site, street: '8 Ocean Rd' }, { id: 'p3', name: 'Old shed', ...site, status: 'closed' }] },
  };

  it('fills itself from the only project of the client, and takes other dates when asked', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({ ...withProjects, 'POST /quotes': { status: 201, quote }, 'GET /quotes/q1': { quote: { ...quote, forProjectId: 'p1', forProjectName: 'Wattle house' } } });
    renderApp('/quotes/new');
    await user.selectOptions(await screen.findByLabelText('Client'), 'c1');
    expect(screen.getByText('12 Wattle St, Paddington, QLD 4064')).toBeInTheDocument();
    expect(screen.getByText('1 Feb 2027 to 31 Aug 2027')).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Suburb/)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Name of the job')).toHaveValue('Wattle house');
    await user.type(screen.getByLabelText('Name of the job'), ' deck');
    await user.click(screen.getByLabelText('Use other dates for this quote'));
    await user.clear(screen.getByLabelText('Target end date'));
    await user.type(screen.getByLabelText('Target end date'), '2027-10-15');
    await user.click(screen.getByRole('button', { name: 'Save draft quote' }));
    expect(await screen.findByRole('link', { name: 'Wattle house' })).toHaveAttribute('href', '/projects/p1');
    expect(sent(fetchMock, 'POST')).toMatchObject({ forProjectId: 'p1', title: 'Wattle house deck', ownDates: true, startDate: '2027-02-01', targetEndDate: '2027-10-15', replacesBudget: false });
  });

  it('lets me choose between several projects and new work', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes(withProjects);
    renderApp('/quotes/new');
    await user.selectOptions(await screen.findByLabelText('Client'), 'c2');
    await user.click(screen.getByRole('button', { name: 'Save draft quote' }));
    expect(screen.getByText('Choose a project, or New work')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, o]) => o?.method === 'POST')).toBe(false);
    expect(screen.queryByRole('option', { name: 'Old shed' })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Project'), 'p2');
    expect(screen.getByText('8 Ocean Rd, Paddington, QLD 4064')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'New work' }));
    expect(screen.getByLabelText('Name of the job')).toHaveValue('');
    expect(screen.getByLabelText(/^Suburb/)).toHaveValue('');
    // Somebody without a project gets the form for new work straight away
    await user.click(screen.getByRole('radio', { name: 'A project they already have' }));
    await user.selectOptions(screen.getByLabelText('Client'), 'c3');
    expect(screen.getByRole('radio', { name: 'New work' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'A project they already have' })).toBeDisabled();
  });
});

describe('Quote to project', () => {
  it('creates the missing project of an accepted quote, then links to it', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const done = { ...quote, status: 'accepted', decidedAt: '2026-12-22T07:00:00Z', projectId: null };
    mockRoutes({ 'GET /quotes/q1': { quote: done }, 'POST /quotes/q1/project': { quote: { ...done, projectId: 'p1' } } });
    renderApp('/quotes/q1');
    await user.click(await screen.findByRole('button', { name: 'Create project' }));
    expect(await screen.findByRole('link', { name: 'Project' })).toHaveAttribute('href', '/projects/p1');
    expect(screen.getByRole('link', { name: 'Budget' })).toHaveAttribute('href', '/budgets?project=p1');
  });
});

describe('Quotes for the client', () => {
  const client = { ...owner, id: 'c1', fullName: 'Sam Lee', role: 'client' };
  const offer = {
    id: 'q1', number: 'Q-0001', status: 'sent', title: 'Deck', street: null, suburb: null, state: null, postcode: null, startDate: '2027-02-01', targetEndDate: '2027-08-31',
    validUntil: '2027-01-31', expired: false, notes: null, gstRate: 10, subtotal: '1000.00', gst: '100.00', total: '1100.00', sentAt: '2026-12-22T07:00:00.123Z',
    decidedAt: null, declineReason: null, from: { businessName: 'Harbour Build Co', abn: '51824753556', address: null }, lines: [{ description: 'Timber', price: '1000.00' }],
  };

  it('opens a quote and accepts exactly the version on screen', async () => {
    const user = userEvent.setup();
    signInAs(client);
    const fetchMock = mockRoutes({ 'GET /client-quotes': { items: [offer] }, 'GET /client-quotes/q1': { quote: offer }, 'POST /client-quotes/q1/accept': { quote: { ...offer, status: 'accepted', projectId: 'p1' } } });
    renderApp('/quotes');
    await user.click(await screen.findByRole('link', { name: /Deck/ }));
    expect(await screen.findByText('Harbour Build Co', { selector: 'dd' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Accept quote' }));
    expect(screen.getByText(/You agree to \$1,100\.00 incl\. GST/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Yes, accept' }));
    expect(await screen.findByText(/You accepted this quote/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open your project' })).toHaveAttribute('href', '/projects/p1');
    expect(sent(fetchMock, 'POST')).toEqual({ sentAt: offer.sentAt });
  });

  it('declines with a reason, and loads the quote again when it was changed', async () => {
    const user = userEvent.setup();
    signInAs(client);
    const routes = { 'GET /client-quotes/q1': { quote: offer },
      'POST /client-quotes/q1/decline': { status: 409, error: { code: 'QUOTE_CHANGED', message: 'This quote was changed after you opened it. Please read it again.' } } };
    const fetchMock = mockRoutes(routes);
    renderApp('/quotes/q1');
    await user.click(await screen.findByRole('button', { name: 'Decline' }));
    await user.type(screen.getByLabelText(/Reason/), 'Too much');
    routes['GET /client-quotes/q1'] = { quote: { ...offer, total: '900.00' } };
    await user.click(screen.getByRole('button', { name: 'Yes, decline' }));
    expect(await screen.findByText('$900.00')).toBeInTheDocument();
    expect(screen.getByText(/changed after you opened it/)).toBeInTheDocument();
    expect(sent(fetchMock, 'POST')).toEqual({ sentAt: offer.sentAt, reason: 'Too much' });
  });

  it('cannot accept an expired quote', async () => {
    signInAs(client);
    mockRoutes({ 'GET /client-quotes/q1': { quote: { ...offer, expired: true } } });
    renderApp('/quotes/q1');
    expect(await screen.findByText(/This quote expired/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept quote' })).not.toBeInTheDocument();
  });
});
