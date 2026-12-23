import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, mockRoutes, sentBody, signInAs } from '../../test-utils.jsx';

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
    const fetchMock = mockRoutes({
      'GET /subcontractors/c1': { subcontractor: painter }, 'GET /subcontractors/c1/documents': { documents: { items: [], shared: false, askedAt: null, ok: true } },
      'POST /subcontractors/c1/expire': { subcontractor: { ...painter, status: 'expired', expiredReason: 'Late' } },
      'POST /subcontractors/c1/unexpire': { subcontractor: painter },
    });
    renderApp('/subcontractors/c1');
    await user.click(await screen.findByRole('button', { name: 'Expire' }));
    await user.type(screen.getByLabelText(/Reason/), 'Late');
    await user.click(screen.getByRole('button', { name: 'Yes, expire' }));
    expect(await screen.findByText(/Reason: Late/)).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST', '/expire')).toEqual({ reason: 'Late' });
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

  const insurance = { key: 'public_liability', label: 'Public liability insurance' };

  it('asks for documents, and sees them once they are shared', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const expired = { ...insurance, state: 'expired', type: insurance.label, number: 'PL-1', expiresOn: '2026-11-30', daysLeft: -23, file: { name: 'cert.pdf', url: 'https://files.test/cert.pdf' } };
    mockRoutes({
      'GET /subcontractors/c1': { subcontractor: painter },
      'GET /subcontractors/c1/documents': { documents: { items: [{ ...insurance, state: null }], shared: false, askedAt: null, ok: false } },
      'POST /subcontractors/c1/documents/ask': { documents: { items: [expired], shared: true, askedAt: '2026-12-23T00:00:00Z', ok: false } },
    });
    renderApp('/subcontractors/c1');
    await user.click(await screen.findByRole('button', { name: 'Ask for documents' }));
    expect(await screen.findByText('Expired')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'cert.pdf' })).toHaveAttribute('href', 'https://files.test/cert.pdf');
    expect(screen.getByText(/can’t get a new job until this is fixed/)).toBeInTheDocument();
  });

  it('chooses which documents are required', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const items = [{ ...insurance, required: true }, { key: 'licence', label: 'Trade or builder licence', required: false }];
    const fetchMock = mockRoutes({ 'GET /subcontractors/requirements': { items }, 'PUT /subcontractors/requirements': { items } });
    renderApp('/subcontractors/requirements');
    await user.click(await screen.findByRole('checkbox', { name: 'Trade or builder licence' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(sentBody(fetchMock, 'PUT')).toEqual({ required: ['public_liability', 'licence'] });
  });

  it('shares our own documents with a contractor that asked', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const request = { id: 'm1', businessName: 'Harbour Build Co', shared: false, good: false, items: [{ ...insurance, state: 'missing' }] };
    mockRoutes({ 'GET /document-requests/m1': { request }, 'POST /document-requests/m1/share': { request: { ...request, shared: true } } });
    renderApp('/document-requests/m1');
    expect(await screen.findByText('Missing')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add it in My profile' })).toHaveAttribute('href', '/profile?tab=licences');
    await user.click(screen.getByRole('button', { name: 'Share with Harbour Build Co' }));
    expect(await screen.findByRole('button', { name: 'Stop sharing' })).toBeInTheDocument();
  });
});
