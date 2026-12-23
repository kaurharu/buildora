import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs } from '../../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const worker = { ...owner, id: 'u1', fullName: 'Sam Lee', role: 'employee', employeeType: 'abn' };
const line = { day: '2026-12-21', projectName: '12 Wattle St', minutes: 480, rate: '60.00', amount: '480.00' };
const bill = { hours: [{ id: 'e1', ...line }], withoutRate: 0, gstRate: 10, subtotal: '480.00', gst: '48.00', total: '528.00', hasAbn: true, waitingMinutes: 90, paymentDetails: 'BSB 000-000', dueOn: '2027-01-06' };
const invoice = {
  id: 'w1', userId: 'u1', workerName: 'Sam Lee', number: 'INV-0001', title: 'Tax invoice', status: 'submitted', submittedOn: '2026-12-23', dueOn: '2027-01-06', withdrawnOn: null, overdue: false,
  paymentDetails: 'BSB 000-000', note: null, sellerName: 'Lee Carpentry', sellerAbn: '51824753556', sellerAddress: null, buyerName: 'Harbour Build Co', gstRate: 10, subtotal: '480.00', gst: '48.00', total: '528.00', lines: [line],
  reason: null, rejectedOn: null, expectedOn: null, paidOn: null, reference: null, events: [{ id: '1', status: 'submitted', onDate: null, reference: null, reason: null, at: '2026-12-23T01:00:00Z', by: 'Sam Lee' }],
};
const none = { status: 200, body: { items: [], hasMore: false } };

describe('Worker invoices', () => {
  it('sends the approved hours as an invoice, then withdraws it', async () => {
    const user = userEvent.setup();
    signInAs(worker);
    const fetchMock = mockApi([{ status: 200, body: bill }, none, { status: 201, body: { invoice } }, { status: 200, body: { invoice } }, { status: 200, body: { invoice: { ...invoice, status: 'withdrawn', withdrawnOn: '2026-12-23' } } }]);
    renderApp('/my-invoices');
    expect(await screen.findByText('1 h 30 min still waiting for approval.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send invoice for $528.00' }));
    expect(await screen.findByRole('heading', { name: 'INV-0001' })).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ dueOn: '2027-01-06', paymentDetails: 'BSB 000-000', note: '', total: '528.00' });
    await user.click(screen.getByRole('button', { name: 'Withdraw this invoice' }));
    await user.click(screen.getByRole('button', { name: 'Yes, withdraw' }));
    expect(await screen.findByText('Withdrawn')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Withdraw this invoice' })).not.toBeInTheDocument();
  });

  it('says what is missing before an invoice is possible', async () => {
    signInAs(worker);
    mockApi([{ status: 200, body: { ...bill, hours: [], hasAbn: false, withoutRate: 2, waitingMinutes: 0 } }, none]);
    renderApp('/my-invoices');
    expect(await screen.findByText(/An invoice needs your ABN/)).toBeInTheDocument();
    expect(screen.getByText(/have no pay rate yet/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Send invoice/ })).not.toBeInTheDocument();
  });

  it('shows the office who sent what', async () => {
    signInAs(owner);
    mockApi([{ status: 200, body: { items: [{ ...invoice, overdue: true }], hasMore: false } }, none]);
    renderApp('/payments');
    expect(await screen.findByText('Sam Lee · INV-0001')).toBeInTheDocument();
    expect(screen.getByText('Overdue')).toBeInTheDocument();
  });

  it('approves, then saves the payment with its reference', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const paid = { ...invoice, status: 'paid', paidOn: '2026-12-23', reference: 'NAB 4471' };
    const fetchMock = mockApi([{ status: 200, body: { invoice } }, { status: 200, body: { invoice: { ...invoice, status: 'approved' } } }, { status: 200, body: { invoice: paid } }]);
    renderApp('/worker-invoices/w1');
    await user.click(await screen.findByRole('button', { name: 'Approve $528.00' }));
    await user.click(await screen.findByRole('button', { name: 'Mark as paid' }));
    await user.type(screen.getByLabelText('Bank reference'), 'NAB 4471');
    await user.click(screen.getByRole('button', { name: 'Save as paid' }));
    expect(await screen.findByText('Paid on 23 Dec 2026')).toBeInTheDocument();
    expect(fetchMock.mock.calls[2][0]).toContain('/worker-invoices/w1/pay');
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toMatchObject({ reference: 'NAB 4471' });
    expect(screen.getByRole('button', { name: 'Not paid after all' })).toBeInTheDocument();
  });

  it('shows the worker why the payment is late, without the office buttons', async () => {
    signInAs(worker);
    mockApi([{ status: 200, body: { invoice: { ...invoice, status: 'delayed', expectedOn: '2027-01-20', reason: 'Our client pays us next week' } } }]);
    renderApp('/worker-invoices/w1');
    expect(await screen.findByText('Payment delayed. Now expected on 20 Jan 2027')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark as paid' })).not.toBeInTheDocument();
  });
});
