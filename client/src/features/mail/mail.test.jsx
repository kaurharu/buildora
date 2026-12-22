import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, signInAs } from '../../test-utils.jsx';
import { browser } from './EmailSettingsPage.jsx';

const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant: { id: 't1', businessName: 'Harbour Build Co' }, mustChangePassword: false };
const connection = { provider: 'gmail', email: 'alex@gmail.example', status: 'active', connectedAt: '2026-12-22T04:00:00Z' };
const answer = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

describe('Email account', () => {
  it('sends the person to Google, offering only what is set up', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    vi.stubGlobal('fetch', vi.fn(async (url) => answer(url.endsWith('/start') ? { url: 'https://accounts.google.com/x' } : { connection: null, providers: ['gmail'] })));
    const goTo = vi.spyOn(browser, 'goTo').mockImplementation(() => {});
    renderApp('/settings/email');
    await user.click(await screen.findByRole('button', { name: 'Connect Gmail' }));
    expect(goTo).toHaveBeenCalledWith('https://accounts.google.com/x');
    expect(screen.queryByRole('button', { name: /Microsoft/ })).not.toBeInTheDocument();
    goTo.mockRestore();
  });

  it('finishes on return, using the code once', async () => {
    signInAs(owner);
    const fetchMock = vi.fn(async () => answer({ connection, providers: ['gmail'] }));
    vi.stubGlobal('fetch', fetchMock);
    renderApp('/settings/email/callback?code=c1&state=s1');
    expect(await screen.findByText('Connected')).toBeInTheDocument();
    const posts = fetchMock.mock.calls.filter(([url]) => url.endsWith('/finish'));
    expect(posts).toHaveLength(1);
    expect(JSON.parse(posts[0][1].body)).toEqual({ code: 'c1', state: 's1' });
  });

  it('says so when the person cancelled', async () => {
    signInAs(owner);
    vi.stubGlobal('fetch', vi.fn(async () => answer({})));
    renderApp('/settings/email/callback?error=access_denied&state=s1');
    expect(await screen.findByText('You cancelled, so no mailbox was connected.')).toBeInTheDocument();
  });

  it('offers to connect again when access was lost, and asks before disconnecting', async () => {
    const user = userEvent.setup();
    signInAs({ ...owner, role: 'supervisor' });
    let current = { ...connection, status: 'expired' };
    vi.stubGlobal('fetch', vi.fn(async (url, options) => {
      if (options?.method === 'DELETE') { current = null; return answer(null, 204); }
      return answer({ connection: current, providers: ['gmail'] });
    }));
    renderApp('/settings/email');
    expect(await screen.findByText('Sign in again')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Connect Gmail' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Disconnect' }));
    await user.click(screen.getByRole('button', { name: 'Yes, disconnect' }));
    expect(await screen.findByText('Connect your mailbox')).toBeInTheDocument();
  });
});
