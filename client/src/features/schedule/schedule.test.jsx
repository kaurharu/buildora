import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockRoutes, sentBody, signInAs } from '../../test-utils.jsx';

const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant: { id: 't1', businessName: 'Harbour Build Co' }, mustChangePassword: false };
const project = { id: 'p1', name: 'Lot 12', startDate: '2027-02-01', targetEndDate: '2027-02-14' };
const stage = (id, name, startsOn, endsOn, afterIds = [], spareDays = null) => ({ id, name, startsOn, endsOn, afterIds, spareDays, progressPct: 0 });
const empty = { today: '2027-02-03', project, canEdit: true, finish: null, stages: [stage('s1', 'Slab', null, null), stage('s2', 'Frame', null, null)] };
const plan = { ...empty, finish: '2027-02-14', stages: [stage('s1', 'Slab', '2027-02-01', '2027-02-05', [], 2), stage('s2', 'Frame', '2027-02-08', '2027-02-14', ['s1'], 0)] };

describe('Timeline (1.10)', () => {
  it('makes a first plan and shows which stage is critical', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    mockRoutes({ 'GET /schedule/projects/p1': empty, 'POST /schedule/projects/p1/first-plan': plan });
    renderApp('/projects/p1/timeline');
    await user.click(await screen.findByRole('button', { name: 'Make a first plan' }));
    expect(await screen.findByText(/exactly on the target/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Frame, 8 Feb to 14 Feb, critical' }));
    expect(screen.getByText(/one day later here makes the whole project one day later/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Slab, 1 Feb to 5 Feb' }));
    expect(screen.getByText(/It can end 2 days later/)).toBeInTheDocument();
  });

  it('changes a stage without dragging, and says when others moved', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const late = { ...plan, finish: '2027-02-16', movedOthers: 1, heldBack: false };
    const fetchMock = mockRoutes({ 'GET /schedule/projects/p1': plan, 'PUT /schedule/stages/s1': late });
    renderApp('/projects/p1/timeline');
    await user.click(await screen.findByRole('button', { name: /^Slab/ }));
    const last = screen.getByLabelText('Last day');
    await user.clear(last);
    await user.type(last, '2027-02-09');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved. 1 later stage moved too')).toBeInTheDocument();
    expect(screen.getByText(/2 days after the target/)).toBeInTheDocument();
    expect(sentBody(fetchMock, 'PUT', '/stages/s1')).toEqual({ startsOn: '2027-02-01', endsOn: '2027-02-09', afterIds: [] });
  });
});
