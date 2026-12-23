import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, signInAs } from '../../test-utils.jsx';
import { estimate, newPrices } from './orderText.js';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const suppliers = [
  { id: 's1', businessName: 'Coastal Timber', email: 'orders@coastal.example', products: 'Pine' },
  { id: 's2', businessName: 'Ace Concrete', email: 'ace@example.com', products: 'Concrete' },
];
const material = (id, name, extra) => ({ id, name, unit: 'm', unitPrice: '7.80', priceIncludesGst: false, supplierId: 's1', ...extra });
const materials = [material('m1', '90x45 pine'), material('m2', 'Bracing strap', { unit: 'roll', supplierId: null }), material('m3', 'Concrete mix', { supplierId: 's2' })];
const order = { gstRate: 10,
  id: 'or1', number: 'PO-0001', status: 'draft', supplierId: 's1', supplierName: 'Coastal Timber', supplierEmail: 'orders@coastal.example',
  projectId: 'p1', projectName: 'Lot 12', deliveryAddress: '12 Banksia St', deliverOn: '2027-01-06', timeOfDay: 'morning', notes: null,
  itemCount: 1, unpricedCount: 0, subtotal: '936.00', gst: '93.60', total: '1029.60',
  items: [{ materialId: 'm1', name: '90x45 pine', unit: 'm', quantity: '120.00', unitPrice: '7.80', priceIncludesGst: false, lineTotal: '936.00' }],
};
const lists = {
  'GET /orders/defaults': { gstRate: 10 }, 'GET /suppliers': { items: suppliers }, 'GET /materials': { items: materials }, 'GET /materials/price-benchmarks': { items: [{ materialId: 'm1', usual: { price: '7.0000', orders: 4 }, offers: [] }] },
  'GET /cost-codes': { items: [{ id: 'c3', code: '03', name: 'Frame', status: 'active' }, { id: 'c9', code: '09', name: 'Old code', status: 'archived' }] },
  'GET /projects': { items: [{ id: 'p1', name: 'Lot 12', status: 'planned' }, { id: 'p2', name: 'Old job', status: 'closed' }] },
};

