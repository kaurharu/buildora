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
      'GET /assets/a1/checkouts': { items: [] },
      'GET /assets/a1/checks': { items: [] },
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
      'GET /assets/a1/checkouts': { items: [] },
      'GET /assets/a1/checks': { items: [] },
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
      'GET /assets/a1/checkouts': { items: [] },
      'GET /assets/a1/checks': { items: [] },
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

  it('lets a supervisor start a check-out, asks for a photo, and then checks it in', async () => {
    const user = userEvent.setup();
    signInAs({ ...owner, role: 'supervisor' });
    const photo = { id: 'f1', name: 'a.jpg', isPdf: false, url: 'https://files.example/a.jpg' };
    const checkout = { id: 'c1', assetId: 'a1', assetNumber: 'A-001', assetName: 'Mini excavator', projectName: '12 Wattle St', dueBack: '2027-02-03', status: 'preparing', overdue: false, outPhotos: [], inPhotos: [] };
    const out = { ...checkout, status: 'out', outAt: '2027-02-01T00:00:00Z', outBy: 'Sam Lee', outCondition: 'good', outPhotos: [photo] };
    let tries = 0;
    const fetchMock = mockRoutes({
      'GET /equipment': { ready: [{ assetId: 'a1', assetNumber: 'A-001', assetName: 'Mini excavator', projectId: 'p1', projectName: '12 Wattle St', lastDay: '2027-02-03' }], out: [], back: [] },
      'POST /equipment': { status: 201, checkout },
      'GET /equipment/c1': { checkout },
      'POST /equipment/c1/out': () => {
        tries += 1;
        return tries === 1 ? { status: 422, error: { code: 'PHOTO_MISSING', message: 'Add at least one photo of its condition first.' } } : { checkout: out };
      },
      'POST /equipment/c1/in': { checkout: { ...out, status: 'back', inAt: '2027-02-02T00:00:00Z', inBy: 'Sam Lee', inCondition: 'damaged', inNote: 'Broken light', inPhotos: [photo] } },
    });
    renderApp('/equipment');
    await user.click(await screen.findByRole('button', { name: 'Check out Mini excavator' }));
    await user.selectOptions(await screen.findByLabelText('Condition'), 'Good');
    await user.click(screen.getByRole('button', { name: 'Check out' }));
    expect(await screen.findByText('Add at least one photo of its condition first.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Check out' }));
    await screen.findByRole('button', { name: 'Check in' });
    await user.selectOptions(screen.getByLabelText('Condition'), 'Damaged');
    await user.type(screen.getByLabelText('Note'), 'Broken light');
    await user.click(screen.getByRole('button', { name: 'Check in' }));
    expect(await screen.findByText('Damaged')).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST', '/in')).toEqual({ condition: 'damaged', note: 'Broken light' });
  });

  it('adds a paper, and renews it with the suggested day', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const rego = { id: 'k1', assetId: 'a1', assetNumber: 'A-001', assetName: 'Mini excavator', kind: 'paper', title: 'Rego', dueOn: '2027-01-31', repeatMonths: 12, suggestedNext: '2028-01-31', state: 'late', log: [], files: [] };
    let added = false;
    const fetchMock = mockRoutes({
      'GET /assets/a1': { asset: digger },
      'GET /assets/a1/bookings': free,
      'GET /assets/a1/checkouts': { items: [] },
      'GET /assets/a1/checks': () => ({ items: added ? [rego] : [] }),
      'POST /assets/a1/checks': () => { added = true; return { status: 201, check: rego }; },
      'GET /asset-checks/k1': { check: rego },
      'POST /asset-checks/k1/done': { check: { ...rego, dueOn: '2028-01-31', state: 'ok', log: [{ id: 'l1', dueOn: '2027-01-31', doneOn: '2027-02-01', note: null, doneBy: 'Alex Tran' }] } },
    });
    renderApp('/assets/a1');
    await user.click(await screen.findByRole('button', { name: '+ Add a service or paper' }));
    await user.selectOptions(screen.getByLabelText('What is it?'), 'Paper');
    await user.type(screen.getByLabelText('What'), 'Rego');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await user.click(await screen.findByRole('link', { name: 'Rego' }));
    expect(sentBody(fetchMock, 'POST', '/checks')).toMatchObject({ kind: 'paper', title: 'Rego' });
    expect(await screen.findByText(/be checked out until you renew it/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'It is renewed' }));
    expect(screen.getByLabelText('New last valid day')).toHaveValue('2028-01-31');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('heading', { name: 'History' })).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST', '/done').nextDue).toBe('2028-01-31');
  });
});
