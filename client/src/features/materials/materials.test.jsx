import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, signInAs } from '../../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const timber = { id: 'c1', parentId: null, name: 'Timber', path: 'Timber', depth: 0, status: 'active' };
const framing = { id: 'c2', parentId: 'c1', name: 'Framing', path: 'Timber › Framing', depth: 1, status: 'active' };
const length = { id: 't1', name: 'Timber length', unit: 'm', status: 'active' };
const pine = {
  id: 'm1', name: '90x45 MGP10 pine', categoryId: 'c2', categoryName: 'Framing', itemTypeId: 't1', itemTypeName: 'Timber length', unit: 'm',
  supplierId: null, supplierName: null, dimensions: null, specification: null, unitPrice: '1250.50', priceIncludesGst: false, notes: null, status: 'active',
};

// These screens load several lists at once, so answer by address instead of in order.
// Keys look like "GET /materials"; the longest match wins.
function mockRoutes(routes) {
  const fetchMock = vi.fn(async (url, options = {}) => {
    const call = `${options.method || 'GET'} ${url.split('/api/v1')[1]}`;
    const key = Object.keys(routes).filter((k) => call.startsWith(k)).sort((a, b) => b.length - a.length)[0];
    if (!key) throw new Error(`No fake answer for ${call}`);
    const { status = 200, ...body } = routes[key];
    return { ok: status < 400, status, json: async () => body };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
const called = (fetchMock, method, part) => fetchMock.mock.calls.find(([url, o]) => (o?.method || 'GET') === method && url.includes(part));

describe('Material library', () => {
  it('shows the price with its unit and filters by category', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({ 'GET /materials': { items: [pine] }, 'GET /material-categories': { items: [timber, framing] } });
    renderApp('/materials');
    expect(await screen.findByText('$1,250.50 per m excl. GST')).toBeInTheDocument();
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Category' }), 'Timber › Framing');
    expect(called(fetchMock, 'GET', 'categoryId=c2')).toBeTruthy();
  });

  it('asks for categories and units before the first material', async () => {
    signInAs(owner);
    mockRoutes({ 'GET /material-categories': { items: [] }, 'GET /item-types': { items: [] }, 'GET /suppliers': { items: [] } });
    renderApp('/materials/new');
    expect(await screen.findByRole('link', { name: 'Set up categories and units' })).toHaveAttribute('href', '/materials/setup');
  });

  it('adds a material, showing the unit of the chosen item type', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({
      'GET /material-categories': { items: [timber, framing] }, 'GET /item-types': { items: [length] }, 'GET /suppliers': { items: [] },
      'POST /materials': { status: 201, material: pine }, 'GET /materials/m1': { material: pine }, 'GET /materials/m1/prices': { usual: null, offers: [], items: [] },
    });
    renderApp('/materials/new');
    await user.type(await screen.findByLabelText('Material name'), '90x45 MGP10 pine');
    await user.selectOptions(screen.getByLabelText('Category'), 'c2');
    await user.selectOptions(screen.getByLabelText('Item type'), 't1');
    await user.type(screen.getByLabelText(/Price per m \(AUD\)/), '1250.50');
    await user.click(screen.getByRole('button', { name: 'Add material' }));
    expect(await screen.findByRole('heading', { name: '90x45 MGP10 pine' })).toBeInTheDocument();
    expect(JSON.parse(called(fetchMock, 'POST', '/materials')[1].body)).toMatchObject({ categoryId: 'c2', itemTypeId: 't1', unitPrice: '1250.50' });
  });

  it('adds a sub-category and explains why one in use cannot be archived', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({
      'GET /material-categories': { items: [timber] }, 'GET /item-types': { items: [length] },
      'POST /material-categories': { status: 201, items: [timber, framing] },
      'POST /material-categories/c1/archive': { status: 422, error: { code: 'CATEGORY_IN_USE', message: 'Move or archive its materials and sub-categories first.' } },
    });
    renderApp('/materials/setup');
    await user.type(await screen.findByLabelText('New category'), 'Framing');
    await user.selectOptions(await screen.findByLabelText('Inside'), 'c1');
    await user.click(screen.getByRole('button', { name: 'Add category' }));
    expect(await screen.findByRole('button', { name: 'Edit Framing' })).toBeInTheDocument();
    expect(JSON.parse(called(fetchMock, 'POST', '/material-categories')[1].body)).toEqual({ name: 'Framing', parentId: 'c1' });
    await user.click(screen.getByRole('button', { name: 'Archive Timber' }));
    expect(await screen.findByText(/Move or archive its materials/)).toBeInTheDocument();
  });

  it('adds a picture by sending it straight to storage, then removes it', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const withPicture = { ...pine, pictureUrl: 'https://storage.test/pine.jpg?token=1' };
    const fetchMock = mockRoutes({
      'GET /materials/m1': { material: pine }, 'GET /materials/m1/prices': { usual: null, offers: [], items: [] },
      'GET /material-categories': { items: [timber, framing] }, 'GET /item-types': { items: [length] }, 'GET /suppliers': { items: [] },
      'POST /materials/m1/picture': { status: 201, fileId: 'f1', upload: { url: 'https://storage.test/api/v1/upload' } },
      'PUT /upload': {},
      'POST /materials/m1/picture/f1/confirm': { material: withPicture },
      'DELETE /materials/m1/picture': { material: pine },
    });
    renderApp('/materials/m1');
    await user.upload(await screen.findByLabelText('Add picture'), new File(['x'], 'pine.jpg', { type: 'image/jpeg' }));
    expect(await screen.findByRole('img', { name: '90x45 MGP10 pine' })).toHaveAttribute('src', withPicture.pictureUrl);
    expect(called(fetchMock, 'PUT', 'https://storage.test/')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(await screen.findByLabelText('Add picture')).toBeInTheDocument();
  });
});
