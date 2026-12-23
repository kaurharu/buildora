import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs } from '../../test-utils.jsx';
import { gstInside } from './expenseText.js';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const worker = { ...owner, id: 'u1', fullName: 'Jordan Mills', role: 'employee', employeeType: 'tfn' };
const options = { projects: [{ id: 'p1', name: '12 Wattle St' }], categories: [{ id: 'k1', name: 'Tools' }], paymentDetails: 'BSB 000-000' };
const claim = {
  id: 'c1', workerName: 'Jordan Mills', projectId: 'p1', projectName: '12 Wattle St', categoryId: 'k1', category: 'Tools', spentOn: '2026-12-22', description: 'Drill bits',
  amount: '55.00', gstAmount: '5.00', paymentDetails: 'BSB 000-000', status: 'draft', submittedOn: null, receipts: [], events: [],
  costCodeId: 'k3', reason: null, rejectedOn: null, expectedOn: null, paidOn: null, reference: null, overdue: false,
};
const sentClaim = { ...claim, status: 'submitted', submittedOn: '2026-12-23', receipts: [{ id: 'f1', name: 'r.pdf', isPdf: true, url: 'https://storage.test/r.pdf' }] };
const codes = { items: [{ id: 'k3', code: '03', name: 'Frame', status: 'active' }, { id: 'k4', code: '04', name: 'Roofing', status: 'active' }] };
const ok = (body, status = 200) => ({ status, body });

describe('Expenses', () => {
  it('finds the GST inside a price', () => {
    expect(gstInside('55')).toBe('5.00');
    expect(gstInside('$1,234.50')).toBe('112.23');
    expect(gstInside('')).toBe('');
  });

  it('saves the claim, uploads the receipt and sends it', async () => {
    const user = userEvent.setup();
    signInAs(worker);
    const fetchMock = mockApi([ok(options), ok({ claim }, 201), ok({ fileId: 'f1', upload: { url: 'https://storage.test/put' } }, 201), ok({}), ok({ claim }), ok({ claim: sentClaim }), ok({ claim: sentClaim })]);
    renderApp('/expense-claims/new');
    await user.selectOptions(await screen.findByLabelText('Category'), 'k1');
    await user.type(screen.getByLabelText('What did you buy?'), 'Drill bits');
    await user.type(screen.getByLabelText('Total you paid'), '55');
    expect(screen.getByLabelText('GST in it')).toHaveValue('5.00');
    await user.click(screen.getByRole('button', { name: 'Send claim' }));
    expect(screen.getByText('Add a photo or PDF of the receipt')).toBeInTheDocument();
    await user.upload(screen.getByTestId('receipt-input'), new File(['x'], 'r.pdf', { type: 'application/pdf' }));
    await user.click(screen.getByRole('button', { name: 'Send claim' }));
    expect(await screen.findByText('Submitted')).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ projectId: 'p1', categoryId: 'k1', amount: '55', gstAmount: '5.00' });
    expect(fetchMock.mock.calls[5][0]).toContain('/expense-claims/c1/submit');
  });

  it('shows the office the claim without the worker’s buttons', async () => {
    signInAs(owner);
    mockApi([ok({ claim: sentClaim }), ok(codes)]);
    renderApp('/expense-claims/c1');
    expect(await screen.findByText('Jordan Mills')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'PDF' })).toHaveAttribute('href', 'https://storage.test/r.pdf');
    expect(screen.queryByRole('button', { name: /Take back/ })).not.toBeInTheDocument();
  });

  it('changes the cost code, then approves', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockApi([ok({ claim: sentClaim }), ok(codes), ok({ claim: { ...sentClaim, costCodeId: 'k4' } }), ok({ claim: { ...sentClaim, costCodeId: 'k4', status: 'approved' } })]);
    renderApp('/expense-claims/c1');
    await user.selectOptions(await screen.findByLabelText('Cost code'), 'k4');
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ costCodeId: 'k4' });
    await user.click(screen.getByRole('button', { name: 'Approve $55.00' }));
    expect(await screen.findByRole('button', { name: 'Mark as paid' })).toBeInTheDocument();
  });

  it('lets the worker fix a rejected claim', async () => {
    signInAs(worker);
    mockApi([ok({ claim: { ...sentClaim, status: 'rejected', rejectedOn: '2026-12-23', reason: 'The photo is too dark' } })]);
    renderApp('/expense-claims/c1');
    expect(await screen.findByText(/The photo is too dark/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change it and send again' })).toBeInTheDocument();
  });

  it('adds the starter categories', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    mockApi([ok({ items: [], costCodes: [] }), ok({ items: [{ id: 'k1', name: 'Tools', status: 'active', costCodeId: null, costCode: null }], costCodes: [] }, 201)]);
    renderApp('/expense-categories');
    await user.click(await screen.findByRole('button', { name: 'Add the starter list' }));
    expect(await screen.findByRole('button', { name: 'Edit Tools' })).toBeInTheDocument();
  });
});
