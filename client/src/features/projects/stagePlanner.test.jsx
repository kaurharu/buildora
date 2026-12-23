// Starting a project with the stages of a trade, changed first
import { describe, it, expect } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockRoutes, renderApp, sentBody, signInAs } from '../../test-utils.jsx';

const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant: { id: 't1', businessName: 'Harbour Build Co' }, mustChangePassword: false };
const templates = {
  items: [{ id: 's1', name: 'My granny flat', stages: [{ name: 'Slab', jobs: ['Pour'] }] }],
  builtIn: [
    { key: 'builders', name: 'Builders', isMyTrade: false, stages: [{ name: 'Foundations', jobs: ['Dig', 'Pour'] }] },
    { key: 'tilers', name: 'Tilers', isMyTrade: true, stages: [{ name: 'Preparation', jobs: ['Clean', 'Level'] }, { name: 'Completion', jobs: ['Inspect'] }] },
    { key: 'glaziers', name: 'Glaziers', isMyTrade: false, stages: [{ name: 'Preparation', jobs: ['Measure'] }] },
  ],
};
const project = {
  project: { id: 'p1', name: 'Bathroom', status: 'planned', progressPct: 0, jobsTotal: 0, jobsDone: 0, startDate: '2027-01-11', targetEndDate: '2027-02-11', supervisorNames: [], clientNames: [], health: { color: 'green', label: 'On track', expectedPct: 0 } },
  stages: [], team: [], permissions: { canEdit: true, canAddPhotos: true, canManage: true, canClose: true, canDelete: true },
};

describe('Stages from a trade template', () => {
  it('can be changed before the project is created', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({ 'GET /clients': { items: [] }, 'GET /stage-templates': templates, 'POST /projects': { ...project, status: 201 }, 'GET /projects/p1': project });
    renderApp('/projects/new');
    const pick = await screen.findByLabelText('Template');
    expect(pick).toHaveValue('tilers'); // their own trade is ready to use
    expect(within(pick).getAllByRole('group').map((g) => g.label)).toEqual(['Your trades', 'Your saved templates', 'All trades']);
    await user.click(screen.getByRole('button', { name: 'Use this template' }));
    await user.selectOptions(pick, 'glaziers');
    await user.click(screen.getByRole('button', { name: 'Use this template' }));
    expect(screen.getByText(/3 stages, 4 jobs/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remove stage Completion' }));
    await user.click(screen.getByRole('button', { name: /^Preparation/ }));
    await user.click(screen.getByRole('button', { name: 'Remove Level' }));
    await user.type(screen.getByLabelText('New job in Preparation'), 'Order tiles{Enter}');
    await user.type(screen.getByLabelText('New stage'), 'Client visit{Enter}');
    await user.click(screen.getByRole('button', { name: 'Move Client visit up' }));

    await user.type(screen.getByLabelText('Project name'), 'Bathroom');
    await user.click(screen.getByRole('button', { name: 'Create project' }));
    expect(await screen.findByRole('heading', { name: 'Bathroom' })).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST').stages).toEqual([
      { name: 'Preparation', jobs: ['Clean', 'Order tiles'] }, { name: 'Client visit', jobs: [] }, { name: 'Glaziers: Preparation', jobs: ['Measure'] },
    ]);
  });

  it('can be added to a project that already has stages', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const has = (...names) => ({ ...project, stages: names.map((name, i) => ({ id: `s${i}`, name, jobsTotal: 0, jobsDone: 0, progressPct: 0, photoCount: 0, jobs: [] })) });
    const fetchMock = mockRoutes({ 'GET /projects/p1': has('Preparation'), 'GET /stage-templates': templates, 'POST /projects/p1/stages/import': { ...has('Preparation', 'Tilers: Preparation'), status: 201 } });
    renderApp('/projects/p1');
    await user.click(await screen.findByRole('button', { name: 'Use a trade template' }));
    await user.click(await screen.findByRole('button', { name: 'Use this template' }));
    await user.click(screen.getByRole('button', { name: 'Remove stage Completion' }));
    await user.click(screen.getByRole('button', { name: 'Add these stages' }));
    expect(await screen.findByText('Stages added')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Tilers: Preparation/ })).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST')).toEqual({ stages: [{ name: 'Tilers: Preparation', jobs: ['Clean', 'Level'] }] });
  });
});
