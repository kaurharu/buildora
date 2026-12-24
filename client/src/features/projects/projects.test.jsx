import { describe, it, expect } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, mockRoutes, sentBody, signInAs } from '../../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const supervisor = { ...owner, id: 's1', fullName: 'Sam Lee', role: 'supervisor' };
const client = { ...owner, id: 'c1', fullName: 'Nina Kaur', role: 'client' };

const health = (color, extra = {}) => ({ color, label: { green: 'On track', yellow: 'Watch', red: 'Late' }[color], tooEarly: false, expectedPct: 40, gap: 0, ...extra });
const project = (extra = {}) => ({
  id: 'p1', name: '12 Wattle St', suburb: 'Paddington', state: 'QLD', postcode: '4064', status: 'in_progress',
  startDate: '2026-11-01', targetEndDate: '2027-06-30', jobsTotal: 2, jobsDone: 0, progressPct: 0,
  health: health('yellow', { tooEarly: true }), supervisorNames: 'Sam Lee', ...extra,
});
const detail = (extra = {}, perms = {}) => ({
  project: project(extra),
  stages: [{ id: 's1', name: 'Slab', sortOrder: 1, jobsTotal: 2, jobsDone: 0, progressPct: 0, jobs: [
    { id: 'j1', title: 'Formwork', sortOrder: 1, isDone: false },
    { id: 'j2', title: 'Pour the slab', sortOrder: 2, isDone: false },
  ] }],
  team: [{ fullName: 'Sam Lee', roleOnProject: 'supervisor' }],
  permissions: { canEdit: true, canManage: true, canClose: true, canDelete: true, ...perms },
});

describe('Project screens', () => {
  it('lists projects with their health', async () => {
    signInAs(owner);
    mockApi([{ status: 200, body: { items: [project({ progressPct: 30, health: health('red') })] } }]);
    renderApp('/projects');
    expect(await screen.findByText('12 Wattle St')).toBeInTheDocument();
    expect(screen.getByText('Late')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: '30% complete, Late' })).toBeInTheDocument();
  });

  it('creates a project and opens it', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({
      'GET /clients': { items: [{ id: 'c1', fullName: 'Nina Kaur', status: 'active', projects: [] }] },
      'GET /stage-templates': { items: [], builtIn: [] },
      'POST /projects': { ...detail({}, {}), status: 201 },
      'GET /projects/p1': { ...detail(), stages: [] },
    });
    renderApp('/projects/new');
    await user.type(await screen.findByLabelText('Project name'), '12 Wattle St');
    await user.type(screen.getByLabelText('Start date'), '2026-11-01');
    await user.type(screen.getByLabelText('Target end date'), '2027-06-30');
    await user.selectOptions(await screen.findByLabelText(/^Client/), 'c1');
    await user.click(screen.getByRole('button', { name: 'Create project' }));

    expect(await screen.findByRole('heading', { name: '12 Wattle St' })).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST')).toMatchObject({ name: '12 Wattle St', clientId: 'c1', startDate: '2026-11-01' });
  });

  it('ticks a job and shows the new % straight away', async () => {
    const user = userEvent.setup();
    signInAs(supervisor);
    const ticked = detail({ jobsDone: 1, progressPct: 50, health: health('green') });
    ticked.stages[0] = { ...ticked.stages[0], jobsDone: 1, progressPct: 50, jobs: [{ ...ticked.stages[0].jobs[0], isDone: true, doneBy: 'Sam Lee' }, ticked.stages[0].jobs[1]] };
    const fetchMock = mockApi([{ status: 200, body: detail({}, { canManage: false, canClose: false, canDelete: false }) }, { status: 200, body: ticked }]);
    renderApp('/projects/p1');

    await user.click(await screen.findByRole('checkbox', { name: 'Formwork' }));
    expect(await screen.findByText('50% complete')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Formwork' })).toBeChecked();
    expect(screen.getByText('On track')).toBeInTheDocument();
    expect(fetchMock.mock.calls[1][0]).toContain('/api/v1/jobs/j1/done');
    expect(fetchMock.mock.calls[1][1].method).toBe('PUT');
  });

  it('gives the client a read-only view without the Details tab', async () => {
    signInAs(client);
    mockApi([{ status: 200, body: detail({}, { canEdit: false, canManage: false, canClose: false, canDelete: false }) }]);
    renderApp('/projects/p1');
    const box = await screen.findByRole('checkbox', { name: 'Formwork' });
    expect(box).toBeDisabled();
    expect(screen.queryByRole('tab', { name: 'Details' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add' })).not.toBeInTheDocument();
  });

  it('asks before closing a project', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({
      'GET /projects/p1': detail(), 'GET /clients': { items: [] },
      'POST /projects/p1/close': detail({ status: 'closed' }, { canEdit: false, canManage: false, canClose: false, canDelete: false }),
    });
    renderApp('/projects/p1');
    await user.click(await screen.findByRole('tab', { name: 'Details' }));
    await user.click(screen.getByRole('button', { name: 'Close project' }));
    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByText(/cannot be undone/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Close project' }));
    expect(await screen.findByText('This project is closed and read-only.')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url, o]) => o?.method === 'POST' && url.endsWith('/projects/p1/close'))).toBe(true);
  });
});
