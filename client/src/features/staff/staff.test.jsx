import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, mockRoutes, signInAs } from '../../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const officeAdmin = { ...owner, id: 'oa1', fullName: 'Priya Shah', role: 'office_admin' };
const invitation = { subject: 'Your Buildora login', message: 'Hi Jordan,\n\nStarting password: Kq7mPz2xWr4N', email: 'jordan@example.com', phone: null };

describe('Staff screens', () => {
  it('lists staff with role and status', async () => {
    signInAs(owner);
    mockRoutes({ 'GET /users/invitations': { items: [] }, 'GET /users': { items: [
      { id: 'u1', fullName: 'Jordan Mills', email: 'jordan@example.com', role: 'employee', employeeType: 'abn', status: 'active', awaitingFirstLogin: true },
    ] } });
    renderApp('/users');
    expect(await screen.findByText('Jordan Mills')).toBeInTheDocument();
    expect(screen.getByText(/Employee \(ABN\)/)).toBeInTheDocument();
    expect(screen.getByText('Has not signed in yet')).toBeInTheDocument();
  });

  it('offers Office Admin only to the owner', async () => {
    signInAs(officeAdmin);
    renderApp('/users/new');
    expect(await screen.findByRole('radio', { name: 'Site Supervisor' })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Office Admin' })).not.toBeInTheDocument();
    expect(screen.getByText('Only the business owner can add Office Admins.')).toBeInTheDocument();
  });

  it('creates an ABN employee and opens User added', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockApi([{ status: 201, body: {
      user: { id: 'u1', fullName: 'Jordan Mills', email: 'jordan@example.com', role: 'employee', employeeType: 'abn' }, invitation,
    } }]);
    renderApp('/users/new');
    await user.type(await screen.findByLabelText('Full name'), 'Jordan Mills');
    await user.type(screen.getByLabelText('Email'), 'jordan@example.com');
    await user.click(screen.getByRole('radio', { name: 'ABN (invoices you)' }));
    await user.click(await screen.findByRole('checkbox', { name: 'Carpenter' }));
    await user.type(screen.getByRole('searchbox', { name: 'Search job roles' }), 'fork{Enter}');
    expect(screen.queryByRole('checkbox', { name: 'Carpenter' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Forklift Operator' }));
    expect(screen.getByRole('button', { name: 'Remove Carpenter' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Create login' }));

    expect(await screen.findByText('User added')).toBeInTheDocument();
    expect(screen.getByText(/Employee \(ABN\) · jordan@example.com/)).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ role: 'employee', employeeType: 'abn', jobRoles: ['Carpenter', 'Forklift Operator'] });
  });

  it('asks for job roles for a supervisor, but not for an Office Admin', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    renderApp('/users/new');
    await user.click(await screen.findByRole('radio', { name: 'Site Supervisor' }));
    expect(screen.getByRole('group', { name: /^Job roles/ })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Office Admin' }));
    expect(screen.queryByRole('group', { name: /^Job roles/ })).not.toBeInTheDocument();
  });
});

describe('Client screens', () => {
  it('creates a client and shows the invitation', async () => {
    const user = userEvent.setup();
    signInAs(officeAdmin);
    mockApi([{ status: 201, body: {
      client: { id: 'c1', fullName: 'Nina Kaur', email: 'nina@example.com', projects: [] },
      invitation: { ...invitation, message: 'Hi Nina,\n\nSign in as: Client' },
    } }]);
    renderApp('/clients/new');
    await user.type(await screen.findByLabelText('Full name'), 'Nina Kaur');
    await user.type(screen.getByLabelText('Email'), 'nina@example.com');
    await user.click(screen.getByRole('button', { name: 'Create client login' }));
    expect(await screen.findByTestId('invite-message')).toHaveTextContent('Sign in as: Client');
  });

  it('shows portal access on the client list', async () => {
    signInAs(owner);
    mockApi([{ status: 200, body: { items: [
      { id: 'c1', fullName: 'Nina Kaur', email: 'nina@example.com', portalAccess: 'not_linked', projects: [] },
    ] } }]);
    renderApp('/clients');
    expect(await screen.findByText('No project yet')).toBeInTheDocument();
  });
});
