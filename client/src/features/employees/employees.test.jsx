import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs } from '../../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const jordan = { id: 'u1', fullName: 'Jordan Mills', email: 'jordan@example.com', role: 'employee', status: 'active', employeeType: 'tfn', jobTitle: 'Carpenter', jobRoles: ['Carpenter'], startedOn: '2025-03-10', employmentBasis: 'casual', jobReady: true };
const sam = { ...jordan, id: 'u2', fullName: 'Sam Lee', employeeType: 'abn', jobTitle: null, jobRoles: [], jobReady: false };
const current = { id: 'r1', hourlyRate: '42.50', effectiveFrom: '2026-07-01' };
const planned = { id: 'r2', hourlyRate: '45.00', effectiveFrom: '2027-07-01' };
const page = (rates) => ({ employee: jordan, rates: { current: null, earlier: [], upcoming: [], ...rates } });

// The leave card on the page asks for its own data
const noDocs = { status: 200, body: { items: [] } };
const noLeave = { status: 200, body: { earnsLeave: false, balance: null } };

describe('Employees', () => {
  it('lists each person with today’s rate, and searches by job title', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    mockApi([{ status: 200, body: { items: [{ ...jordan, hourlyRate: '42.50' }, { ...sam, hourlyRate: null }] } }]);
    renderApp('/employees');
    expect(await screen.findByText('$42.50 an hour')).toBeInTheDocument();
    expect(screen.getByText('No pay rate yet')).toBeInTheDocument();
    expect(screen.getByText('Job Ready')).toBeInTheDocument();
    await user.type(screen.getByRole('searchbox', { name: 'Search name, job title or role' }), 'carp');
    expect(screen.queryByText('Sam Lee')).not.toBeInTheDocument();
  });

  it('saves a new rate without losing job details still being typed', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockApi([{ status: 200, body: page({ current }) }, noLeave, noDocs, { status: 201, body: page({ current, upcoming: [planned] }) }]);
    renderApp('/employees/u1');
    const title = await screen.findByLabelText(/Job title/);
    await user.clear(title);
    await user.type(title, 'Leading hand');
    await user.type(screen.getByLabelText('New hourly rate'), '45');
    await user.type(screen.getByLabelText('First day'), '2027-07-01');
    await user.click(screen.getByRole('button', { name: 'Save pay rate' }));
    expect(await screen.findByRole('button', { name: 'Remove $45.00 from 1 July 2027' })).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[3][1].body)).toEqual({ hourlyRate: '45', effectiveFrom: '2027-07-01' });
    expect(title).toHaveValue('Leading hand');
  });

  it('saves the ticked job roles next to the job title', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const saved = { ...page({ current }), employee: { ...jordan, jobRoles: ['Forklift Operator'] } };
    const fetchMock = mockApi([{ status: 200, body: page({ current }) }, noLeave, noDocs, { status: 200, body: saved }]);
    renderApp('/employees/u1');
    await user.click(await screen.findByRole('checkbox', { name: 'Forklift Operator' }));
    await user.click(screen.getByRole('button', { name: 'Remove Carpenter' }));
    await user.click(screen.getByRole('button', { name: 'Save job details' }));
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[3][1].body)).toMatchObject({ jobTitle: 'Carpenter', jobRoles: ['Forklift Operator'] });
  });

  it('lets the Office Admin read but not change', async () => {
    signInAs({ ...owner, role: 'office_admin' });
    mockApi([{ status: 200, body: page({ current }) }, noLeave, noDocs]);
    renderApp('/employees/u1');
    expect(await screen.findByText('$42.50 an hour')).toBeInTheDocument();
    expect(screen.getByText('Works: Casual')).toBeInTheDocument();
    expect(screen.getByText('Job roles: Carpenter')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save/ })).not.toBeInTheDocument();
  });

  it('shows an error that belongs to no field', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    mockApi([{ status: 200, body: page({ upcoming: [planned] }) }, noLeave, noDocs, { status: 422, body: { error: { code: 'ALREADY_IN_USE', message: 'This rate has already started.' } } }]);
    renderApp('/employees/u1');
    await user.click(await screen.findByRole('button', { name: /^Remove \$/ }));
    expect(await screen.findByText('This rate has already started.')).toBeInTheDocument();
  });
});
