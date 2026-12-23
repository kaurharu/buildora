import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockRoutes, renderApp, sentBody, signInAs } from '../../test-utils.jsx';

const owner = { id: 'o1', email: 'pat@example.com', fullName: 'Pat Bright', role: 'owner', tenant: { id: 't2', businessName: 'Bright Painting' }, mustChangePassword: false };
const expense = {
  id: 'x1', jobId: 'w1', spentOn: '2027-05-11', description: 'White paint', amount: '110.00', gstAmount: '10.00', payWith: 'claim', paymentDetails: null, status: 'ready', overdue: false,
  claimId: null, claimNumber: null, subName: 'Bright Painting', mainName: 'Harbour Build Co', trade: 'Painter', projectName: '12 Wattle St', mine: true, receipts: [], events: [],
};

describe('Expenses of a subcontractor', () => {
  it('saves an expense with its receipt for the next claim', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const routes = mockRoutes({
      'GET /job-expenses/defaults': { paymentDetails: '' }, 'POST /job-expenses/job/w1': { status: 201, expense: { ...expense, status: 'draft' } },
      'POST /job-expenses/x1/receipts': { status: 201, fileId: 'f1', upload: { url: 'https://storage.test/put' } }, 'POST /job-expenses/x1/receipts/f1/confirm': { expense },
      'POST /job-expenses/x1/send': { expense }, 'GET /job-expenses/x1': { expense },
    });
    // The file itself goes to storage, not to our API
    const fetchMock = vi.fn((url, options) => (url === 'https://storage.test/put' ? Promise.resolve({ ok: true }) : routes(url, options)));
    vi.stubGlobal('fetch', fetchMock);
    renderApp('/jobs-for-others/w1/expenses/new');
    await user.type(await screen.findByLabelText('What did you buy?'), 'White paint');
    await user.type(screen.getByLabelText('Total you paid'), '110');
    expect(screen.getByLabelText('GST in it')).toHaveValue('10.00');
    await user.click(screen.getByRole('button', { name: 'Save for my next claim' }));
    expect(screen.getByText('Add a photo or PDF of the receipt')).toBeInTheDocument();
    await user.upload(screen.getByTestId('receipt-input'), new File(['x'], 'r.pdf', { type: 'application/pdf' }));
    await user.click(screen.getByRole('button', { name: 'Save for my next claim' }));
    expect(await screen.findByText(/goes on your next progress claim/)).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST', '/job/w1')).toMatchObject({ payWith: 'claim', gstAmount: '10.00', paymentDetails: null });
  });

  it('is paid through its claim, never on its own too', async () => {
    signInAs(owner);
    mockRoutes({ 'GET /job-expenses/x1': { expense: { ...expense, mine: false, status: 'included', claimId: 'pc1', claimNumber: 'PC-1' } } });
    renderApp('/job-expenses/x1');
    expect(await screen.findByRole('link', { name: 'claim PC-1' })).toHaveAttribute('href', '/progress-claims/pc1');
    expect(screen.queryByRole('button', { name: /Approve/ })).not.toBeInTheDocument();
  });

  it('can be approved by the main contractor when it was sent on its own', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const alone = { ...expense, mine: false, payWith: 'separate', paymentDetails: 'BSB 000-000', status: 'submitted', submittedOn: '2027-05-12' };
    mockRoutes({ 'GET /job-expenses/x1': { expense: alone }, 'POST /job-expenses/x1/approve': { expense: { ...alone, status: 'approved' } } });
    renderApp('/job-expenses/x1');
    await user.click(await screen.findByRole('button', { name: 'Approve $110.00' }));
    expect(await screen.findByRole('button', { name: 'Mark as paid' })).toBeInTheDocument();
  });
});
