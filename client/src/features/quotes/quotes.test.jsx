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
  'GET /cost-codes': { items: [{ id: 'k1', code: '01', name: 'Site works', status: 'active' }] },
  'GET /quotes/defaults': { gstRate: 10 },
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
    expect(sent(fetchMock, 'POST')).toMatchObject({ clientId: 'c1', title: 'Deck', markupPct: '15', lines: [{ description: 'Stairs', costCodeId: '', costAmount: '200' }] });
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
});
