import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockRoutes, sentBody, signInAs } from '../../test-utils.jsx';

const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant: { id: 't1', businessName: 'Harbour Build Co' }, mustChangePassword: false };
const hire = {
  id: 'h1', machine: '5 tonne excavator', projectId: 'p1', projectName: 'Lot 12', supplierId: 's1', supplierName: 'City Hire', supplierPhone: null, costCodeId: null, costCode: null,
  firstDay: '2027-02-01', lastDay: '2027-02-03', days: 3, notes: null, status: 'draft', dayRate: null, deliveryFee: null, total: null, spent: '0.00', askedAt: null, returnedOn: null, rating: null, overdue: false,
};

describe('Hire (G4)', () => {
  it('plans a hire and shows how earlier hires from a company went', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({
      'GET /hires/choices': { companies: [{ id: 's1', name: 'City Hire', hires: 2, rating: 4.5 }], projects: [{ id: 'p1', name: 'Lot 12' }], costCodes: [] },
      'POST /hires': { status: 201, hire },
      'GET /hires/h1': { hire },
    });
    renderApp('/hires/new');
    await user.type(await screen.findByLabelText('What do you need?'), '5 tonne excavator');
    await user.selectOptions(screen.getByLabelText('Hire company'), 'City Hire (4.5 of 5 stars, 2 hires)');
    await user.selectOptions(screen.getByLabelText('Project'), 'Lot 12');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('link', { name: 'Ask for a price' })).toHaveAttribute('href', '/hires/h1/email');
    expect(sentBody(fetchMock, 'POST', '/hires')).toMatchObject({ supplierId: 's1', projectId: 'p1' });
  });

  it('enters the price, books it and returns it with a rating', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const quoted = { ...hire, status: 'quoted', dayRate: '200.00', deliveryFee: '150.00', total: '750.00' };
    const fetchMock = mockRoutes({
      'GET /hires/h1': { hire: { ...hire, status: 'requested' } },
      'PUT /hires/h1/quote': { hire: quoted },
      'POST /hires/h1/book': { hire: { ...quoted, status: 'booked' } },
      'POST /hires/h1/return': { hire: { ...quoted, status: 'returned', returnedOn: '2027-02-02', days: 2, total: '550.00', spent: '550.00', rating: 5, ratingNote: 'On time' } },
    });
    renderApp('/hires/h1');
    await user.type(await screen.findByLabelText('Price per day without GST (AUD)'), '200');
    await user.type(screen.getByLabelText('Delivery and pick-up without GST (AUD)'), '150');
    await user.click(screen.getByRole('button', { name: 'Save price' }));
    await user.click(await screen.findByRole('button', { name: 'Book it for $750.00' }));
    await user.click(await screen.findByRole('radio', { name: /5 stars/ }));
    await user.click(screen.getByRole('button', { name: 'It is returned' }));
    expect(await screen.findByRole('heading', { name: 'Your rating' })).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST', '/book')).toEqual({ dayRate: '200.00', deliveryFee: '150.00' });
    expect(sentBody(fetchMock, 'POST', '/return').rating).toBe(5);
  });

  it('can be marked as asked without a connected mailbox', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    mockRoutes({
      'GET /hires/h1/email': { hire: { machine: hire.machine, status: 'draft' }, connection: null, email: { to: 'desk@cityhire.example', subject: 'Hire request', body: 'Hi' } },
      'POST /hires/h1/asked': { hire: { ...hire, status: 'requested' } },
      'GET /hires/h1': { hire: { ...hire, status: 'requested' } },
    });
    renderApp('/hires/h1/email');
    expect(await screen.findByRole('button', { name: 'Send request' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'I asked them myself' }));
    expect(await screen.findByText('Waiting for a price')).toBeInTheDocument();
  });
});
