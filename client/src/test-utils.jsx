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

// Pretend a user is already signed in
export function signInAs(user) {
  localStorage.setItem('buildora.token', 'test-token');
  localStorage.setItem('buildora.user', JSON.stringify(user));
}
