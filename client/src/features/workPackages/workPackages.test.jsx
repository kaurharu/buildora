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

  it('sends a job, and cancels an accepted one only with a reason', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const accepted = { ...painting, status: 'accepted' };
    const fetchMock = mockRoutes({
      'GET /work-packages/w1': { workPackage: painting }, 'POST /work-packages/w1/send': { workPackage: accepted },
      'POST /work-packages/w1/cancel': { workPackage: { ...painting, status: 'cancelled', reason: 'Client changed plans' } },
    });
    renderApp('/work-packages/w1');
    expect(await screen.findByText('5% ($845.00)')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send to Bright Painting' }));
    await user.click(await screen.findByRole('button', { name: 'Cancel this job' }));
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Yes, cancel job' }));
    expect(screen.getByText('Write a short reason')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Reason'), 'Client changed plans');
    await user.click(screen.getByRole('button', { name: 'Yes, cancel job' }));
    expect(await screen.findByText('Reason: Client changed plans')).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST', 'cancel')).toEqual({ reason: 'Client changed plans' });
  });

  it('explains why a job cannot be sent when documents are missing', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    mockRoutes({ 'GET /work-packages/w1': { workPackage: painting }, 'POST /work-packages/w1/send': { status: 422, error: { code: 'DOCUMENTS_NEEDED', message: 'Bright Painting can’t get this job yet.' } } });
    renderApp('/work-packages/w1');
    await user.click(await screen.findByRole('button', { name: 'Send to Bright Painting' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('can’t get this job yet');
    expect(screen.getByRole('link', { name: 'Open Bright Painting' })).toHaveAttribute('href', '/subcontractors/c1');
  });

  it('cannot send a job without a price', async () => {
    signInAs(owner);
    mockRoutes({ 'GET /work-packages/w1': { workPackage: { ...painting, agreedPrice: null } } });
    renderApp('/work-packages/w1');
    expect(await screen.findByRole('button', { name: 'Send to Bright Painting' })).toBeDisabled();
  });
});

describe('Jobs for other contractors', () => {
  const job = {
    id: 'w1', status: 'sent', reason: null, trade: 'Painter', stage: 'Fixing', scope: 'Walls, 2 coats', startsOn: '2027-05-10', endsOn: '2027-05-24',
    agreedPrice: '16900.00', retentionPct: 5, sentAt: '2027-04-01T01:02:03.004Z', acceptedAt: null, completedAt: null,
    contractor: { businessName: 'Harbour Build Co', contactName: 'Alex Tran', contactEmail: 'alex@example.com' },
    project: { name: '12 Wattle St', closed: false, address: '12 Wattle St, Nerang, QLD' },
  };

  it('opens a new job, accepts exactly the version on the screen and works on it', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({
      'GET /document-requests': { items: [{ id: 'm1', businessName: 'Tall Towers', shared: false, good: true }] },
      'GET /jobs-for-others': { items: [job], hasMore: false }, 'GET /jobs-for-others/w1': { job },
      'POST /jobs-for-others/w1/accept': { job: { ...job, status: 'accepted' } }, 'POST /jobs-for-others/w1/start': { job: { ...job, status: 'working' } },
      'POST /jobs-for-others/w1/complete': { job: { ...job, status: 'complete' } },
    });
    renderApp('/jobs-for-others');
    expect(await screen.findByText('Ready to share')).toBeInTheDocument();
    await user.click(await screen.findByRole('link', { name: /Painter: 12 Wattle St.*Harbour Build Co.*New/ }));
    await user.click(await screen.findByRole('button', { name: 'Accept job' }));
    expect(sentBody(fetchMock, 'POST')).toEqual({ sentAt: job.sentAt });
    await user.click(await screen.findByRole('button', { name: 'Start work' }));
    await user.click(await screen.findByRole('button', { name: 'Mark as complete' }));
    expect(await screen.findByText('Complete')).toBeInTheDocument();
  });

  it('cannot be accepted without the documents the contractor needs', async () => {
    signInAs(owner);
    mockRoutes({ 'GET /jobs-for-others/w1': { job: { ...job, documentsOk: false, contractor: { ...job.contractor, id: 'm1' } } } });
    renderApp('/jobs-for-others/w1');
    expect(await screen.findByRole('button', { name: 'Accept job' })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'See what is needed' })).toHaveAttribute('href', '/document-requests/m1');
  });

  it('shows why nothing happened when the job changed in the meantime', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    mockRoutes({ 'GET /jobs-for-others/w1': { job }, 'POST /jobs-for-others/w1/decline': { status: 409, error: { code: 'JOB_CHANGED', message: 'This job has changed in the meantime.' } } });
    renderApp('/jobs-for-others/w1');
    await user.click(await screen.findByRole('button', { name: 'Decline' }));
    await user.click(screen.getByRole('button', { name: 'Yes, decline' }));
    expect(await screen.findByText('This job has changed in the meantime.')).toBeInTheDocument();
  });
});
