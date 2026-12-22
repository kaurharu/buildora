import { describe, it, expect } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs } from '../../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const shift = { id: 's1', userId: 'u1', fullName: 'Jordan Mills', projectId: 'p1', projectName: '12 Wattle St', day: '2026-12-24', startsAt: '07:00', endsAt: '15:30', note: null };
const week = (...shifts) => ({ weekStart: '2026-12-21', today: '2026-12-23', shifts, people: [{ id: 'u1', fullName: 'Jordan Mills' }, { id: 'u2', fullName: 'Sam Lee' }], projects: [{ id: 'p1', name: '12 Wattle St' }] });

describe('Roster', () => {
  it('plans one person on several days, and offers no day that is over', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockApi([{ status: 200, body: week() }, { status: 201, body: week(shift) }]);
    renderApp('/roster');
    await user.click(await screen.findByRole('button', { name: '+ Add shifts' }));
    const form = screen.getByRole('group', { name: 'Days' });
    expect(within(form).getAllByRole('button')).toHaveLength(5);
    await user.selectOptions(screen.getByLabelText('Person'), 'Jordan Mills');
    await user.click(within(form).getByRole('button', { name: /24 Dec/ }));
    await user.click(screen.getByRole('button', { name: 'Save shifts' }));
    const thursday = await screen.findByRole('region', { name: /24 Dec/ });
    expect(within(thursday).getByText('7:00 am to 3:30 pm')).toBeInTheDocument();
    expect(screen.getByText('No shifts this week: Sam Lee')).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ userId: 'u1', projectId: 'p1', days: ['2026-12-24'], startsAt: '07:00', endsAt: '15:30' });
  });

  it('says how many shifts were copied', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    mockApi([{ status: 200, body: week() }, { status: 201, body: { ...week(shift), copied: 1, skipped: 2 } }]);
    renderApp('/roster');
    await user.click(await screen.findByRole('button', { name: 'Copy the week before' }));
    expect(await screen.findByText('1 copied, 2 left out because they no longer fit')).toBeInTheDocument();
  });

  it('shows a worker their own shifts', async () => {
    signInAs({ ...owner, role: 'employee', employeeType: 'tfn' });
    mockApi([{ status: 200, body: { today: '2026-12-24', shifts: [{ ...shift, address: '12 Wattle St, Paddington' }] } }]);
    renderApp('/roster');
    expect(await screen.findByText('Today')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '+ Add shifts' })).not.toBeInTheDocument();
  });
});
