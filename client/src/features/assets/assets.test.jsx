import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockRoutes, sentBody, signInAs } from '../../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const digger = {
  id: 'a1', number: 'A-001', name: 'Mini excavator', category: 'machine', makeModel: 'Kubota U17', serialNumber: 'KB1234',
  purchasedOn: '2025-03-01', purchasePrice: '32000.00', keptAt: 'Yard', notes: null, status: 'active',
};

const free = { today: '2027-02-01', bookings: [], projects: [{ id: 'p1', name: '12 Wattle St' }] };

describe('Assets (G1)', () => {
  it('lists the assets with their number and filters by type', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({ 'GET /assets': { items: [digger], hasMore: false } });
    renderApp('/assets');
    expect(await screen.findByRole('link', { name: /A-001 · Mini excavator/ })).toHaveAttribute('href', '/assets/a1');
    await user.selectOptions(screen.getByLabelText('Type'), 'Vehicle');
    expect(fetchMock.mock.calls.at(-1)[0]).toContain('category=vehicle');
  });

  it('shows the API message next to the wrong field, then saves and opens the asset', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    let tries = 0;
    const fetchMock = mockRoutes({
      'POST /assets': () => {
        tries += 1;
        return tries === 1
          ? { status: 400, error: { code: 'VALIDATION_ERROR', message: 'Please check the highlighted fields.', fields: { category: 'Choose a type' } } }
          : { status: 201, asset: digger };
      },
      'GET /assets/a1': { asset: digger },
      'GET /assets/a1/bookings': free,
    });
    renderApp('/assets/new');
    await user.type(await screen.findByLabelText('Name'), 'Mini excavator');
    await user.click(screen.getByRole('button', { name: 'Add asset' }));
    expect(await screen.findByText('Choose a type')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Type'), 'Machine');
    await user.click(screen.getByRole('button', { name: 'Add asset' }));
    expect(await screen.findByText('A-001 · Machine')).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST', '/assets')).toMatchObject({ name: 'Mini excavator', category: 'machine' });
  });

  it('archives and restores an asset', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    mockRoutes({
      'GET /assets/a1': { asset: digger },
      'GET /assets/a1/bookings': free,
      'POST /assets/a1/archive': { asset: { ...digger, status: 'archived' } },
      'POST /assets/a1/restore': { asset: digger },
    });
    renderApp('/assets/a1');
    await user.click(await screen.findByRole('button', { name: 'Archive asset' }));
    await user.click(await screen.findByRole('button', { name: 'Restore asset' }));
    expect(await screen.findByRole('button', { name: 'Archive asset' })).toBeInTheDocument();
  });

  it('books a machine, and shows who has it when the days are taken', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const booking = { id: 'b1', assetId: 'a1', projectId: 'p1', projectName: '12 Wattle St', firstDay: '2027-02-01', lastDay: '2027-02-03', note: null, bookedBy: 'Alex Tran' };
    let tries = 0;
    const fetchMock = mockRoutes({
      'GET /assets/a1': { asset: digger },
      'GET /assets/a1/bookings': free,
      'POST /assets/a1/bookings': () => {
        tries += 1;
        return tries === 1 ? { status: 409, error: { code: 'ALREADY_BOOKED', message: 'Already booked for Lot 9.' } } : { status: 201, ...free, bookings: [booking] };
      },
      'DELETE /assets/bookings/b1': free,
    });
    renderApp('/assets/a1');
    await user.click(await screen.findByRole('button', { name: '+ Book it' }));
    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    expect(await screen.findByText('Already booked for Lot 9.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    expect(await screen.findByText(/there now/)).toHaveTextContent('1 Feb 2027 to 3 Feb 2027');
    expect(sentBody(fetchMock, 'POST', '/bookings')).toMatchObject({ projectId: 'p1', firstDay: '2027-02-01' });
    await user.click(screen.getByRole('button', { name: /^Cancel: 12 Wattle St/ }));
    expect(await screen.findByText(/Nobody has booked it/)).toBeInTheDocument();
  });

  it('shows the week with each machine on its days, and the free ones', async () => {
    signInAs(owner);
    mockRoutes({ 'GET /assets/bookings': {
      weekStart: '2027-02-01', today: '2027-02-01',
      assets: [{ id: 'a1', number: 'A-001', name: 'Mini excavator' }, { id: 'a2', number: 'A-002', name: 'Work ute' }],
      bookings: [{ id: 'b1', assetId: 'a1', projectName: '12 Wattle St', firstDay: '2027-01-30', lastDay: '2027-02-02' }],
    } });
    renderApp('/assets/plan');
    expect(await screen.findAllByRole('link', { name: 'A-001 Mini excavator' })).toHaveLength(2);
    expect(screen.getByText(/Free all week/)).toHaveTextContent('A-002 Work ute');
  });
});
