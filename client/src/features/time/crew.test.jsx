import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs } from '../../test-utils.jsx';
import { momentAfter } from './hours.js';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const supervisor = { id: 's1', email: 'priya@example.com', fullName: 'Priya Shah', role: 'supervisor', tenant, mustChangePassword: false };
const jordan = { id: 'u1', fullName: 'Jordan Mills', phone: null, open: null, hasDone: false, doneMinutes: 0, leftElsewhere: false };
const yesterday = new Date(2026, 11, 22, 7, 0);
const forgotten = { ...jordan, open: { here: true, id: 'e1', clockedInAt: yesterday.toISOString(), workDate: '2026-12-22', forgotten: true } };
const away = { ...jordan, id: 'u2', fullName: 'Sam Lee', open: { here: false } };
const page = (...workers) => ({ date: '2026-12-23', sites: [{ id: 'p1', name: '12 Wattle St', suburb: null, workers }] });
const sent = (fetchMock, i) => JSON.parse(fetchMock.mock.calls[i][1].body);

describe('Crew clock-in', () => {
  it('reads a time before the clock-in as the next morning', () => {
    expect(new Date(momentAfter(yesterday, '15:30')).getDate()).toBe(22);
    expect(new Date(momentAfter(yesterday, '02:00')).getDate()).toBe(23);
  });

  it('clocks a worker in with a reason, but not one who is at another site', async () => {
    const user = userEvent.setup();
    signInAs(supervisor);
    const here = { ...jordan, open: { here: true, id: 'e2', clockedInAt: new Date().toISOString(), workDate: '2026-12-23', forgotten: false } };
    const fetchMock = mockApi([{ status: 200, body: page(jordan, away) }, { status: 201, body: page(here, away) }]);
    renderApp('/crew');
    expect(await screen.findByText('Clocked in at another site')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Sam Lee/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clock in Jordan Mills' }));
    await user.type(screen.getByLabelText('Reason'), 'Phone was flat');
    await user.click(screen.getByRole('button', { name: 'Save clock-in' }));
    expect(await screen.findByText(/On site since/)).toBeInTheDocument();
    expect(sent(fetchMock, 1)).toMatchObject({ projectId: 'p1', userId: 'u1', reason: 'Phone was flat' });
  });

  it('asks for the real time when someone forgot to clock out', async () => {
    const user = userEvent.setup();
    signInAs(supervisor);
    const fetchMock = mockApi([{ status: 200, body: page(forgotten) }, { status: 200, body: page(jordan) }]);
    renderApp('/crew');
    expect(await screen.findByText('1 person forgot to clock out')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clock out Jordan Mills' }));
    await user.type(screen.getByLabelText('Reason'), 'Forgot');
    await user.click(screen.getByRole('button', { name: 'Save clock-out' }));
    expect(screen.getByText('Enter a time')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Left at'), '15:30');
    await user.selectOptions(screen.getByLabelText('Unpaid break'), '30 minutes');
    await user.click(screen.getByRole('button', { name: 'Save clock-out' }));
    expect(await screen.findByText('Not clocked in today')).toBeInTheDocument();
    const body = sent(fetchMock, 1);
    expect(body).toMatchObject({ breakMinutes: 30, reason: 'Forgot' });
    expect(new Date(body.leftAt).getHours()).toBe(15);
  });
});
