import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs } from '../../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const worker = { id: 'u1', email: 'jordan@example.com', fullName: 'Jordan Mills', role: 'employee', employeeType: 'tfn', tenant, mustChangePassword: false };
const slip = {
  id: 's1', payRunId: 'p1', userId: 'u1', number: 'PAY-0001', firstDay: '2026-12-14', lastDay: '2026-12-20', payOn: '2026-12-23', workerName: 'Jordan Mills', employerName: 'Harbour Build Co', employerAbn: null,
  gross: '1120.00', tax: '177.00', reimbursed: '55.00', net: '998.00', superRate: 12, superAmount: '134.40', superFund: 'Cbus',
  lines: [{ kind: 'hours', label: 'Hours', minutes: 1680, rate: '40.00', amount: '1120.00' }, { kind: 'claim', label: 'Paid back: Screws', minutes: null, rate: null, amount: '55.00' }],
  year: { from: '2026-07-01', gross: '2240.00', tax: '354.00', superAmount: '268.80' },
};

describe('Payslips', () => {
  it('lists payslips for the worker and opens one', async () => {
    const user = userEvent.setup();
    signInAs(worker);
    mockApi([{ status: 200, body: { items: [slip], hasMore: false } }, { status: 200, body: { payslip: slip } }]);
    renderApp('/payslips');
    await user.click(await screen.findByRole('link', { name: /\$998\.00/ }));
    expect(await screen.findByText('28 h at $40.00 an hour')).toBeInTheDocument();
    expect(screen.getByText('You get')).toBeInTheDocument();
    expect(screen.getByText(/paid on top to Cbus/)).toBeInTheDocument();
    expect(screen.getByText('Since 1 July 2026')).toBeInTheDocument();
  });

  it('takes the office back to the pay run', async () => {
    signInAs({ ...worker, role: 'owner' });
    mockApi([{ status: 200, body: { payslip: { ...slip, superFund: null } } }]);
    renderApp('/payslips/s1');
    expect(await screen.findByRole('link', { name: '‹ PAY-0001' })).toHaveAttribute('href', '/payroll/p1');
    expect(screen.getByText(/not filled in yet/)).toBeInTheDocument();
  });
});
