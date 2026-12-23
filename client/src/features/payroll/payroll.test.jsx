import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs } from '../../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const amounts = { gross: '1120.00', tax: '177.00', reimbursed: '0.00', net: '943.00', superAmount: '134.40' };
const slip = { userId: 'u1', fullName: 'Jordan Mills', ...amounts, lines: [{ kind: 'hours', label: 'Hours', minutes: 1680, rate: '40.00', amount: '1120.00' }] };
const run = {
  id: 'p1', number: 'PAY-0001', status: 'draft', firstDay: '2026-12-14', lastDay: '2026-12-20', weeks: 1, payOn: '2026-12-23', includeClaims: false, claimCount: 0, superRate: 12,
  taxTableFrom: '2026-07-01', oldTable: false, notReady: [], unapprovedPeople: 0, olderPeople: 0, people: [{ id: 'u1', fullName: 'Jordan Mills' }], payslips: [slip], totals: amounts,
};
const ok = (payRun) => ({ status: 200, body: { payRun } });

describe('Payroll', () => {
  it('starts a pay run and opens it', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockApi([{ status: 200, body: { items: [], hasMore: false } }, { status: 201, body: { payRun: run } }, ok(run)]);
    renderApp('/payroll');
    await user.click(await screen.findByRole('button', { name: '+ New pay run' }));
    await user.selectOptions(screen.getByLabelText('Pay for'), 'Two weeks');
    await user.click(screen.getByRole('button', { name: 'Start' }));
    expect(await screen.findByRole('heading', { name: 'PAY-0001' })).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ weeks: 2 });
    expect(screen.getByText('28 h at $40.00 an hour')).toBeInTheDocument();
  });

  it('says who is left out and when the tax table is old', async () => {
    signInAs(owner);
    mockApi([ok({ ...run, oldTable: true, unapprovedPeople: 2, notReady: [{ id: 'u2', fullName: 'Priya Shah', missing: ['pay rate', 'tax setting'] }] })]);
    renderApp('/payroll/p1');
    expect(await screen.findByText('The tax table is from an earlier year')).toBeInTheDocument();
    expect(screen.getByText(/is left out: no pay rate and no tax setting/)).toBeInTheDocument();
    expect(screen.getByText(/2 people still have hours/)).toBeInTheDocument();
  });

  it('finalises exactly the totals on screen, and shows new ones when they changed', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const changed = { ...run, totals: { ...amounts, gross: '1160.00', net: '970.00' } };
    const fetchMock = mockApi([ok(run), { status: 409, body: { error: { code: 'PAY_CHANGED', message: 'Something changed while you were looking.' } } }, ok(changed), ok({ ...changed, status: 'finalised', finalisedBy: 'Alex Tran', superPaidOn: null, superDueOn: '2027-01-01' })]);
    renderApp('/payroll/p1');
    await user.click(await screen.findByRole('button', { name: 'Finalise $943.00' }));
    await user.click(screen.getByRole('button', { name: 'Yes, finalise' }));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ gross: '1120.00', net: '943.00' });
    expect(await screen.findByText('Something changed while you were looking.')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Finalise $970.00' }));
    await user.click(screen.getByRole('button', { name: 'Yes, finalise' }));
    expect(await screen.findByText('Finalised')).toBeInTheDocument();
    expect(screen.getByText(/has to reach the funds by/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '+ Add an extra' })).not.toBeInTheDocument();
  });

  it('adds an extra, showing a wrong amount on its field', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const withBonus = { ...run, payslips: [{ ...slip, lines: [...slip.lines, { id: 'x1', kind: 'extra', label: 'Bonus', minutes: null, rate: null, amount: '50.00' }] }] };
    const fetchMock = mockApi([ok(run), { status: 400, body: { error: { code: 'VALIDATION_ERROR', message: 'Check', fields: { amount: 'Enter an amount above zero' } } } }, ok(withBonus)]);
    renderApp('/payroll/p1');
    await user.click(await screen.findByRole('button', { name: '+ Add an extra' }));
    await user.selectOptions(screen.getByLabelText('Person'), 'Jordan Mills');
    await user.type(screen.getByLabelText('What for'), 'Bonus');
    await user.click(screen.getByRole('button', { name: 'Save extra' }));
    expect(await screen.findByText('Enter an amount above zero')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Amount before tax'), '50');
    await user.click(screen.getByRole('button', { name: 'Save extra' }));
    expect(await screen.findByRole('button', { name: 'Remove Bonus of Jordan Mills' })).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ userId: 'u1', label: 'Bonus', amount: '50', withSuper: true });
  });

  it('remembers that the super is paid', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const done = { ...run, status: 'finalised', finalisedBy: 'Alex Tran', superPaidOn: null, superDueOn: '2027-01-01' };
    const fetchMock = mockApi([ok(done), ok({ ...done, superPaidOn: '2026-12-23' })]);
    renderApp('/payroll/p1');
    await user.click(await screen.findByRole('button', { name: 'The super is paid' }));
    expect(await screen.findByText('Paid on 23 Dec 2026.')).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).paidOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(screen.getByRole('button', { name: 'Not paid after all' })).toBeInTheDocument();
  });
});
