import { describe, it, expect } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockRoutes, renderApp, sentBody, signInAs } from '../../test-utils.jsx';
import { priceHints } from './benchmark.js';

const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant: { id: 't1', businessName: 'Harbour Build Co' }, mustChangePassword: false };
const pine = { id: 'm1', name: 'Pine', unit: 'm', unitPrice: '11.00', priceIncludesGst: true, supplierId: 's1', supplierName: 'Coastal', status: 'active' };
const city = { supplierId: 's2', supplierName: 'City Timber', price: '9.0000', day: '2026-12-20', source: 'quote' };
const coastal = { supplierId: 's1', supplierName: 'Coastal', price: '10.0000', day: '2026-12-01', source: 'library' };

describe('Supplier prices', () => {
  it('compares without GST and only speaks up when the difference matters', () => {
    const texts = (usual, offers, material = pine, supplierId = 's1') =>
      priceHints(material, { usual: usual && { price: usual, orders: 3 }, offers }, 10, supplierId).map((h) => h.text);
    expect(texts('10.0000', [coastal])).toEqual(['About what you usually pay ($10.00 excl. GST).']);
    expect(texts('8.0000', [city, coastal])).toEqual(['25% more than you usually pay ($8.00 excl. GST).', 'Cheaper at City Timber: $9.00 excl. GST.']);
    expect(texts(null, [city], pine, 's2')).toEqual([]); // City is the chosen supplier already
    expect(texts('8.0000', [city], { ...pine, unitPrice: null })).toEqual(['You usually pay $8.00 excl. GST.']);
    expect(priceHints(pine, undefined, 10, 's1')).toEqual([]);
  });

  it('shows the prices of a material and adds one', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const library = { id: 'p1', source: 'library', day: '2026-12-01', supplierName: 'Coastal', price: '10.0000', unit: 'm', orderId: null, orderNumber: null, note: null };
    const quote = { ...library, id: 'p2', source: 'quote', day: '2026-12-20', supplierName: 'City Timber', price: '9.0000', note: 'On the phone' };
    const fetchMock = mockRoutes({
      'GET /materials/m1': { material: pine }, 'GET /material-categories': { items: [] }, 'GET /item-types': { items: [] },
      'GET /suppliers': { items: [{ id: 's2', businessName: 'City Timber' }] },
      'GET /materials/m1/prices': { usual: { price: '10.0000', orders: 1 }, offers: [coastal], items: [library] },
      'POST /materials/m1/prices': { status: 201, usual: null, offers: [city, coastal], items: [quote, library] },
    });
    renderApp('/materials/m1');
    expect(await screen.findByText('Average of 1 order in the last 12 months')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '+ Add a price from a supplier' }));
    const who = await screen.findByLabelText('Who told you the price?');
    await within(who).findByRole('option', { name: 'City Timber' });
    await user.selectOptions(who, 's2');
    await user.type(screen.getByLabelText('Their price'), '9.90');
    await user.click(screen.getByLabelText('Their price includes GST'));
    await user.click(screen.getByRole('button', { name: 'Save their price' }));
    expect(await screen.findByText(/cheapest/)).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST', '/materials/m1/prices')).toMatchObject({ supplierId: 's2', unitPrice: '9.90', priceIncludesGst: true });
    expect(screen.getByRole('button', { name: /Delete the price of City Timber/ })).toBeInTheDocument();
  });
});