// Answers by address, because the form loads its lists at the same time
function mockRoutes(routes) {
  const fetchMock = vi.fn(async (url, options = {}) => {
    const call = `${options.method || 'GET'} ${url.split('/api/v1')[1]}`;
    const key = Object.keys(routes).filter((k) => call.startsWith(k)).sort((a, b) => b.length - a.length)[0];
    if (!key) throw new Error(`No fake answer for ${call}`);
    const { status = 200, ...body } = routes[key];
    return { ok: status < 400, status, json: async () => body, blob: async () => new Blob(['%PDF-']) };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
const called = (fetchMock, method, part) => fetchMock.mock.calls.find(([url, o]) => (o?.method || 'GET') === method && url.includes(part));

describe('Orders', () => {
  it('adds up GST the same way as the API', () => {
    expect(estimate([
      { quantity: '120', unitPrice: '7.80', priceIncludesGst: false },
      { quantity: '4', unitPrice: '39.00', priceIncludesGst: true },
      { quantity: '2.5', unitPrice: null, priceIncludesGst: false },
    ], 10)).toEqual({ subtotal: 1077.82, gst: 107.78, total: 1185.6 });
  });

  it('builds an order: finds a supplier, ticks an item and shows the live total', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({ ...lists, 'POST /orders': { status: 201, order }, 'GET /orders/or1': { order } });
    renderApp('/orders/new');
    await user.type(await screen.findByLabelText('Supplier'), 'coast');
    expect(screen.queryByRole('button', { name: /Ace Concrete/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Coastal Timber/ }));
    expect(screen.getByText('orders@coastal.example')).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Old job' })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Project'), 'p1');
    expect(screen.queryByRole('option', { name: '09 Old code' })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/Cost code/), 'c3');
    await user.type(screen.getByLabelText('Deliver on'), '2027-01-06');

    // Another supplier's item is hidden until asked for
    expect(screen.queryByRole('checkbox', { name: 'Concrete mix' })).not.toBeInTheDocument();
    expect(screen.queryByText(/usually pay/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: '90x45 pine' }));
    expect(screen.getByText('11% more than you usually pay ($7.00 excl. GST).')).toBeInTheDocument();
    const quantity = screen.getByLabelText('Quantity of 90x45 pine');
    await user.clear(quantity);
    await user.type(quantity, '120');
    expect(screen.getByText('1 item · $936.00 excl. GST')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save draft order' }));
    expect(await screen.findByRole('heading', { name: 'PO-0001' })).toBeInTheDocument();
    expect(JSON.parse(called(fetchMock, 'POST', '/orders')[1].body)).toMatchObject({
      supplierId: 's1', projectId: 'p1', costCodeId: 'c3', deliverOn: '2027-01-06', items: [{ materialId: 'm1', quantity: '120' }],
    });
  });

  it('changes the cost code of an order that was already delivered', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const delivered = { ...order, status: 'delivered', deliveredOn: '2027-01-06', problemCount: 0, costCodeId: null, costCode: null };
    const fetchMock = mockRoutes({ ...lists, 'GET /orders/or1': { order: delivered }, 'GET /orders/or1/emails': { items: [] }, 'POST /orders/or1/emails/sync': { items: [] },
      'PUT /orders/or1/cost-code': { order: { ...delivered, costCodeId: 'c3', costCode: '03 Frame' } } });
    renderApp('/orders/or1');
    await user.click(await screen.findByRole('button', { name: 'Choose a cost code' }));
    await user.selectOptions(await screen.findByLabelText('Cost code'), 'c3');
    expect(await screen.findByText('03 Frame')).toBeInTheDocument();
    expect(JSON.parse(called(fetchMock, 'PUT', '/cost-code')[1].body)).toEqual({ costCodeId: 'c3' });
  });

  it('shows a wrong quantity on the right item', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    mockRoutes({ ...lists, 'GET /orders/or1': { order },
      'PUT /orders/or1': { status: 400, error: { code: 'VALIDATION_ERROR', message: 'Please check the highlighted fields.', fields: { 'items.0.quantity': 'Enter a quantity above 0' } } } });
    renderApp('/orders/or1/edit');
    await user.click(await screen.findByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Enter a quantity above 0')).toBeInTheDocument();
    expect(screen.getByLabelText('Quantity of 90x45 pine')).toHaveAttribute('aria-invalid', 'true');
  });

  it('downloads the purchase order PDF with the sign-in token', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({ 'GET /orders/or1': { order }, 'GET /orders/or1/pdf': {} });
    URL.createObjectURL = vi.fn(() => 'blob:po');
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderApp('/orders/or1');
    await user.click(await screen.findByRole('button', { name: 'Download PDF' }));
    await vi.waitFor(() => expect(click).toHaveBeenCalled());
    expect(click.mock.contexts[0].download).toBe('PO-0001.pdf');
    expect(called(fetchMock, 'GET', '/orders/or1/pdf')[1].headers.Authorization).toMatch(/^Bearer /);
    click.mockRestore();
  });

  it('sends the edited email, and shows a wrong address on its field', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const draft = { order: { number: 'PO-0001', status: 'draft' }, connection: { provider: 'gmail', email: 'alex@gmail.example', status: 'active' }, email: { to: 'orders@coastal.example', subject: 'Purchase order PO-0001', body: 'Hi Sam' } };
    const routes = { 'GET /orders/or1/email': draft, 'POST /orders/or1/send': { status: 400, error: { message: 'Please check the highlighted fields.', fields: { to: 'Enter one valid email address' } } },
      'GET /orders/or1': { order: { ...order, status: 'sent' } }, 'GET /orders/or1/emails': { items: [] }, 'POST /orders/or1/emails/sync': { items: [] } };
    const fetchMock = mockRoutes(routes);
    renderApp('/orders/or1/email');
    await user.type(await screen.findByLabelText('Message'), ', thanks');
    await user.click(screen.getByRole('button', { name: 'Send order' }));
    expect(await screen.findByText('Enter one valid email address')).toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toHaveValue('Hi Sam, thanks');
    routes['POST /orders/or1/send'] = { order };
    await user.click(screen.getByRole('button', { name: 'Send order' }));
    expect(await screen.findByRole('heading', { name: 'PO-0001' })).toBeInTheDocument();
    expect(JSON.parse(called(fetchMock, 'POST', '/send')[1].body).body).toBe('Hi Sam, thanks');
    expect(JSON.parse(called(fetchMock, 'POST', '/send')[1].body).remind).toBe(true);
  });

  it('brings in the reply, updates the status and answers it', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const mail = (id, direction, body) => ({ id, direction, from: 'orders@coastal.example', to: 'orders@coastal.example', subject: 'PO-0001', body, attachments: direction === 'in' ? ['quote.pdf'] : [], sentAt: '2026-12-22T05:00:00Z' });
    const sent = mail('e1', 'out', 'Please confirm');
    const answer = mail('e2', 'in', 'Confirmed, thanks');
    const routes = { 'GET /orders/or1': { order: { ...order, status: 'sent' } }, 'GET /orders/or1/emails': { items: [sent], canReply: true },
      'POST /orders/or1/emails/sync': { items: [sent, answer], canReply: true, problem: null }, 'POST /orders/or1/reply': { items: [sent, answer, mail('e3', 'out', 'See you then')], canReply: true } };
    const fetchMock = mockRoutes(routes);
    renderApp('/orders/or1');
    expect(await screen.findByText('Confirmed, thanks')).toBeInTheDocument();
    expect(screen.getByText(/quote\.pdf/)).toBeInTheDocument();
    expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/orders/or1')).length).toBeGreaterThan(1); // the status was loaded again
    await user.type(screen.getByLabelText('Reply'), 'See you then');
    await user.click(screen.getByRole('button', { name: 'Send reply' }));
    expect(await screen.findByText('See you then', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByLabelText('Reply')).toHaveValue('');
  });

  it('spots a price in the reply that is not on the order', () => {
    const mail = (body, extra) => ({ direction: 'in', automatic: false, body, ...extra });
    expect(newPrices([mail('Pine is now $8.10 per m, total $1,069.20. Was $7.80, $1,029.60.')], order)).toEqual([8.1, 1069.2]);
    expect(newPrices([mail('Now $9'), mail('Sorry, $7.80 is right')], order)).toEqual([]);
    expect(newPrices([mail('$5', { automatic: true }), mail('$6', { direction: 'out' })], order)).toEqual([]);
  });

  it('confirms the order and undoes it', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const routes = { 'GET /orders/or1': { order: { ...order, status: 'replied' } }, 'GET /orders/or1/emails': { items: [] }, 'POST /orders/or1/emails/sync': { items: [] },
      'POST /orders/or1/status': { order: { ...order, status: 'confirmed' } } };
    const fetchMock = mockRoutes(routes);
    renderApp('/orders/or1');
    await user.click(await screen.findByRole('button', { name: 'Mark as confirmed' }));
    expect(JSON.parse(called(fetchMock, 'POST', '/status')[1].body)).toEqual({ action: 'confirm' });
    expect(await screen.findByRole('button', { name: 'Mark as dispatched' })).toBeInTheDocument();
    routes['POST /orders/or1/status'] = { order: { ...order, status: 'replied' } };
    await user.click(screen.getByRole('button', { name: 'Undo “Confirmed”' }));
    expect(await screen.findByRole('button', { name: 'Mark as confirmed' })).toBeInTheDocument();
  });

  it('updates the agreed price and shows the new total first', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({ 'GET /orders/or1': { order: { ...order, status: 'replied' } }, 'PUT /orders/or1/prices': { order }, 'GET /orders/or1/emails': { items: [] }, 'POST /orders/or1/emails/sync': { items: [] } });
    renderApp('/orders/or1/prices');
    const price = await screen.findByLabelText('90x45 pine, price per m');
    await user.clear(price);
    await user.type(price, '8.10');
    expect(screen.getByText('New total $1,069.20')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save prices' }));
    expect(await screen.findByRole('heading', { name: 'PO-0001' })).toBeInTheDocument();
    expect(JSON.parse(called(fetchMock, 'PUT', '/prices')[1].body)).toEqual({ items: [{ materialId: 'm1', unitPrice: '8.10', priceIncludesGst: false }] });
  });

  it('reorders with everything filled in except the date, leaving out archived items', async () => {
    signInAs(owner);
    const old = { ...order, status: 'delivered', items: [...order.items, { ...order.items[0], materialId: 'gone', name: 'Old strap' }] };
    mockRoutes({ ...lists, 'GET /orders/or1': { order: old } });
    renderApp('/orders/new?from=or1');
    expect(await screen.findByText(/left out: Old strap/)).toBeInTheDocument();
    expect(screen.getByText('orders@coastal.example')).toBeInTheDocument();
    expect(screen.getByLabelText('Project')).toHaveValue('p1');
    expect(screen.getByLabelText('Quantity of 90x45 pine')).toHaveValue('120');
    expect(screen.getByLabelText('Deliver on')).toHaveValue('');
  });

  it('records a short delivery with a docket photo', async () => {
    const user = userEvent.setup();
    signInAs({ ...owner, role: 'supervisor' });
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:docket', revokeObjectURL: () => {} }));
    const done = { ...order, status: 'delivered', deliveredOn: '2027-01-06', receivedByName: 'Sam Lee', problemCount: 1, docketUrl: 'https://files.example/d.jpg',
      items: [{ ...order.items[0], received: '100.00', damaged: '2.00' }] };
    const routes = { 'GET /orders?expected=1': { items: [{ ...order, status: 'confirmed', overdue: true }] },
      'GET /orders/or1': { order: { ...order, status: 'confirmed', items: [{ ...order.items[0], received: null, damaged: '0.00' }] } },
      'POST /orders/or1/docket': { status: 201, fileId: 'f1', upload: { url: 'https://files.example/api/v1/put' } }, 'PUT /put': {},
      'PUT /orders/or1/delivery': { order: done }, 'GET /orders/or1/emails': { items: [] }, 'POST /orders/or1/emails/sync': { items: [] } };
    const fetchMock = mockRoutes(routes);
    renderApp('/deliveries');
    expect(await screen.findByText('Overdue')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: /Coastal Timber/ }));
    await user.upload(await screen.findByLabelText('Add docket photo'), new File(['x'], 'd.jpg', { type: 'image/jpeg' }));
    expect(screen.getByAltText('Delivery docket')).toHaveAttribute('src', 'blob:docket');
    await user.click(screen.getByRole('checkbox', { name: /All 120 m of 90x45 pine/ }));
    for (const [label, value] of [['Received 90x45 pine', '100'], ['Damaged 90x45 pine', '2']]) {
      await user.clear(screen.getByLabelText(label));
      await user.type(screen.getByLabelText(label), value);
    }
    routes['GET /orders/or1'] = { order: done };
    await user.click(screen.getByRole('button', { name: 'Save delivery' }));
    expect(await screen.findByText('Short 20 m · Damaged 2 m')).toBeInTheDocument();
    expect(screen.getByAltText('Delivery docket of PO-0001')).toBeInTheDocument();
    expect(JSON.parse(called(fetchMock, 'PUT', '/delivery')[1].body)).toMatchObject({ docketFileId: 'f1', items: [{ materialId: 'm1', received: '100', damaged: '2' }] });
  });

  it('loads more orders at the end of a long list, without repeats', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const o = (n) => ({ ...order, id: `or${n}`, number: `PO-000${n}` });
    const fetchMock = mockRoutes({ 'GET /orders': { items: [o(3), o(2)], hasMore: true }, 'GET /orders?status=&q=&limit=50&offset=2': { items: [o(2), o(1)], hasMore: false } });
    renderApp('/orders');
    await user.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(await screen.findByText(/PO-0001/)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /PO-000/ })).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('says when the reminder goes out, and cancels it', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const sent = { ...order, status: 'sent', reminderOn: '2026-12-24' };
    mockRoutes({ 'GET /orders/or1': { order: sent }, 'GET /orders/or1/emails': { items: [] }, 'POST /orders/or1/emails/sync': { items: [] },
      'DELETE /orders/or1/reminder': { order: { ...sent, reminderOn: null } } });
    renderApp('/orders/or1');
    expect(await screen.findByText(/one reminder on Thu,? 24 Dec 2026/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel reminder' }));
    expect(await screen.findByText('Reminder cancelled')).toBeInTheDocument();
    expect(screen.queryByText(/one reminder on/)).not.toBeInTheDocument();
  });

  it('asks for a mailbox before sending', async () => {
    signInAs(owner);
    mockRoutes({ 'GET /orders/or1/email': { order: { number: 'PO-0001', status: 'draft' }, connection: null, email: { to: 'a@b.com', subject: 'S', body: 'B' } } });
    renderApp('/orders/or1/email');
    expect(await screen.findByRole('link', { name: 'Connect your mailbox' })).toHaveAttribute('href', '/settings/email');
    expect(screen.getByRole('button', { name: 'Send order' })).toBeDisabled();
  });

  it('asks before deleting a draft, and a sent order has no edit or delete', async () => {
    const user = userEvent.setup();
    signInAs({ ...owner, role: 'supervisor' });
    const fetchMock = mockRoutes({ 'GET /orders/or1': { order }, 'DELETE /orders/or1': { status: 204 }, 'GET /orders?': { items: [{ ...order, status: 'sent' }] }, 'GET /orders/or2': { order: { ...order, id: 'or2', status: 'sent' } }, 'POST /orders/or2/emails/sync': { items: [], canReply: false }, 'GET /orders/or2/emails': { canReply: false, items: [{ id: 'e1', direction: 'out', from: 'alex@gmail.example', to: 'orders@coastal.example', subject: 'Purchase order PO-0001', body: 'Hi Sam', sentAt: '2026-12-22T05:00:00Z' }] } });
    const view = renderApp('/orders/or1');
    await user.click(await screen.findByRole('button', { name: 'Delete draft' }));
    expect(called(fetchMock, 'DELETE', '/orders/or1')).toBeFalsy();
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }));
    expect(await screen.findByRole('link', { name: /PO-0001 · Coastal Timber/ })).toBeInTheDocument();
    view.unmount();
    renderApp('/orders/or2');
    expect(await screen.findByRole('heading', { name: 'PO-0001' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit order' })).not.toBeInTheDocument();
  });
});
