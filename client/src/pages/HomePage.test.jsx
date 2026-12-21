import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import { renderApp, mockApi, signInAs } from '../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const base = { id: 'u1', email: 'a@example.com', fullName: 'Alex Tran', mustChangePassword: false, tenant };
const health = (color) => ({ color, label: { green: 'On track', yellow: 'Watch', red: 'Late' }[color], tooEarly: false, expectedPct: 50, gap: 0 });
const project = (id, name, color, extra = {}) => ({
  id, name, suburb: 'Paddington', status: 'in_progress', startDate: '2026-11-01', targetEndDate: '2027-06-30',
  jobsTotal: 4, jobsDone: 1, progressPct: 25, health: health(color), openJobs: 3, ...extra,
});

describe('Role dashboards (FR-DSH-01 to 04)', () => {
  it('shows the owner health counts and Late projects first', async () => {
    signInAs({ ...base, role: 'owner' });
    mockApi([{ status: 200, body: { counts: { red: 1, yellow: 0, green: 1 }, projects: [project('p1', 'Old job', 'red'), project('p2', '12 Wattle St', 'green')] } }]);
    renderApp('/');
    expect(await screen.findByText('Old job')).toBeInTheDocument();
    const names = screen.getAllByRole('link').map((a) => a.textContent).filter((t) => /Old job|12 Wattle St/.test(t));
    expect(names[0]).toMatch(/Old job/);
    expect(screen.getByText('Active projects', { selector: '.tile__label' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '+ New project' })).toBeInTheDocument();
  });

  it('shows the supervisor their sites with open jobs', async () => {
    signInAs({ ...base, role: 'supervisor' });
    mockApi([{ status: 200, body: { counts: { red: 0, yellow: 0, green: 1 }, projects: [project('p1', '12 Wattle St', 'green')] } }]);
    renderApp('/');
    expect(await screen.findByRole('heading', { name: 'My Sites' })).toBeInTheDocument();
    expect(screen.getByText('3 open jobs')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '+ New project' })).not.toBeInTheDocument();
  });

  it('shows the client their project and closed ones separately', async () => {
    signInAs({ ...base, role: 'client' });
    mockApi([{ status: 200, body: {
      counts: { red: 0, yellow: 0, green: 1 },
      projects: [project('p1', '12 Wattle St', 'green')],
      closedProjects: [project('p0', 'Granny flat', 'green', { status: 'closed' })],
    } }]);
    renderApp('/');
    expect(await screen.findByRole('heading', { name: 'My Project' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Closed projects' })).toBeInTheDocument();
    expect(screen.getByText('Granny flat')).toBeInTheDocument();
  });
});
