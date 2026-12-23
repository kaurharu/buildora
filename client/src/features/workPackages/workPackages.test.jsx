import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockRoutes, renderApp, sentBody, signInAs } from '../../test-utils.jsx';

const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant: { id: 't1', businessName: 'Harbour Build Co' }, mustChangePassword: false };
const project = {
  project: { id: 'p1', name: '12 Wattle St', status: 'in_progress', jobsTotal: 0, jobsDone: 0, progressPct: 0, startDate: '2027-01-11', targetEndDate: '2027-11-30',
    health: { color: 'green', label: 'On track', tooEarly: true, expectedPct: 0, gap: 0 } },
  stages: [{ id: 's1', name: 'Fixing', jobs: [], jobsTotal: 0, jobsDone: 0 }], team: [], permissions: { canManage: true, canEdit: true },
};
const painting = {
  id: 'w1', project: { id: 'p1', name: '12 Wattle St', status: 'in_progress' }, trade: { id: 't1', name: 'Painter' }, status: 'planned',
  subcontractor: { id: 'c1', businessName: 'Bright Painting' }, stage: { id: 's1', name: 'Fixing' }, scope: 'Walls, 2 coats',
  startsOn: '2027-05-10', endsOn: '2027-05-24', costCode: null, agreedPrice: '16900.00', retentionPct: 5,
};
const lists = {
  'GET /projects/p1': project,
  'GET /trade-categories': { items: [{ id: 't1', name: 'Painter' }, { id: 't2', name: 'Tiler' }] },
  'GET /subcontractors': { items: [{ id: 'c1', businessName: 'Bright Painting', trades: ['Painter'] }, { id: 'c2', businessName: 'Ace Tiling', trades: ['Tiler'] }] },
  'GET /cost-codes': { items: [{ id: 'k1', code: '09', name: 'Painting', status: 'active' }] },
};

describe('Trades on a project', () => {
  it('shows each trade with its subcontractor, price and status', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    mockRoutes({ ...lists, 'GET /projects/p1/work-packages': { items: [painting, { ...painting, id: 'w2', trade: { id: 't2', name: 'Tiler' }, status: 'not_assigned', subcontractor: null, agreedPrice: null }] } });
    renderApp('/projects/p1');
    await user.click(await screen.findByRole('tab', { name: 'Subcontractors' }));
    expect(await screen.findByRole('link', { name: /Painter.*Bright Painting.*\$16,900\.00.*Not sent yet/ })).toHaveAttribute('href', '/work-packages/w1');
    expect(screen.getByRole('link', { name: /Tiler.*Not assigned/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '+ Add a trade' })).toHaveAttribute('href', '/projects/p1/subcontractors/new');
  });

  it('offers the subcontractors of the chosen trade and saves the terms', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({ ...lists, 'POST /projects/p1/work-packages': { status: 201, workPackage: painting }, 'GET /work-packages/w1': { workPackage: painting } });
    renderApp('/projects/p1/subcontractors/new');
    await user.selectOptions(await screen.findByLabelText('Trade'), 't1');
    await user.click(screen.getByRole('radio', { name: 'A subcontractor' }));
    await user.click(screen.getByRole('button', { name: 'Add trade' }));
    expect(screen.getByText('Choose a subcontractor, or pick Decide later')).toBeInTheDocument();

    expect(screen.queryByRole('option', { name: 'Ace Tiling' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: /other trades/ }));
    expect(screen.getByRole('option', { name: 'Ace Tiling' })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Subcontractor'), 'c1');
    await user.type(screen.getByLabelText('Agreed price'), '16,900');
    expect(screen.getByText('You keep back $845.00')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add trade' }));
    expect(await screen.findByRole('heading', { name: 'Painter' })).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST')).toMatchObject({ tradeId: 't1', inHouse: false, subcontractorId: 'c1', agreedPrice: '16,900', retentionPct: '5' });
  });

  it('shows a supervisor who comes and when, with nothing to open', async () => {
    signInAs({ ...owner, role: 'supervisor' });
    const { agreedPrice, retentionPct, costCode, ...noMoney } = painting;
    mockRoutes({ ...lists, 'GET /projects/p1': { ...project, permissions: { canManage: false, canEdit: true } }, 'GET /projects/p1/work-packages': { items: [noMoney] } });
    renderApp('/projects/p1?tab=subcontractors');
    expect(await screen.findByText('Bright Painting')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Painter/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '+ Add a trade' })).not.toBeInTheDocument();
  });
});
