import { describe, it, expect, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, signInAs } from '../../test-utils.jsx';

const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant: { id: 't1', businessName: 'Harbour Build Co' }, mustChangePassword: false };
const health = { color: 'green', label: 'On track', expectedPct: 0, tooEarly: false };
const money = { contractPrice: null, actual: '0.00', unpricedOrders: 0, invoiced: '0.00', paid: '0.00', overdue: '0.00', health, progressPct: 40, status: 'in_progress' };
const report = {
  items: [
    { ...money, id: 'p1', name: 'Zebra St', target: '1000.00', committed: '1250.00', actual: '500.00', over: true },
    { ...money, id: 'p2', name: 'Acacia St', target: null, committed: '0.00', over: false },
  ],
  totals: { target: '1000.00', contractPrice: '0.00', committed: '1250.00', actual: '500.00', invoiced: '0.00', paid: '0.00', overdue: '0.00' }, withoutBudget: 1,
};

describe('Reports', () => {
  it('shows each project against its target, and says which are over or have no budget', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = vi.fn(async (url) => ({ ok: true, status: 200, json: async () => (String(url).includes('/reports/') ? report : { items: [], unread: 0 }) }));
    vi.stubGlobal('fetch', fetchMock);
    renderApp('/reports');
    const zebra = within((await screen.findByRole('heading', { name: 'Zebra St' })).closest('li'));
    expect(zebra.getByText('Over')).toBeInTheDocument();
    expect(zebra.getByRole('img', { name: '125% of the target committed, 50% actual' })).toBeInTheDocument();
    expect(zebra.getByText('Committed costs are $250.00 over the target.')).toBeInTheDocument();
    expect(zebra.getByRole('link', { name: 'See the cost codes' })).toHaveAttribute('href', '/budgets?project=p1');
    expect(within(screen.getByRole('heading', { name: 'Acacia St' }).closest('li')).getByText('No budget yet')).toBeInTheDocument();
    expect(screen.getByText(/1 project has no budget yet/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'With closed ones' }));
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/reports/projects?closed=1'))).toBe(true);
  });
});
