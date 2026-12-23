// Work without internet (K4). mode decides what the pretend network does.
import { describe, it, expect, vi } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockRoutes, renderApp, signInAs } from '../test-utils.jsx';
import { add, mine, sync } from './outbox.js';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const worker = { id: 'u1', email: 'jordan@example.com', fullName: 'Jordan Mills', role: 'employee', employeeType: 'tfn', tenant, mustChangePassword: false };
const page = { open: null, sites: [{ id: 'p1', name: '12 Wattle St', hasLocation: true }], entries: [], weekMinutes: 0 };
const open = { id: 'e1', projectId: 'p1', projectName: '12 Wattle St', workDate: '2026-12-23', clockedInAt: new Date().toISOString(), clockedOutAt: null };

function network(routes) {
  const answer = mockRoutes(routes);
  const net = { mode: 'on', sent: [] };
  vi.stubGlobal('fetch', async (url, options = {}) => {
    if (net.mode === 'off') throw new TypeError('offline');
    if (options.method && options.method !== 'GET') net.sent.push({ url: String(url).split('/api/v1')[1], body: options.body && JSON.parse(options.body) });
    const res = await answer(url, options);
    if (net.mode === 'answer lost') throw new TypeError('offline');
    return res;
  });
  vi.stubGlobal('navigator', {
    userAgent: navigator.userAgent, platform: navigator.platform,
    geolocation: { getCurrentPosition: (ok) => ok({ coords: { latitude: -27.46, longitude: 153, accuracy: 12 } }) },
  });
  return net;
}

describe('Without internet', () => {
  it('keeps the tap, shows it, and sends it with its age later', async () => {
    const user = userEvent.setup();
    signInAs(worker);
    let answer = page;
    const net = network({ 'GET /time-entries/mine': () => answer, 'POST /time-entries/clock-in': () => { answer = { ...page, open }; return { status: 201, ...answer }; } });
    const first = renderApp('/clock');
    await screen.findByRole('button', { name: 'Clock in' });
    first.unmount();

    net.mode = 'off';
    renderApp('/clock'); // opens from the copy
    await user.click(await screen.findByRole('button', { name: 'Clock in' }));
    expect(await screen.findByText('You are clocked in')).toBeInTheDocument();
    expect(screen.getByText(/No internet/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '1 waiting to be sent' })).toBeInTheDocument();

    net.mode = 'on';
    await act(sync);
    await waitFor(() => expect(screen.queryByText(/waiting to be sent/i)).not.toBeInTheDocument());
    expect(screen.getByText('You are clocked in')).toBeInTheDocument();
    expect(net.sent).toHaveLength(1);
    expect(net.sent[0].body).toMatchObject({ projectId: 'p1', secondsAgo: expect.any(Number) });
  });

  it('uses the same id again when only the answer was lost', async () => {
    const user = userEvent.setup();
    signInAs(worker);
    const net = network({ 'GET /time-entries/mine': page, 'POST /time-entries/clock-in': { status: 201, ...page, open } });
    renderApp('/clock');
    const button = await screen.findByRole('button', { name: 'Clock in' });
    net.mode = 'answer lost';
    await user.click(button);
    await screen.findByText('You are clocked in');
    net.mode = 'on';
    await act(sync);
    expect(new Set(net.sent.map((s) => s.body.requestId)).size).toBe(1);
    expect(net.sent.length).toBeGreaterThan(1);
  });

  it('keeps what the API refuses, with the reason, and sends the rest', async () => {
    const user = userEvent.setup();
    signInAs(worker);
    const net = network({
      'POST /time-entries/clock-in': { status: 422, error: { code: 'OUTSIDE_SITE', message: 'You are 600 m from 12 Wattle St.' } },
      'PUT /orders/o1/delivery': { order: {} },
    });
    await add({ kind: 'clock-in', title: 'Clock in at 12 Wattle St', data: { projectId: 'p1' } });
    await add({ kind: 'delivery', title: 'Delivery of PO-0001', data: { orderId: 'o1', items: [] } });
    renderApp('/unsent');
    await user.click(await screen.findByRole('button', { name: 'Send now' }));
    expect(await screen.findByText('You are 600 m from 12 Wattle St.')).toBeInTheDocument();
    expect(screen.queryByText('Delivery of PO-0001')).not.toBeInTheDocument();
    expect(net.sent).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }));
    expect(await screen.findByText('Everything is sent')).toBeInTheDocument();
  });

  it('never sends or shows the work of another person on the same phone', async () => {
    signInAs(worker);
    await add({ kind: 'clock-in', title: 'Clock in', data: { projectId: 'p1' } });
    signInAs({ ...worker, id: 'u2' });
    const net = network({ 'POST /time-entries/clock-in': { status: 201 } });
    await sync();
    expect(net.sent).toHaveLength(0);
    expect(mine()).toHaveLength(0);
    signInAs(worker);
    await sync();
    expect(net.sent).toHaveLength(1);
  });

  it('asks about a photo that may have arrived before it uploads again', async () => {
    signInAs(worker);
    const net = network({ 'POST /files/f1/confirm': { file: { id: 'f1' } } });
    await add({ kind: 'photo', title: 'Photo', file: new File(['x'], 'a.jpg', { type: 'image/jpeg' }), fileId: 'f1', data: { projectId: 'p1' } });
    await sync();
    expect(net.sent.map((s) => s.url)).toEqual(['/files/f1/confirm']);
    expect(mine()).toHaveLength(0);
  });
});
