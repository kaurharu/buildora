import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockRoutes, renderApp, sentBody, signInAs } from '../test-utils.jsx';

const worker = { id: 'u1', email: 'jordan@example.com', fullName: 'Jordan Mills', role: 'employee', employeeType: 'tfn', tenant: { id: 't1', businessName: 'Harbour Build Co' }, mustChangePassword: false };
const PUBLIC_KEY = btoa('k'.repeat(65)).replace(/=/g, '');

// A pretend browser that can show messages
function phone({ allows = 'granted', userAgent = navigator.userAgent } = {}) {
  let current = null;
  const pushManager = {
    getSubscription: async () => current,
    subscribe: async ({ applicationServerKey }) => {
      current = {
        endpoint: 'https://fcm.googleapis.com/x', options: { applicationServerKey: applicationServerKey.buffer },
        toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'p', auth: 'a' } }),
        unsubscribe: async () => { current = null; },
      };
      return current;
    },
  };
  const Notification = { permission: 'default', requestPermission: async () => { Notification.permission = allows; return allows; } };
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal('Notification', Notification);
  vi.stubGlobal('navigator', {
    userAgent, platform: navigator.platform,
    serviceWorker: { getRegistration: async () => ({ pushManager }), addEventListener() {}, removeEventListener() {} },
  });
  return { subscribed: () => current !== null };
}
const routes = { 'GET /notifications': { items: [], unreadCount: 0 }, 'GET /push': { publicKey: PUBLIC_KEY }, 'POST /push': { status: 204 }, 'POST /push/off': { status: 204 } };

describe('Messages on this device', () => {
  it('turns them on with a test message, and off again', async () => {
    const user = userEvent.setup();
    signInAs(worker);
    const device = phone();
    const fetchMock = mockRoutes(routes);
    renderApp('/notifications');
    await user.click(await screen.findByRole('button', { name: 'Turn on messages' }));
    await user.click(await screen.findByRole('button', { name: 'Turn off messages' }));
    expect(sentBody(fetchMock, 'POST', '/push')).toEqual({ endpoint: 'https://fcm.googleapis.com/x' });
    expect(fetchMock.mock.calls.some(([, o]) => o?.body?.includes('"hello":true'))).toBe(true);
    expect(await screen.findByRole('button', { name: 'Turn on messages' })).toBeInTheDocument();
    expect(device.subscribed()).toBe(false);
  });

  it('says what to do when the browser does not allow it', async () => {
    const user = userEvent.setup();
    signInAs(worker);
    phone({ allows: 'denied' });
    mockRoutes(routes);
    renderApp('/notifications');
    await user.click(await screen.findByRole('button', { name: 'Turn on messages' }));
    expect(await screen.findByText(/does not allow messages/)).toBeInTheDocument();
  });

  it('stops the messages at sign-out, for the next person on this device', async () => {
    const user = userEvent.setup();
    signInAs(worker);
    const device = phone();
    mockRoutes({ ...routes, 'GET /me/profile': { profile: { email: worker.email, fullName: worker.fullName } }, 'POST /auth/logout': { status: 204 } });
    const page = renderApp('/notifications');
    await user.click(await screen.findByRole('button', { name: 'Turn on messages' }));
    await screen.findByRole('button', { name: 'Turn off messages' });
    page.unmount();
    renderApp('/profile');
    await user.click(await screen.findByRole('button', { name: 'Log out' }));
    await waitFor(() => expect(device.subscribed()).toBe(false));
  });

  it('explains the Home Screen on an iPhone', async () => {
    signInAs(worker);
    phone({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)' });
    mockRoutes(routes);
    renderApp('/notifications');
    expect(await screen.findByText('Add to Home Screen')).toBeInTheDocument();
  });
});
