import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs } from '../../test-utils.jsx';

const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant: { id: 't1', businessName: 'Harbour Build Co' }, mustChangePassword: false };
const profile = { id: 'c1', businessName: 'Bright Painting', trades: ['Painter'], suburb: 'Nerang', state: 'QLD' };
const painter = { ...profile, status: 'active', accountStatus: 'active', expiredReason: null, notes: null };

describe('Subcontractors', () => {
  it('finds a contractor and adds it to my list', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockApi([
      { status: 200, body: { items: [] } },
      { status: 200, body: { items: [{ id: 'tr1', name: 'Painter', count: 1 }] } },
      { status: 200, body: { items: [{ ...profile, listStatus: null }] } },
      { status: 201, body: { subcontractor: painter } },
    ]);
    renderApp('/subcontractors');
    await user.click(await screen.findByRole('button', { name: 'Find contractors' }));
    expect(await screen.findByRole('option', { name: 'Painter (1)' })).toBeInTheDocument();
    expect(await screen.findByText('Painter · Nerang QLD')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add Bright Painting' }));
    expect(await screen.findByRole('link', { name: 'In my list' })).toHaveAttribute('href', '/subcontractors/c1');
    expect(JSON.parse(fetchMock.mock.calls[3][1].body)).toEqual({ contractorId: 'c1' });
  });

  it('expires a subcontractor after asking, then un-expires it', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockApi([
      { status: 200, body: { subcontractor: painter } },
      { status: 200, body: { subcontractor: { ...painter, status: 'expired', expiredReason: 'Late' } } },
      { status: 200, body: { subcontractor: painter } },
    ]);
    renderApp('/subcontractors/c1');
    await user.click(await screen.findByRole('button', { name: 'Expire' }));
    await user.type(screen.getByLabelText(/Reason/), 'Late');
    await user.click(screen.getByRole('button', { name: 'Yes, expire' }));
    expect(await screen.findByText(/Reason: Late/)).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ reason: 'Late' });
    await user.click(screen.getByRole('button', { name: 'Un-expire' }));
    expect(await screen.findByRole('button', { name: 'Expire' })).toBeInTheDocument();
  });

  it('invites a new business, and shows the message to share', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const invitation = { subject: 'Your Buildora login', message: 'Hi Sam, Starting password: Kq7mPz2xWr4N', email: 'sam@example.com', phone: null };
    const fetchMock = mockApi([
      { status: 200, body: { items: [], mayInvite: true } },
      { status: 200, body: { items: [{ id: 'tr1', name: 'Roofer' }] } },
      { status: 201, body: { subcontractor: { ...painter, businessName: 'Top Roofs', accountStatus: 'pending' }, alreadyOnBuildora: false, invitation } },
    ]);
    renderApp('/subcontractors');
    await user.click(await screen.findByRole('link', { name: '+ Invite a business' }));
    await user.type(await screen.findByLabelText('Business name'), 'Top Roofs');
    await user.click(await screen.findByRole('button', { name: 'Roofer' }));
    await user.type(screen.getByLabelText('Owner full name'), 'Sam Lee');
    await user.type(screen.getByLabelText('Owner email'), 'sam@example.com');
    expect(screen.queryByLabelText('Type the starting password myself')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Invite business' }));
    expect(await screen.findByText('Business invited')).toBeInTheDocument();
    expect(screen.getByTestId('invite-message')).toHaveTextContent('Kq7mPz2xWr4N');
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toMatchObject({ businessName: 'Top Roofs', tradeIds: ['tr1'], ownerEmail: 'sam@example.com' });
  });

  it('hides the invite button when Buildora has not allowed it', async () => {
    signInAs(owner);
    mockApi([{ status: 200, body: { items: [], mayInvite: false } }]);
    renderApp('/subcontractors');
    expect(await screen.findByText(/Ask Buildora to let you invite/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '+ Invite a business' })).not.toBeInTheDocument();
  });

  it('is not open to a site supervisor', async () => {
    signInAs({ ...owner, role: 'supervisor' });
    mockApi([]);
    renderApp('/subcontractors');
    expect(await screen.findByRole('heading', { name: 'Not available for your role' })).toBeInTheDocument();
  });
});
