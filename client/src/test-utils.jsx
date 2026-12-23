import { vi } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext.jsx';
import { ToastProvider } from './components/Toast.jsx';
import App from './App.jsx';

// Renders the whole app at one address, as if the user typed it in the browser
export function renderApp(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

// Fake API: each entry answers one request in order
export function mockApi(responses) {
  const fetchMock = vi.fn();
  for (const r of responses) {
    fetchMock.mockResolvedValueOnce({ ok: r.status < 400, status: r.status, json: async () => r.body });
  }
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

// Fake API by address, for screens that ask several things at once: { 'GET /trades': { items: [] } }.
// status is optional; a function gets the sent body and gives the answer.
export function mockRoutes(routes) {
  const fetchMock = vi.fn(async (url, { method = 'GET', body } = {}) => {
    const key = `${method} ${String(url).split('/api/v1')[1].split('?')[0]}`;
    if (!(key in routes)) throw new Error(`No fake answer for ${key}`);
    const answer = typeof routes[key] === 'function' ? routes[key](body && JSON.parse(body)) : routes[key];
    const { status = 200, ...json } = answer;
    return { ok: status < 400, status, json: async () => json, blob: async () => new Blob(['file']) };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
export const sentBody = (fetchMock, method, path) =>
  JSON.parse(fetchMock.mock.calls.findLast(([url, o]) => o?.method === method && (!path || String(url).includes(path)))[1].body);

// Pretend a user is already signed in
export function signInAs(user) {
  localStorage.setItem('buildora.token', 'test-token');
  localStorage.setItem('buildora.user', JSON.stringify(user));
}
