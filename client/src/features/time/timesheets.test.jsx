import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs } from '../../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const person = { id: 'u1', fullName: 'Jordan Mills', role: 'employee', employeeType: 'tfn' };
const local = (day, time) => new Date(`2026-12-${day}T${time}`).toISOString();
const entry = {
  id: 'e1', projectId: 'p1', projectName: '12 Wattle St', workDate: '2026-12-21', clockedInAt: local(21, '07:00:20'), clockedOutAt: local(21, '15:00:40'),
  breakMinutes: 30, workedMinutes: 450, outOnSite: true, approved: false,
};
const sheet = (...entries) => ({ person, weekStart: '2026-12-21', today: '2026-12-23', entries, totalMinutes: entries.reduce((n, e) => n + e.workedMinutes, 0), projects: [{ id: 'p1', name: '12 Wattle St' }] });
const sent = (fetchMock, i) => JSON.parse(fetchMock.mock.calls[i][1].body);

describe('Timesheets', () => {
  it('shows who needs approval and who has no hours', async () => {
    signInAs(owner);
    mockApi([{ status: 200, body: { weekStart: '2026-12-21', today: '2026-12-23', earlier: { people: 1, week: '2026-12-14' }, items: [
      { ...person, entryCount: 2, openCount: 0, toApprove: 2, totalMinutes: 900 },
      { ...person, id: 'u2', fullName: 'Sam Lee', entryCount: 0, openCount: 0, toApprove: 0, totalMinutes: 0 },
    ] } }]);
    renderApp('/timesheets');
    expect(await screen.findByText('To approve')).toBeInTheDocument();
    expect(screen.getByText('No hours this week')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Show the latest' })).toHaveAttribute('href', '/timesheets?week=2026-12-14');
    expect(screen.getByRole('button', { name: 'Week after' })).toBeDisabled();
  });

  it('approves the minutes on screen', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockApi([{ status: 200, body: sheet(entry) }, { status: 200, body: sheet({ ...entry, approved: true }) }]);
    renderApp('/timesheets/u1');
    await user.click(await screen.findByRole('button', { name: 'Approve 7 h 30 min' }));
    expect(await screen.findByText('Approved')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Change' })).not.toBeInTheDocument();
    expect(sent(fetchMock, 1)).toEqual({ week: '2026-12-21', minutes: 450 });
  });

  it('keeps the exact times when only the break changes', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockApi([{ status: 200, body: sheet(entry) }, { status: 200, body: sheet(entry) }]);
    renderApp('/timesheets/u1');
    await user.click(await screen.findByRole('button', { name: 'Change' }));
    await user.selectOptions(screen.getByLabelText('Unpaid break'), '1 hour');
    await user.type(screen.getByLabelText('Reason'), 'Longer lunch');
    await user.click(screen.getByRole('button', { name: 'Save hours' }));
    expect(await screen.findByText('Hours changed')).toBeInTheDocument();
    expect(sent(fetchMock, 1)).toEqual({ projectId: 'p1', clockedInAt: entry.clockedInAt, clockedOutAt: entry.clockedOutAt, breakMinutes: 60, reason: 'Longer lunch' });
  });

  it('shows a worker their own week only', async () => {
    signInAs({ ...owner, ...person });
    const fetchMock = mockApi([{ status: 200, body: sheet({ ...entry, approved: true }) }]);
    renderApp('/timesheets');
    expect(await screen.findByRole('heading', { name: 'My timesheet' })).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toContain('/timesheets/mine');
    expect(screen.getByText('Approved')).toBeInTheDocument();
  });
});
