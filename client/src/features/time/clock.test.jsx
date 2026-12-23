import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs } from '../../test-utils.jsx';
import { hoursText } from './hours.js';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const worker = { id: 'u1', email: 'jordan@example.com', fullName: 'Jordan Mills', role: 'employee', employeeType: 'tfn', tenant, mustChangePassword: false };
const site = { id: 'p1', name: '12 Wattle St', suburb: 'Paddington', hasLocation: true };
const nothing = { open: null, sites: [site], entries: [], weekMinutes: 0 };
const open = { id: 'e1', projectId: 'p1', projectName: '12 Wattle St', workDate: '2026-12-23', clockedInAt: new Date().toISOString(), clockedOutAt: null };
const done = { ...open, clockedOutAt: open.clockedInAt, breakMinutes: 30, workedMinutes: 450, outOnSite: null };

function phoneAt(coords) {
  vi.stubGlobal('navigator', {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    geolocation: { getCurrentPosition: (ok, fail) => (coords ? ok({ coords }) : fail({ code: 1 })) },
  });
}
const sent = (fetchMock, i) => JSON.parse(fetchMock.mock.calls[i][1].body);

describe('Clock in and out', () => {
  it('writes minutes as hours', () => {
    expect([0, 45, 60, 455].map(hoursText)).toEqual(['0 min', '45 min', '1 h', '7 h 35 min']);
  });

  it('sends the location when clocking in at the only site', async () => {
    const user = userEvent.setup();
    signInAs(worker);
    phoneAt({ latitude: -27.46, longitude: 153, accuracy: 12 });
    const fetchMock = mockApi([{ status: 200, body: nothing }, { status: 201, body: { ...nothing, open } }]);
    renderApp('/clock');
    await user.click(await screen.findByRole('button', { name: 'Clock in' }));
    expect(await screen.findByText('You are clocked in')).toBeInTheDocument();
    expect(sent(fetchMock, 1)).toEqual({ projectId: 'p1', location: { latitude: -27.46, longitude: 153, accuracy: 12 }, requestId: expect.any(String) });
  });

  it('does not clock in without a location, or when the API says you are too far away', async () => {
    const user = userEvent.setup();
    signInAs(worker);
    phoneAt(null);
    const far = 'You are 600 m from 12 Wattle St. Clock in when you are within 150 m.';
    const fetchMock = mockApi([{ status: 200, body: nothing }, { status: 422, body: { error: { code: 'OUTSIDE_SITE', message: far } } }]);
    renderApp('/clock');
    await user.click(await screen.findByRole('button', { name: 'Clock in' }));
    expect(await screen.findByText(/Location is turned off/)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    phoneAt({ latitude: -27.4, longitude: 153, accuracy: 12 });
    await user.click(screen.getByRole('button', { name: 'Clock in' }));
    expect(await screen.findByText(far)).toBeInTheDocument();
  });

  it('clocks out with a break, even when the location is off', async () => {
    const user = userEvent.setup();
    signInAs(worker);
    phoneAt(null);
    const fetchMock = mockApi([{ status: 200, body: { ...nothing, open } }, { status: 200, body: { ...nothing, entries: [done], weekMinutes: 450 } }]);
    renderApp('/clock');
    await user.selectOptions(await screen.findByLabelText('Unpaid break'), '30 minutes');
    await user.click(screen.getByRole('button', { name: 'Clock out' }));
    expect(await screen.findByText(/23 Dec 2026 · 7 h 30 min/)).toBeInTheDocument();
    expect(screen.getByText('Clocked out without a location')).toBeInTheDocument();
    expect(sent(fetchMock, 1)).toEqual({ breakMinutes: 30, location: null, requestId: expect.any(String) });
  });
});
