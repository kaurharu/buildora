import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs } from '../../test-utils.jsx';
import { mailtoLink, smsLink } from '../invitation/InvitationPage.jsx';

const admin = { id: 'a1', email: 'admin@example.com', fullName: 'Harper Admin', role: 'platform_admin', tenant: null, mustChangePassword: false };
const trades = { items: [
  { id: '11111111-1111-1111-1111-111111111111', name: 'Builder', status: 'active', tenantCount: 0 },
  { id: '22222222-2222-2222-2222-222222222222', name: 'Painter', status: 'active', tenantCount: 0 },
] };
const message = 'Hi Alex,\n\nBuildora has set up a workspace for Harbour Build Co.\n\nStarting password: Kq7mPz2xWr4N';

describe('Admin: tenants', () => {
  it('lists contractors with their owner and status', async () => {
    signInAs(admin);
    mockApi([{ status: 200, body: { items: [{
      id: 't1', businessName: 'Harbour Build Co', status: 'active', createdAt: '2027-01-05T00:00:00Z', userCount: 1,
      owner: { fullName: 'Alex Tran', email: 'alex@example.com' }, trades: [{ id: 'x', name: 'Builder' }],
    }] } }]);
    renderApp('/admin/tenants');
    expect(await screen.findByText('Harbour Build Co')).toBeInTheDocument();
    expect(screen.getByText(/Alex Tran/)).toBeInTheDocument();
    expect(screen.getByText('Active', { selector: '.status-chip' })).toBeInTheDocument();
  });

  it('creates a contractor and opens the User added screen with the message', async () => {
    const user = userEvent.setup();
    signInAs(admin);
    const fetchMock = mockApi([
      { status: 200, body: trades },
      { status: 201, body: {
        tenant: { id: 't1', businessName: 'Harbour Build Co' },
        invitation: { subject: 'Your Buildora login', message, email: 'alex@example.com', phone: '0412 000 111' },
      } },
    ]);
    renderApp('/admin/tenants/new');
    await user.type(await screen.findByLabelText('Business name'), 'Harbour Build Co');
    await user.click(await screen.findByRole('button', { name: 'Painter' }));
    await user.type(screen.getByLabelText('Owner full name'), 'Alex Tran');
    await user.type(screen.getByLabelText('Owner email'), 'alex@example.com');
    await user.type(screen.getByLabelText(/Mobile/), '0412 000 111');
    await user.click(screen.getByRole('button', { name: 'Create contractor' }));

    expect(await screen.findByText('Contractor added')).toBeInTheDocument();
    expect(screen.getByTestId('invite-message')).toHaveTextContent('Starting password: Kq7mPz2xWr4N');
    for (const name of ['Share', 'Email', 'Text message', 'Copy']) {
      expect(screen.getByRole(name === 'Email' || name === 'Text message' ? 'link' : 'button', { name })).toBeInTheDocument();
    }
    const sent = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(sent.tradeIds).toEqual(['22222222-2222-2222-2222-222222222222']);
    expect(sent.temporaryPassword).toBeUndefined();
  });

  it('shows the API field messages on the form', async () => {
    const user = userEvent.setup();
    signInAs(admin);
    mockApi([
      { status: 200, body: trades },
      { status: 409, body: { error: { code: 'EMAIL_IN_USE', message: 'This email already has a Buildora login.', fields: { ownerEmail: 'This email already has a Buildora login' } } } },
    ]);
    renderApp('/admin/tenants/new');
    await user.click(await screen.findByRole('button', { name: 'Create contractor' }));
    expect(await screen.findByText('This email already has a Buildora login')).toBeInTheDocument();
  });
});

describe('Admin: invited contractors', () => {
  it('shows who invited a pending contractor, activates it, and allows it to invite', async () => {
    const user = userEvent.setup();
    signInAs(admin);
    const pending = {
      id: 't2', businessName: 'Top Roofs', status: 'pending', createdAt: '2027-01-05T00:00:00Z', userCount: 1, mayInviteSubs: false,
      owner: { fullName: 'Sam Lee', email: 'sam@example.com' }, trades: [], invitedBy: { id: 't1', businessName: 'Harbour Build Co' },
    };
    const fetchMock = mockApi([
      { status: 200, body: { tenant: pending } },
      { status: 200, body: { tenant: { ...pending, status: 'active' } } },
      { status: 200, body: { tenant: { ...pending, status: 'active', mayInviteSubs: true } } },
    ]);
    renderApp('/admin/tenants/t2');
    expect(await screen.findByText(/Invited by Harbour Build Co\./)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Activate contractor' }));
    expect(await screen.findByText('Contractor activated')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'May invite subcontractors' }));
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ allowed: true });
  });
});

describe('User added screen buttons', () => {
  it('Copy puts the message on the clipboard', async () => {
    const user = userEvent.setup();
    signInAs(admin);
    mockApi([
      { status: 200, body: trades },
      { status: 201, body: { tenant: { id: 't1', businessName: 'Harbour Build Co' }, invitation: { subject: 'Your Buildora login', message, email: 'alex@example.com', phone: null } } },
    ]);
    renderApp('/admin/tenants/new');
    await user.click(await screen.findByRole('button', { name: 'Create contractor' }));
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    await user.click(await screen.findByRole('button', { name: 'Copy' }));
    expect(writeText).toHaveBeenCalledWith(message);
    expect(screen.getByRole('button', { name: 'Copied ✓' })).toBeInTheDocument();
  });

  it('builds Email and Text message links with the message ready', () => {
    expect(mailtoLink({ email: 'a@b.com', subject: 'Your Buildora login', message: 'Hi A' }))
      .toBe('mailto:a%40b.com?subject=Your%20Buildora%20login&body=Hi%20A');
    expect(smsLink({ phone: '0412 000 111', message: 'Hi A' })).toBe('sms:0412000111?&body=Hi%20A');
  });
});

describe('Admin: access', () => {
  it('does not let a contractor open the admin console', () => {
    signInAs({ ...admin, role: 'owner', tenant: { id: 't', businessName: 'X' } });
    renderApp('/admin/tenants');
    expect(screen.getByRole('heading', { name: 'Not available for your role' })).toBeInTheDocument();
  });
});

describe('Admin: tax rates', () => {
  it('shows each value with its dates, and plans a change', async () => {
    const user = userEvent.setup();
    signInAs(admin);
    const gst = { key: 'gst_rate', current: { id: 'g1', value: 10, effectiveFrom: '2000-07-01' }, earlier: [], upcoming: [] };
    const fetchMock = mockApi([
      { status: 200, body: { items: [gst] } },
      { status: 201, body: { items: [{ ...gst, upcoming: [{ id: 'g2', value: 12.5, effectiveFrom: '2027-07-01' }] }] } },
    ]);
    renderApp('/admin/tax-rates');
    expect(await screen.findByText('10%')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('What changes'), 'gst_rate');
    await user.type(screen.getByLabelText('New value'), '12.5');
    await user.type(screen.getByLabelText('First day'), '2027-07-01');
    await user.click(screen.getByRole('button', { name: 'Plan this change' }));
    expect(await screen.findByText('12.5%')).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ key: 'gst_rate', value: '12.5', effectiveFrom: '2027-07-01' });
  });
});
