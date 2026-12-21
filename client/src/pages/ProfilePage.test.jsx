import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs } from '../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const employee = { id: 'e1', email: 'jordan@example.com', fullName: 'Jordan Mills', role: 'employee', employeeType: 'tfn', tenant, mustChangePassword: false };
const profile = { fullName: 'Jordan Mills', preferredName: null, email: 'jordan@example.com', phone: null, homeAddress: null };

describe('My profile (FR-USR-08)', () => {
  it('saves the Personal tab and shows the email read-only', async () => {
    const user = userEvent.setup();
    signInAs(employee);
    const fetchMock = mockApi([
      { status: 200, body: { profile } },
      { status: 200, body: { profile: { ...profile, preferredName: 'Jordy', phone: '0412 345 678' } } },
    ]);
    renderApp('/profile');
    const email = await screen.findByLabelText('Login email');
    expect(email).toHaveValue('jordan@example.com');
    expect(email).toHaveAttribute('readonly');

    await user.type(screen.getByLabelText(/Preferred name/), 'Jordy');
    await user.type(screen.getByLabelText(/Mobile/), '0412 345 678');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Profile saved')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Jordy' })).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ preferredName: 'Jordy', phone: '0412 345 678' });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).email).toBeUndefined();
  });

  it('shows the other tabs as previews', async () => {
    const user = userEvent.setup();
    signInAs(employee);
    mockApi([{ status: 200, body: { profile } }]);
    renderApp('/profile');
    await user.click(screen.getByRole('tab', { name: 'Emergency' }));
    expect(screen.getByText('Available in Stage 2. This tab will hold:')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Business' })).not.toBeInTheDocument();
  });
});
