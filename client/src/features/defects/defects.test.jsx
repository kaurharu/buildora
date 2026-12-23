import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockRoutes, renderApp, sentBody, signInAs } from '../../test-utils.jsx';

const owner = { id: 'o1', email: 'sam@example.com', fullName: 'Sam Harbour', role: 'owner', tenant: { id: 't1', businessName: 'Harbour Build Co' }, mustChangePassword: false };
const defect = {
  id: 'd1', title: 'Paint is peeling', place: 'Bedroom 2', details: null, dueOn: '2027-06-01', status: 'open', overdue: false, projectId: 'p1', projectName: '12 Wattle St', address: null,
  jobId: 'w1', trade: 'Painter', subName: 'Bright Painting', mainName: 'Harbour Build Co', isMain: true, canCheck: true, canFix: false, photos: [], fixPhotos: [],
  events: [{ id: 1, kind: 'reported', note: null, at: '2027-05-12T01:00:00Z', by: 'Sam Harbour' }],
};

describe('Defects', () => {
  it('reports a defect to a subcontractor who accepted a job', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({
      'GET /projects/p1/work-packages': { items: [
        { id: 'w1', trade: { name: 'Painter' }, status: 'working', subcontractor: { businessName: 'Bright Painting' } },
        { id: 'w2', trade: { name: 'Tiler' }, status: 'planned', subcontractor: { businessName: 'Tile Pros' } },
      ] },
      'POST /projects/p1/defects': { status: 201, defect }, 'GET /defects/d1': { defect },
    });
    renderApp('/projects/p1/defects/new');
    await user.type(await screen.findByLabelText('What is wrong?'), 'Paint is peeling');
    expect(screen.queryByRole('option', { name: /Tile Pros/ })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Who has to fix it?'), 'Bright Painting (Painter)');
    await user.click(screen.getByRole('button', { name: 'Report defect' }));
    expect(await screen.findByRole('heading', { name: 'Paint is peeling' })).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST', '/projects/p1/defects')).toMatchObject({ title: 'Paint is peeling', workPackageId: 'w1' });
    expect(screen.queryByRole('button', { name: 'Mark as fixed' })).not.toBeInTheDocument(); // that is for the painter
  });

  it('asks what is still wrong before it goes back', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({ 'GET /defects/d1': { defect: { ...defect, status: 'fixed' } }, 'POST /defects/d1/reopen': { defect } });
    renderApp('/defects/d1');
    await user.click(await screen.findByRole('button', { name: 'Not fixed yet' }));
    await user.click(screen.getByRole('button', { name: 'Send back' }));
    expect(screen.getByText('Write what is still wrong')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Tell them what to do'), 'One corner is missing');
    await user.click(screen.getByRole('button', { name: 'Send back' }));
    expect(await screen.findByText('To fix')).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST', '/reopen')).toEqual({ note: 'One corner is missing' });
  });

  it('lets the subcontractor mark it as fixed, but not close it', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const mine = { ...defect, isMain: false, projectId: null, canCheck: false, canFix: true };
    mockRoutes({ 'GET /defects/d1': { defect: mine }, 'POST /defects/d1/fixed': { defect: { ...mine, status: 'fixed', canFix: false } } });
    renderApp('/defects/d1');
    await user.click(await screen.findByRole('button', { name: 'Mark as fixed' }));
    await user.click(screen.getByRole('button', { name: 'Mark as fixed' }));
    expect(await screen.findByText(/checks your repair now/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /close/i })).not.toBeInTheDocument();
  });
});
