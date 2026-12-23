import { describe, it, expect } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockRoutes, sentBody, signInAs } from '../../test-utils.jsx';

const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant: { id: 't1', businessName: 'Harbour Build Co' }, mustChangePassword: false };
const data = {
  month: '2027-03', from: '2027-03-01', to: '2027-04-04', today: '2027-03-10',
  items: [
    { kind: 'subcontractor', id: 'w1', firstDay: '2027-02-20', lastDay: '2027-03-11', time: null, title: 'Bright Painting: Painter', detail: 'Lot 12', link: '/work-packages/w1' },
    { kind: 'delivery', id: 'd1', firstDay: '2027-03-10', lastDay: '2027-03-10', time: null, title: 'Delivery from Coastal Timber', detail: 'Lot 12', link: '/orders/d1' },
  ],
};

describe('Calendar (K6)', () => {
  it('shows today first, another day when it is chosen, and one kind only', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    mockRoutes({ 'GET /calendar': data });
    renderApp('/calendar');
    const list = async () => within(await screen.findByRole('region', { name: 'Chosen day' }));
    expect((await list()).getAllByRole('link')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: /11 March, 1 entry/ }));
    expect((await list()).getByRole('link')).toHaveAttribute('href', '/work-packages/w1');
    await user.click(screen.getByRole('button', { name: 'Deliveries' }));
    expect((await list()).getByText('Nothing on this day.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /10 March, 1 entry/ })).toBeInTheDocument();
  });

  it('adds an event on the chosen day', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({ 'GET /projects': { items: [{ id: 'p1', name: 'Lot 12', status: 'in_progress' }] }, 'POST /calendar/events': { status: 201, event: { id: 'e1' } }, 'GET /calendar': data });
    renderApp('/calendar/new?day=2027-03-12');
    await user.type(await screen.findByLabelText('Title'), 'Slab inspection');
    await user.selectOptions(screen.getByLabelText(/Project/), 'Lot 12');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('heading', { name: 'Calendar' })).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST', '/calendar/events')).toMatchObject({ title: 'Slab inspection', day: '2027-03-12', projectId: 'p1' });
  });
});
