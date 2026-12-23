import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockRoutes, renderApp, sentBody, signInAs } from '../../test-utils.jsx';

const person = (role, more) => ({ id: 'u1', email: 'a@example.com', fullName: 'Alex Tran', role, tenant: { id: 't1', businessName: 'Harbour Build Co' }, mustChangePassword: false, ...more });
const revision = { id: 'r1', number: 1, status: 'current', title: 'Painting at heights', steps: [{ task: 'Paint the ceiling', hazards: 'Falling', controls: 'Use a platform' }], gear: 'Helmet', changeNote: null, reviewOn: '2028-01-10', state: 'valid', files: [] };

describe('SWMS', () => {
  it('lets a worker sign only after ticking that they read it', async () => {
    const user = userEvent.setup();
    signInAs(person('employee', { employeeType: 'tfn' }));
    const swms = { id: 's1', trade: 'Painter', access: 'worker', businessName: null, current: revision, signedAt: null };
    const fetchMock = mockRoutes({ 'GET /swms/s1': { swms }, 'POST /swms/s1/sign': { swms: { ...swms, signedAt: '2027-05-12T01:00:00Z' } } });
    renderApp('/swms/s1');
    expect(await screen.findByText('Use a platform')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign' })).toBeDisabled();
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Sign' }));
    expect(await screen.findByText(/You signed this on/)).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST', '/sign')).toEqual({ revisionId: 'r1' });
  });

  it('writes a SWMS with steps and shows a message on a wrong step', async () => {
    const user = userEvent.setup();
    signInAs(person('owner'));
    const fetchMock = mockRoutes({
      'GET /trade-categories': { items: [{ id: 'tr1', name: 'Painter' }] },
      'POST /swms': { status: 400, error: { code: 'VALIDATION_ERROR', message: 'Wrong', fields: { 'steps.0.controls': 'Say how to work safely' } } },
    });
    renderApp('/swms/new');
    await user.type(await screen.findByLabelText('Name'), 'Painting at heights');
    await user.selectOptions(screen.getByLabelText('Trade'), 'Painter');
    await user.type(screen.getByLabelText('What does the worker do?'), 'Paint the ceiling');
    await user.click(screen.getByRole('button', { name: '+ Add a step' })); // stays empty, so it is not sent
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('Say how to work safely')).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST', '/swms')).toMatchObject({ tradeId: 'tr1', steps: [{ task: 'Paint the ceiling', hazards: '', controls: '' }] });
  });

  it('warns before publishing and shows who still has to sign', async () => {
    const user = userEvent.setup();
    signInAs(person('owner'));
    const office = { id: 's1', trade: 'Painter', access: 'office', status: 'active', current: null, draft: { ...revision, status: 'draft' }, projects: [], people: [], revisions: [] };
    mockRoutes({
      'GET /swms/s1': { swms: office },
      'POST /swms/s1/publish': { swms: { ...office, draft: null, current: revision, people: [{ id: 'w1', name: 'Lee Wong', signedAt: null }] } },
    });
    renderApp('/swms/s1');
    await user.click(await screen.findByRole('button', { name: 'Publish revision 1' }));
    expect(screen.getByText(/can't change any more/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Yes, publish' }));
    expect(await screen.findByText('Signed: 0 of 1')).toBeInTheDocument();
    expect(screen.getByText('Not yet')).toBeInTheDocument();
  });
});
