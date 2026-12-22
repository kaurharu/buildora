import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs } from '../../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const timber = {
  id: 's1', businessName: 'Coastal Timber', contactName: 'Mia Chen', businessType: 'Timber yard', products: 'Pine framing',
  email: 'orders@coastal.example', phone: '07 5555 0101', abn: null, address: null, notes: null, status: 'active',
};

describe('Suppliers', () => {
  it('lists suppliers and searches them', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockApi([
      { status: 200, body: { items: [timber] } },
      { status: 200, body: { items: [] } },
    ]);
    renderApp('/suppliers');
    expect(await screen.findByRole('link', { name: /Coastal Timber/ })).toHaveAttribute('href', '/suppliers/s1');
    await user.type(screen.getByRole('searchbox', { name: 'Search suppliers' }), 'z');
    expect(await screen.findByText('No suppliers found')).toBeInTheDocument();
    expect(fetchMock.mock.calls[1][0]).toContain('/api/v1/suppliers?status=active&q=z');
  });

  it('shows the API message next to the wrong field, then saves', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockApi([
      { status: 400, body: { error: { code: 'VALIDATION_ERROR', message: 'Please check the highlighted fields.', fields: { email: 'Enter a valid email address' } } } },
      { status: 201, body: { supplier: timber } },
      { status: 200, body: { supplier: timber } },
    ]);
    renderApp('/suppliers/new');
    await user.type(await screen.findByLabelText('Business name'), 'Coastal Timber');
    await user.click(screen.getByRole('button', { name: 'Add supplier' }));
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Order email'), 'orders@coastal.example');
    await user.click(screen.getByRole('button', { name: 'Add supplier' }));
    expect(await screen.findByRole('heading', { name: 'Coastal Timber' })).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ businessName: 'Coastal Timber', email: 'orders@coastal.example' });
  });

  it('archives and restores a supplier', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockApi([
      { status: 200, body: { supplier: timber } },
      { status: 200, body: { supplier: { ...timber, status: 'archived' } } },
      { status: 200, body: { supplier: timber } },
    ]);
    renderApp('/suppliers/s1');
    await user.click(await screen.findByRole('button', { name: 'Archive supplier' }));
    await user.click(await screen.findByRole('button', { name: 'Restore supplier' }));
    expect(await screen.findByRole('button', { name: 'Archive supplier' })).toBeInTheDocument();
    expect(fetchMock.mock.calls[1][0]).toContain('/suppliers/s1/archive');
    expect(fetchMock.mock.calls[2][0]).toContain('/suppliers/s1/restore');
  });

  it('is not open to a site supervisor', async () => {
    signInAs({ ...owner, role: 'supervisor' });
    mockApi([]);
    renderApp('/suppliers');
    expect(await screen.findByRole('heading', { name: 'Not available for your role' })).toBeInTheDocument();
  });
});
