import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockRoutes, renderApp, sentBody, signInAs } from '../../test-utils.jsx';

const person = (role) => ({ id: 'u1', email: 'a@example.com', fullName: 'Alex Tran', role, tenant: { id: 't1', businessName: 'Harbour Build Co' }, mustChangePassword: false });
const incident = {
  id: 'i1', projectId: 'p1', projectName: '12 Wattle St', title: 'Fell from a ladder', severity: 'serious', happenedOn: '2027-05-11', happenedAt: '09:30', place: null, description: 'It slipped.',
  injured: null, firstResponse: null, regulatorToldOn: null, regulatorReference: null, status: 'open', reportedAt: '2027-05-11T01:00:00Z', reportedBy: 'Alex Tran', closedAt: null, closedBy: null,
  canChange: true, canClose: false, witnesses: [], actions: [], photos: [], people: [{ id: 'u1', name: 'Alex Tran' }],
};

describe('Incidents', () => {
  it('reports one, and explains the regulator only when it is serious', async () => {
    const user = userEvent.setup();
    signInAs(person('supervisor'));
    const fetchMock = mockRoutes({ 'GET /projects': { items: [{ id: 'p1', name: '12 Wattle St', status: 'in_progress' }] }, 'POST /incidents': { status: 201, incident }, 'GET /incidents/i1': { incident } });
    renderApp('/incidents/new');
    await user.type(await screen.findByLabelText('What happened?'), 'Fell from a ladder');
    await user.click(screen.getByRole('radio', { name: /Near miss/ }));
    expect(screen.queryByText(/Call 000/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /^Serious/ }));
    expect(screen.getByText(/Call 000/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Describe it step by step'), 'It slipped.');
    await user.click(screen.getByRole('button', { name: 'Report incident' }));
    expect(await screen.findByRole('heading', { name: 'Fell from a ladder' })).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST', '/incidents')).toMatchObject({ projectId: 'p1', severity: 'serious' });
    expect(screen.queryByRole('button', { name: 'Close this incident' })).not.toBeInTheDocument(); // only the office
  });

  it('adds an action, marks it as done and closes the incident', async () => {
    const user = userEvent.setup();
    signInAs(person('owner'));
    const mine = { ...incident, canClose: true };
    const action = { id: 'a1', task: 'Buy new ladders', dueOn: '2027-05-20', doneAt: null, assignedTo: 'Alex Tran', doneBy: null, overdue: false };
    mockRoutes({
      'GET /incidents/i1': { incident: mine }, 'POST /incidents/i1/actions': { incident: { ...mine, actions: [action] } },
      'PUT /incidents/i1/actions/a1': { incident: { ...mine, actions: [{ ...action, doneAt: '2027-05-12T01:00:00Z', doneBy: 'Alex Tran' }] } },
      'POST /incidents/i1/close': { incident: { ...mine, status: 'closed', canChange: false, closedAt: '2027-05-12T02:00:00Z', closedBy: 'Alex Tran' } },
    });
    renderApp('/incidents/i1');
    await user.click(await screen.findByRole('button', { name: '+ Add an action' }));
    await user.type(screen.getByLabelText('What has to be done?'), 'Buy new ladders');
    await user.selectOptions(screen.getByLabelText('Who does it?'), 'Alex Tran');
    await user.click(screen.getByRole('button', { name: 'Add action' }));
    await user.click(await screen.findByRole('button', { name: 'Mark as done: Buy new ladders' }));
    expect(await screen.findByText('Done', { selector: '.status-chip' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close this incident' }));
    expect(await screen.findByText(/Closed on/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '+ Add an action' })).not.toBeInTheDocument();
  });
});
