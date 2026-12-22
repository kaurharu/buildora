import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, signInAs } from '../../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const client = { ...owner, id: 'c1', fullName: 'Sam Lee', role: 'client' };
const draft = {
  id: 'i1', number: null, title: 'Tax invoice', status: 'draft', projectId: 'p1', clientId: 'c1', clientEmail: 'sam@example.com', clientPhone: null,
  seller: { name: 'Harbour Build Co', abn: '51824753556', address: null }, buyerName: 'Sam Lee', jobName: '12 Wattle St', jobAddress: null, issuedOn: null, dueOn: '2027-01-05', overdue: false,
  notes: null, paymentDetails: 'BSB 000-000', gstRate: 10, subtotal: '1000.00', gst: '100.00', total: '1100.00', lines: [{ description: 'Slab stage', amount: '1000.00' }],
};
const issued = { ...draft, status: 'issued', number: 'INV-0001', issuedOn: '2026-12-22' };

function mockRoutes(routes) {
  const fetchMock = vi.fn(async (url, { method = 'GET' } = {}) => {
    const { status = 200, ...body } = routes[`${method} ${String(url).split('/api/v1')[1].split('?')[0]}`];
    return { ok: status < 400, status, json: async () => body };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('Invoices', () => {
  it('fills in the only client, adds GST while typing, and warns above the contract price', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({
      'GET /projects': { items: [{ id: 'p1', name: '12 Wattle St' }] },
      'GET /invoices/defaults/p1': { gstRate: 10, clients: [{ id: 'c1', fullName: 'Sam Lee' }], contractPrice: '5000.00', invoiced: '3500.00', paymentDetails: 'BSB 000-000' },
      'POST /invoices': { status: 201, invoice: draft }, 'GET /invoices/i1': { invoice: draft },
    });
    renderApp('/invoices/new');
    await user.selectOptions(await screen.findByLabelText('Project'), 'p1');
    expect(await screen.findByRole('option', { name: 'Sam Lee' })).toBeInTheDocument();
    expect(screen.getByLabelText('Client')).toHaveValue('c1');
    expect(screen.getByLabelText(/How to pay/)).toHaveValue('BSB 000-000');
    await user.type(screen.getByLabelText('Description of line 1'), 'Slab stage');
    await user.type(screen.getByLabelText('Amount of line 1'), '1,000');
    expect(screen.getByText('$1,100.00')).toBeInTheDocument();
    expect(screen.getByText(/After this invoice \$500\.00 is left/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Amount of line 1'), '0');
    expect(screen.getByText(/This is \$8,500\.00 more than the contract price/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByRole('heading', { name: 'Draft invoice' })).toBeInTheDocument();
    const body = JSON.parse(fetchMock.mock.calls.find(([, o]) => o?.method === 'POST')[1].body);
    expect(body).toMatchObject({ projectId: 'p1', clientId: 'c1', lines: [{ description: 'Slab stage', amount: '1,0000' }] });
  });

  it('asks before issuing, and explains when the ABN is missing', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const routes = { 'GET /invoices/i1': { invoice: draft }, 'POST /invoices/i1/issue': { status: 422, error: { code: 'ABN_MISSING', message: 'An invoice needs your ABN.' } } };
    mockRoutes(routes);
    renderApp('/invoices/i1');
    await user.click(await screen.findByRole('button', { name: 'Issue to client' }));
    await user.click(screen.getByRole('button', { name: 'Yes, issue' }));
    expect(await screen.findByText('An invoice needs your ABN.')).toBeInTheDocument();
    routes['POST /invoices/i1/issue'] = { invoice: issued };
    await user.click(screen.getByRole('button', { name: 'Issue to client' }));
    await user.click(screen.getByRole('button', { name: 'Yes, issue' }));
    expect(await screen.findByRole('heading', { name: 'INV-0001' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit invoice' })).not.toBeInTheDocument();
    expect(decodeURIComponent(screen.getByRole('link', { name: 'Email' }).href)).toContain('INV-0001 for 12 Wattle St is ready');
  });

  it('marks an invoice as paid, takes it back, and cancels it only with a reason', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const routes = {
      'GET /invoices/i1': { invoice: issued }, 'POST /invoices/i1/paid': { invoice: { ...issued, status: 'paid', paidOn: '2026-12-23' } }, 'DELETE /invoices/i1/paid': { invoice: issued },
      'POST /invoices/i1/cancel': { status: 400, error: { code: 'VALIDATION', message: 'Check the form', fields: { reason: 'Enter a reason. The client can read it.' } } },
    };
    mockRoutes(routes);
    renderApp('/invoices/i1');
    await user.click(await screen.findByRole('button', { name: 'Mark as paid' }));
    await user.click(screen.getByRole('button', { name: 'Save as paid' }));
    expect(await screen.findByText('Paid', { selector: '.status-chip' })).toBeInTheDocument();
    expect(screen.queryByText('How to pay')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Not paid after all' }));
    await user.click(await screen.findByRole('button', { name: 'Cancel this invoice' }));
    await user.click(screen.getByRole('button', { name: 'Yes, cancel it' }));
    expect(await screen.findByText('Enter a reason. The client can read it.')).toBeInTheDocument();
    routes['POST /invoices/i1/cancel'] = { invoice: { ...issued, status: 'cancelled', cancelledOn: '2026-12-23', cancelReason: 'Wrong amount' } };
    await user.type(screen.getByLabelText(/Reason/), 'Wrong amount');
    await user.click(screen.getByRole('button', { name: 'Yes, cancel it' }));
    expect(await screen.findByText(/Reason: Wrong amount/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark as paid' })).not.toBeInTheDocument();
  });

  it('shows the client what to pay and how, without the builder’s buttons', async () => {
    const user = userEvent.setup();
    signInAs(client);
    mockRoutes({ 'GET /invoices': { items: [{ ...issued, overdue: true }], hasMore: false }, 'GET /invoices/i1': { invoice: issued } });
    renderApp('/invoices');
    expect(await screen.findByText('Overdue')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '+ New invoice' })).not.toBeInTheDocument();
    await user.click(screen.getByText('INV-0001 · 12 Wattle St'));
    expect(await screen.findByRole('heading', { name: 'Tax invoice' })).toBeInTheDocument();
    expect(screen.getByText('51 824 753 556')).toBeInTheDocument();
    expect(screen.getByText(/Reference: INV-0001/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Email' })).not.toBeInTheDocument();
  });
});
