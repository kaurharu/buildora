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

  it('adds an emergency contact; TFN workers have no Business tab', async () => {
    const user = userEvent.setup();
    signInAs(employee);
    const fetchMock = mockApi([
      { status: 200, body: { profile } },
      { status: 200, body: { items: [] } },
      { status: 201, body: { items: [{ id: 'c1', name: 'Priya Singh', relationship: 'Partner', phone: '0400 111 222' }] } },
    ]);
    renderApp('/profile');
    expect(screen.queryByRole('tab', { name: 'Business' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Emergency' }));
    await user.click(await screen.findByRole('button', { name: 'Add an emergency contact' }));
    await user.type(screen.getByLabelText('Name'), 'Priya Singh');
    await user.type(screen.getByLabelText('Relationship'), 'Partner');
    await user.type(screen.getByLabelText('Phone'), '0400 111 222');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Priya Singh')).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ name: 'Priya Singh', relationship: 'Partner', phone: '0400 111 222' });
  });

  it('shows licence expiry and attaches a file', async () => {
    const user = userEvent.setup();
    signInAs(employee);
    const licence = { id: 'l1', type: 'White Card', number: 'WC1', expiresOn: '2027-01-05', status: 'expiring', daysLeft: 12, forBusiness: false, file: null };
    const fetchMock = mockApi([
      { status: 200, body: { profile } },
      { status: 200, body: { items: [licence] } },
      { status: 201, body: { fileId: 'f1', upload: { url: 'https://storage.test/up', token: 't' } } },
      { status: 200, body: {} },
      { status: 200, body: { licence: { ...licence, file: { id: 'f1', name: 'card.pdf', url: 'https://storage.test/card.pdf' } } } },
    ]);
    renderApp('/profile');
    await user.click(screen.getByRole('tab', { name: 'Licences' }));
    expect(await screen.findByText('Expires in 12 days')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Attach photo or PDF' }));
    await user.upload(screen.getByTestId('licence-file'), new File(['%PDF'], 'card.pdf', { type: 'application/pdf' }));
    expect(await screen.findByRole('link', { name: 'card.pdf' })).toBeInTheDocument();
    expect(fetchMock.mock.calls[4][0]).toContain('/api/v1/me/licences/l1/file/f1/confirm');
  });

  it('checks the ABN on the owner Business tab', async () => {
    const user = userEvent.setup();
    signInAs({ ...employee, role: 'owner', employeeType: null });
    mockApi([
      { status: 200, body: { profile } },
      { status: 200, body: { appliesTo: 'business', business: { businessName: 'Harbour Build Co', abn: null, acn: null, businessAddress: null, gstRegistered: false } } },
      { status: 400, body: { error: { code: 'VALIDATION_ERROR', message: 'Please check the highlighted fields.', fields: { abn: 'This ABN is not valid. Check the digits.' } } } },
    ]);
    renderApp('/profile');
    await user.click(screen.getByRole('tab', { name: 'Business' }));
    await user.type(await screen.findByLabelText(/^ABN/), '12345678901');
    await user.click(screen.getByRole('button', { name: 'Save business details' }));
    expect(await screen.findByText('This ABN is not valid. Check the digits.')).toBeInTheDocument();
  });
});
