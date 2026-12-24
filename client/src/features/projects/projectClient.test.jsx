// Adding a client to a project that exists already, from both sides
import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockRoutes, sentBody, signInAs } from '../../test-utils.jsx';

const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant: { id: 't1', businessName: 'Harbour Build Co' }, mustChangePassword: false };
const nina = { id: 'c1', fullName: 'Nina Kaur', email: 'nina@example.com', phone: '0400 000 111', status: 'active', portalAccess: 'not_linked', projects: [] };
const onTeam = { id: 'c1', fullName: 'Nina Kaur', email: 'nina@example.com', phone: '0400 000 111', roleOnProject: 'client', status: 'active' };
const detail = (team = [], perms = {}, extra = {}) => ({
  project: { id: 'p1', name: '12 Wattle St', status: 'in_progress', startDate: '2026-11-01', targetEndDate: '2027-06-30', jobsTotal: 0, jobsDone: 0, progressPct: 0,
    health: { color: 'green', label: 'On track', tooEarly: false, expectedPct: 0, gap: 0 }, ...extra },
  stages: [],
  team,
  permissions: { canEdit: true, canManage: true, canClose: true, canDelete: true, ...perms },
});

describe('Client of an existing project', () => {
  it('is added from the project, and can be removed again', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({
      'GET /projects/p1': detail(),
      'GET /clients': { items: [nina, { ...nina, id: 'c2', fullName: 'Old Client', status: 'deactivated' }] },
      'POST /projects/p1/assignments': detail([onTeam]),
      'DELETE /projects/p1/assignments/c1': detail(),
    });
    renderApp('/projects/p1');
    await user.click(await screen.findByRole('button', { name: 'Add a client' }));
    const list = await screen.findByLabelText('Client to add');
    expect(screen.queryByRole('option', { name: 'Old Client' })).not.toBeInTheDocument();
    await user.selectOptions(list, 'c1');
    await user.click(screen.getByRole('button', { name: 'Add client' }));

    const remove = await screen.findByRole('button', { name: 'Take client Nina Kaur off this project' });
    expect(sentBody(fetchMock, 'POST', '/assignments')).toEqual({ userId: 'c1', asClient: true });
    expect(screen.queryByRole('button', { name: 'Add a client' })).not.toBeInTheDocument();

    await user.click(remove);
    expect(await screen.findByRole('button', { name: 'Add a client' })).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url, o]) => o?.method === 'DELETE' && url.endsWith('/assignments/c1?asClient=true'))).toBe(true);
  });

  it('can be chosen while the details are edited, without losing the changes', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    mockRoutes({ 'GET /projects/p1': detail(), 'GET /clients': { items: [nina] }, 'POST /projects/p1/assignments': detail([onTeam]) });
    renderApp('/projects/p1?tab=details');
    await user.click(await screen.findByRole('button', { name: 'Edit details' }));
    await user.type(screen.getByLabelText('Project name'), ' North');
    await user.selectOptions(await screen.findByLabelText('Client to add'), 'c1');
    await user.click(screen.getByRole('button', { name: 'Add client' }));
    expect(await screen.findByRole('button', { name: 'Take client Nina Kaur off this project' })).toBeInTheDocument();
    expect(screen.getByLabelText('Project name')).toHaveValue('12 Wattle St North');
  });

  it('is only shown when the project is closed', async () => {
    signInAs(owner);
    mockRoutes({ 'GET /projects/p1': detail([{ ...onTeam, status: 'archived' }], { canEdit: false, canManage: false, canClose: false, canDelete: false }, { status: 'closed', clientNames: 'Nina Kaur' }) });
    renderApp('/projects/p1?tab=details');
    expect(await screen.findByText('Nina Kaur')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add client' })).not.toBeInTheDocument();
  });

  it('is linked from the page of the client, and the typed text stays', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    let linked = false;
    const fetchMock = mockRoutes({
      'GET /clients/c1': () => ({ client: linked ? { ...nina, portalAccess: 'active', projects: [{ id: 'p1', name: '12 Wattle St', status: 'planned', access: 'active' }] } : nina }),
      'GET /projects': { items: [{ id: 'p1', name: '12 Wattle St', status: 'planned' }, { id: 'p2', name: 'Finished house', status: 'closed' }] },
      'POST /projects/p1/assignments': () => { linked = true; return detail([onTeam]); },
    });
    renderApp('/clients/c1');
    const list = await screen.findByLabelText('Project to link');
    expect(screen.queryByRole('option', { name: 'Finished house' })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Notes/), 'Call after 5');
    await user.selectOptions(list, 'p1');
    await user.click(screen.getByRole('button', { name: 'Link project' }));
    expect(await screen.findByRole('link', { name: '12 Wattle St' })).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST')).toEqual({ userId: 'c1', asClient: true });
    expect(screen.getByLabelText(/^Notes/)).toHaveValue('Call after 5');
  });
});
