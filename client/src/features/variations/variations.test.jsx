import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, signInAs } from '../../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const client = { ...owner, id: 'c1', fullName: 'Sam Lee', role: 'client' };
const asked = {
  id: 'v1', number: 'V-0001', status: 'requested', projectId: 'p1', projectName: '12 Wattle St', title: 'Bigger window', description: 'Make it 2.4 m wide',
  createdAt: '2026-12-22T07:00:00Z', createdByName: 'Sam Lee', fromClient: true, canChange: true, pricedAt: null, price: null, gstRate: null, gst: null, total: null,
  extraDays: null, endDate: '2027-08-30', newEndDate: null, reply: null, photos: [],
};
const priced = { ...asked, status: 'priced', pricedAt: '2026-12-22T08:00:00Z', price: '1150.00', gstRate: 10, gst: '115.00', total: '1265.00', extraDays: 3, newEndDate: '2027-09-02', reply: 'New frame needed' };

function mockRoutes(routes) {
  const fetchMock = vi.fn(async (url, { method = 'GET' } = {}) => {
    const path = String(url).includes('/api/v1') ? String(url).split('/api/v1')[1].split('?')[0] : String(url);
    const { status = 200, ...body } = routes[`${method} ${path}`];
    return { ok: status < 400, status, json: async () => body };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
const sent = (fetchMock, method, end) => JSON.parse(fetchMock.mock.calls.find(([u, o]) => o?.method === method && String(u).endsWith(end))[1].body);

describe('Variations', () => {
  it('lets the client ask for a change with a photo', async () => {
    const user = userEvent.setup();
    signInAs(client);
    URL.createObjectURL = vi.fn(() => 'blob:wall');
    URL.revokeObjectURL = vi.fn();
    const withPhoto = { ...asked, photos: [{ id: 'f1', name: 'wall.jpg', url: 'https://storage.test/wall.jpg' }] };
    const fetchMock = mockRoutes({
      'GET /projects': { items: [{ id: 'p1', name: '12 Wattle St', status: 'in_progress' }, { id: 'p2', name: 'Old job', status: 'closed' }] },
      'POST /variations': { status: 201, variation: asked },
      'POST /variations/v1/photos': { status: 201, fileId: 'f1', upload: { url: 'https://storage.test/put' } },
      'PUT https://storage.test/put': {},
      'POST /variations/v1/photos/f1/confirm': { variation: withPhoto },
      'GET /variations/v1': { variation: withPhoto },
    });
    renderApp('/variations/new');
    expect(await screen.findByLabelText('Project')).toHaveValue('p1'); // the only open project
    await user.type(screen.getByLabelText('Short name'), 'Bigger window');
    await user.type(screen.getByLabelText('What should change?'), 'Make it 2.4 m wide');
    await user.upload(screen.getByTestId('photo-input'), new File(['x'], 'wall.jpg', { type: 'image/jpeg' }));
    expect(screen.getByAltText('Chosen 1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send to my builder' }));
    expect(await screen.findByAltText('Photo 1 of the change')).toBeInTheDocument();
    expect(screen.getByText('With your builder')).toBeInTheDocument();
    expect(sent(fetchMock, 'POST', '/variations')).toEqual({ projectId: 'p1', title: 'Bigger window', description: 'Make it 2.4 m wide' });
  });

  it('works out the price while the builder types', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({
      'GET /variations/v1': { variation: { ...asked, costAmount: null, markupPct: null, costCodeId: null, costCode: null } },
      'GET /cost-codes': { items: [{ id: 'k1', code: '03', name: 'Frame', status: 'active' }] },
      'GET /quotes/defaults': { gstRate: 10 },
      'PUT /variations/v1/price': { variation: { ...priced, costAmount: '1000.00', markupPct: 15, costCodeId: 'k1', costCode: '03 Frame' } },
    });
    renderApp('/variations/v1');
    await user.type(await screen.findByLabelText('Your cost'), '1000');
    expect(screen.getByText('$1,265.00')).toBeInTheDocument(); // 1000 + 15% + GST
    await user.clear(screen.getByLabelText('Extra days'));
    await user.type(screen.getByLabelText('Extra days'), '3');
    await user.selectOptions(screen.getByLabelText(/Cost code/), 'k1');
    await user.click(screen.getByRole('button', { name: 'Send price to client' }));
    expect(await screen.findByText('Only you see this')).toBeInTheDocument();
    expect(sent(fetchMock, 'PUT', '/price')).toEqual({ costAmount: '1000', markupPct: '15', extraDays: '3', costCodeId: 'k1', reply: '' });
  });

  it('shows the client the cost and time, and lists it with the total', async () => {
    const user = userEvent.setup();
    signInAs(client);
    mockRoutes({ 'GET /variations': { items: [priced], hasMore: false }, 'GET /variations/v1': { variation: priced } });
    renderApp('/variations');
    await user.click(await screen.findByText('V-0001 · Bigger window'));
    expect(await screen.findByText('$1,265.00')).toBeInTheDocument();
    expect(screen.getByText('30 Aug 2027 would become 2 Sept 2027')).toBeInTheDocument();
    expect(screen.queryByText('Only you see this')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add photos' })).not.toBeInTheDocument();
  });

  it('lets the client approve the price they see, and reloads when it changed meanwhile', async () => {
    const user = userEvent.setup();
    signInAs(client);
    const routes = {
      'GET /variations/v1': { variation: priced },
      'POST /variations/v1/accept': { status: 409, error: { code: 'PRICE_CHANGED', message: 'The price was changed after you opened this. Please read it again.' } },
    };
    const fetchMock = mockRoutes(routes);
    renderApp('/variations/v1');
    await user.click(await screen.findByRole('button', { name: 'Approve this change' }));
    expect(screen.getByText(/You agree to pay \$1,265\.00 incl\. GST\. 3 extra days/)).toBeInTheDocument();
    routes['GET /variations/v1'] = { variation: { ...priced, pricedAt: '2026-12-22T09:00:00Z', total: '1300.00' } };
    await user.click(screen.getByRole('button', { name: 'Yes, approve' }));
    expect(await screen.findByText('$1,300.00')).toBeInTheDocument();
    expect(sent(fetchMock, 'POST', '/accept')).toEqual({ pricedAt: priced.pricedAt });

    routes['POST /variations/v1/accept'] = { variation: { ...priced, status: 'approved', decidedAt: '2026-12-22T10:00:00Z', decidedByName: 'Sam Lee', decisionReason: null } };
    await user.click(screen.getByRole('button', { name: 'Approve this change' }));
    await user.click(screen.getByRole('button', { name: 'Yes, approve' }));
    expect(await screen.findByText('Sam Lee approved this change on 22 Dec 2026')).toBeInTheDocument();
    expect(screen.getByText('Moved to 2 Sept 2027')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Decline' })).not.toBeInTheDocument();
  });

  it('asks the builder for a reason before rejecting', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const routes = {
      'GET /variations/v1': { variation: { ...priced, costAmount: '1000.00', markupPct: 15, costCodeId: null, costCode: null } },
      'POST /variations/v1/reject': { status: 400, error: { code: 'VALIDATION_ERROR', message: 'Please check the highlighted fields.', fields: { reason: 'Write a reason for the client' } } },
    };
    mockRoutes(routes);
    renderApp('/variations/v1');
    await user.click(await screen.findByRole('button', { name: 'Reject this change' }));
    await user.click(screen.getByRole('button', { name: 'Yes, reject' }));
    expect(await screen.findByText('Write a reason for the client')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Reason'), 'The wall carries the roof');
    routes['POST /variations/v1/reject'] = { variation: { ...priced, status: 'rejected', decidedAt: '2026-12-22T10:00:00Z', decidedByName: 'Alex Tran', decisionReason: 'The wall carries the roof' } };
    await user.click(screen.getByRole('button', { name: 'Yes, reject' }));
    expect(await screen.findByText('Alex Tran rejected this change on 22 Dec 2026')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Change the price' })).not.toBeInTheDocument();
  });
});
