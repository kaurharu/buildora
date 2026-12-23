import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs } from '../../test-utils.jsx';
import { usualHours } from './labels.js';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const worker = { ...owner, id: 'u1', fullName: 'Jordan Mills', role: 'employee', employeeType: 'tfn' };
const asked = { id: 'l1', type: 'annual', firstDay: '2027-01-04', lastDay: '2027-01-08', paidMinutes: 2280, note: null, status: 'requested', declineReason: null, canCancel: true };
const page = (requests = [], extra = {}) => ({ today: '2026-12-23', types: ['annual', 'personal', 'unpaid'], balance: { from: null, annualMinutes: 1800, personalMinutes: 600 }, requests, ...extra });
const sent = (fetchMock, i) => JSON.parse(fetchMock.mock.calls[i][1].body);

describe('Leave', () => {
  it('suggests 7.6 hours for each weekday', () => {
    expect(usualHours('2027-01-04', '2027-01-10')).toBe('38');
    expect(usualHours('2027-01-08', '2027-01-04')).toBe('');
  });

  it('sends a request with the suggested hours', async () => {
    const user = userEvent.setup();
    signInAs(worker);
    const fetchMock = mockApi([{ status: 200, body: page() }, { status: 201, body: page([asked]) }]);
    renderApp('/leave');
    expect(await screen.findByText('30 h')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Kind of leave'), 'annual');
    await user.type(screen.getByLabelText('First day'), '2027-01-04');
    await user.type(screen.getByLabelText('Last day'), '2027-01-08');
    expect(screen.getByLabelText('Hours of leave')).toHaveValue('38');
    await user.click(screen.getByRole('button', { name: 'Send to the office' }));
    expect(await screen.findByText('Waiting')).toBeInTheDocument();
    expect(sent(fetchMock, 1)).toMatchObject({ type: 'annual', firstDay: '2027-01-04', lastDay: '2027-01-08', hours: '38' });
  });

  it('asks an ABN worker only for the days', async () => {
    signInAs({ ...worker, employeeType: 'abn' });
    mockApi([{ status: 200, body: page([], { types: ['unavailable'], balance: null }) }]);
    renderApp('/leave');
    expect(await screen.findByText('Days you cannot work')).toBeInTheDocument();
    expect(screen.queryByLabelText('Kind of leave')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Hours of leave')).not.toBeInTheDocument();
  });

  it('warns the office about the balance and the roster before it approves', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const request = { ...asked, userId: 'u1', fullName: 'Jordan Mills', shiftCount: 2, balance: page().balance };
    const fetchMock = mockApi([
      { status: 200, body: { today: '2026-12-23', waiting: [request], upcoming: [], earlier: [] } },
      { status: 200, body: { today: '2026-12-23', waiting: [], upcoming: [{ ...request, status: 'approved' }], earlier: [] } },
    ]);
    renderApp('/leave');
    expect(await screen.findByText('Has 30 h. After this: 8 h below zero.')).toBeInTheDocument();
    expect(screen.getByText('2 shifts on these days will be taken off the roster.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Approve Jordan Mills' }));
    expect(await screen.findByText('Nothing is waiting.')).toBeInTheDocument();
    expect(fetchMock.mock.calls[1][0]).toContain('/leave/l1/approve');
  });
});
