import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs } from '../../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const person = { id: 'w1', fullName: 'Jo Singh', role: 'employee', employeeType: 'tfn' };
const item = (extra) => ({ id: 'l1', type: 'White Card', number: null, expiresOn: null, status: 'no_expiry', daysLeft: null, forBusiness: false, hasFile: true, person, ...extra });

describe('Compliance tracker', () => {
  it('shows counts and expired items first, and filters', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const expired = item({ id: 'l2', type: 'First aid certificate', expiresOn: '2026-12-18', status: 'expired', daysLeft: -3, hasFile: false });
    const fetchMock = mockApi([
      { status: 200, body: { items: [expired, item()], counts: { expired: 1, expiring: 0, valid: 0, no_expiry: 1 }, windowDays: 30 } },
      { status: 200, body: { items: [expired], counts: { expired: 1, expiring: 0, valid: 0, no_expiry: 1 }, windowDays: 30 } },
    ]);
    renderApp('/compliance');
    expect(await screen.findByText('Expired 3 days ago')).toBeInTheDocument();
    expect(screen.getByText('Due in 30 days')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Jo Singh' })[0]).toHaveAttribute('href', '/users/w1');

    await user.click(screen.getByRole('button', { name: 'Expired' }));
    expect(fetchMock.mock.calls[1][0]).toContain('/api/v1/compliance?status=expired');
  });
});
