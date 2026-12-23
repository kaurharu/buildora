import { describe, it, expect } from 'vitest';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockRoutes, renderApp, sentBody, signInAs } from '../../test-utils.jsx';

const lee = { id: 'u1', email: 'lee@example.com', fullName: 'Lee Wong', role: 'client', tenant: { id: 't1', businessName: 'Harbour Build Co' }, mustChangePassword: false };
const here = { tenantId: 't1', businessName: 'Harbour Build Co', role: 'client', employeeType: null, unread: 0, isCurrent: true };
const other = { tenantId: 't2', businessName: 'Top Roofs', role: 'employee', employeeType: 'abn', unread: 2, isCurrent: false };
const menu = () => within(screen.getAllByRole('navigation', { name: 'Main menu' })[0]);

describe('Working with', () => {
  it('joins a business with the code', async () => {
    const user = userEvent.setup();
    signInAs(lee);
    let tries = 0;
    const fetchMock = mockRoutes({
      'GET /auth/workspaces': { items: [here], invitations: [{ id: 'i1', businessName: 'Top Roofs', role: 'employee', employeeType: 'abn' }] },
      'POST /auth/team-invitations/i1/accept': () => { tries += 1; return tries === 1 ? { status: 400, error: { code: 'VALIDATION_ERROR', fields: { code: 'This code is not right.' } } } : { items: [here, other], invitations: [] }; },
    });
    renderApp('/working-with');
    await user.type(await screen.findByLabelText('Code from their message'), 'ABCD-2345');
    await user.click(screen.getByRole('button', { name: 'Join' }));
    expect(await screen.findByText('This code is not right.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Join' }));
    expect(await screen.findByRole('button', { name: /Top Roofs.*2 new notifications/ })).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST', '/accept')).toEqual({ code: 'ABCD-2345' });
  });

  it('switches to the other business and shows its menu', async () => {
    const user = userEvent.setup();
    signInAs(lee);
    const next = { ...lee, role: 'employee', employeeType: 'abn', tenant: { id: 't2', businessName: 'Top Roofs' } };
    const fetchMock = mockRoutes({ 'GET /auth/workspaces': { items: [here, other], invitations: [] }, 'POST /auth/switch-workspace': { token: 'second', user: next }, 'GET /projects': { items: [] } });
    renderApp('/working-with');
    await user.click(await screen.findByRole('button', { name: /Top Roofs/ }));
    expect(await menu().findByRole('link', { name: /Working with.*Top Roofs/ })).toBeInTheDocument();
    expect(menu().getByRole('link', { name: 'My Invoices' })).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST', '/switch-workspace')).toEqual({ tenantId: 't2', asClient: false });
    expect(localStorage.getItem('buildora.token')).toBe('second');
  });

  it('follows a switch that happened in another tab', async () => {
    signInAs(lee);
    mockRoutes({ 'GET /auth/workspaces': { items: [here, other], invitations: [] } });
    renderApp('/working-with');
    await screen.findByRole('button', { name: /Top Roofs/ });
    localStorage.setItem('buildora.user', JSON.stringify({ ...lee, tenant: { id: 't2', businessName: 'Top Roofs' } }));
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'buildora.user' })); });
    expect(await menu().findByRole('link', { name: /Working with.*Top Roofs/ })).toBeInTheDocument();
  });
});
