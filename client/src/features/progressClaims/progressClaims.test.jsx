import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockRoutes, renderApp, sentBody, signInAs } from '../../test-utils.jsx';
import { estimate } from './claimText.js';

const owner = { id: 'o1', email: 'pat@example.com', fullName: 'Pat Bright', role: 'owner', tenant: { id: 't2', businessName: 'Bright Painting' }, mustChangePassword: false };
const summary = { price: '16900.00', retentionPct: 5, claimed: '0.00', held: '0.00', approved: '0.00', paid: '0.00', left: '16900.00' };
const job = { id: 'w1', trade: 'Painter', projectName: '12 Wattle St' };
const claim = {
  id: 'pc1', jobId: 'w1', number: 'PC-1', mine: true, kind: 'progress', percentDone: 50, status: 'submitted', overdue: false, title: 'Tax invoice', workAmount: '8450.00',
  retentionAmount: '422.50', subtotal: '8027.50', gstRate: 10, gst: '802.75', total: '8830.25', submittedOn: '2027-05-15', dueOn: '2027-05-29', paymentDetails: 'BSB 000-000', note: null,
  sellerName: 'Bright Painting', sellerAbn: '51824753556', buyerName: 'Harbour Build Co', trade: 'Painter', projectName: '12 Wattle St',
  events: [{ id: 1, status: 'submitted', at: '2027-05-15T01:00:00Z', by: 'Pat Bright' }],
};
const defaults = { gstRate: 10, hasAbn: true, paymentDetails: 'BSB 000-000', dueOn: '2027-05-29' };

describe('Progress claims', () => {
  it('counts from the start of the job, and pays the retention out at the end', () => {
    expect(estimate({ kind: 'progress', summary, percent: '50', gstRate: 10 })).toMatchObject({ workAmount: '8450.00', retentionAmount: '422.50', total: '8830.25' });
    const later = { ...summary, claimed: '8450.00', held: '422.50' };
    expect(estimate({ kind: 'progress', summary: later, percent: '100', gstRate: 0 })).toMatchObject({ workAmount: '8450.00', retentionAmount: '422.50', total: '8027.50' });
    expect(estimate({ kind: 'retention', summary: { ...summary, held: '845.00' }, gstRate: 10 })).toMatchObject({ subtotal: '845.00', total: '929.50' });
  });

  it('sends a claim with the total that was on the screen', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({
      'GET /progress-claims/job/w1': { job, summary, next: { kind: 'progress', why: null }, items: [] }, 'GET /progress-claims/defaults': defaults,
      'POST /progress-claims': { status: 201, claim }, 'GET /progress-claims/pc1': { claim },
    });
    renderApp('/jobs-for-others/w1/claim');
    await user.click(await screen.findByRole('button', { name: 'Send claim' }));
    expect(screen.getByText('Enter a percentage from 1 to 100')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/How much of the whole job/), '50');
    expect(screen.getByText('-$422.50')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send claim of $8,830.25' }));
    expect(await screen.findByRole('heading', { name: 'Claim PC-1' })).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST')).toMatchObject({ jobId: 'w1', kind: 'progress', percentDone: '50', total: '8830.25' });
  });

  it('withdraws a claim after asking', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    mockRoutes({ 'GET /progress-claims/pc1': { claim }, 'POST /progress-claims/pc1/withdraw': { claim: { ...claim, status: 'withdrawn', withdrawnOn: '2027-05-16' } } });
    renderApp('/progress-claims/pc1');
    await user.click(await screen.findByRole('button', { name: 'Withdraw this claim' }));
    await user.click(screen.getByRole('button', { name: 'Yes, withdraw' }));
    expect(await screen.findByText(/Nothing has to be paid/)).toBeInTheDocument();
  });

  it('lets the main contractor approve and pay', async () => {
    const user = userEvent.setup();
    signInAs({ ...owner, tenant: { id: 't1', businessName: 'Harbour Build Co' } });
    const theirs = { ...claim, mine: false };
    const paid = { ...theirs, status: 'paid', paidOn: '2027-05-20', reference: 'R-77' };
    const fetchMock = mockRoutes({
      'GET /progress-claims/pc1': { claim: theirs }, 'POST /progress-claims/pc1/approve': { claim: { ...theirs, status: 'approved' } }, 'POST /progress-claims/pc1/pay': { claim: paid },
    });
    renderApp('/progress-claims/pc1');
    expect(await screen.findByRole('button', { name: 'Approve $8,830.25' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Withdraw this claim' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reject' }));
    expect(screen.getByText('Bright Painting can read this')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Go back' }));
    await user.click(screen.getByRole('button', { name: 'Approve $8,830.25' }));
    await user.click(await screen.findByRole('button', { name: 'Mark as paid' }));
    await user.type(screen.getByLabelText('Bank reference'), 'R-77');
    await user.click(screen.getByRole('button', { name: 'Save as paid' }));
    expect(await screen.findByText(/Reference: R-77/)).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST', '/pay')).toMatchObject({ reference: 'R-77' });
  });

  it('asks for the ABN first', async () => {
    signInAs(owner);
    mockRoutes({ 'GET /progress-claims/job/w1': { job, summary, next: { kind: 'progress', why: null }, items: [] }, 'GET /progress-claims/defaults': { ...defaults, hasAbn: false } });
    renderApp('/jobs-for-others/w1/claim');
    expect(await screen.findByRole('link', { name: 'My profile, Business' })).toHaveAttribute('href', '/profile?tab=business');
    expect(screen.queryByRole('button', { name: /Send claim/ })).not.toBeInTheDocument();
  });
});
