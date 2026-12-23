import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockRoutes, renderApp, sentBody, signInAs } from '../../test-utils.jsx';

const person = (role) => ({ id: 'u1', email: 'kim@example.com', fullName: 'Kim Lee', role, tenant: { id: 't1', businessName: 'Harbour Build Co' }, mustChangePassword: false });

describe('Ratings', () => {
  it('lets a client give stars for a finished job', async () => {
    const user = userEvent.setup();
    signInAs(person('client'));
    const rating = { quality: 5, timeliness: 4, communication: 5, comment: 'Lovely colours' };
    const fetchMock = mockRoutes({
      'GET /ratings/to-rate': { items: [{ id: 'w1', trade: 'Painter', subName: 'Bright Painting', projectName: '12 Wattle St', rating: null }], hasMore: false },
      'PUT /ratings/job/w1': { rating },
    });
    renderApp('/rate-subcontractors');
    await user.click(await screen.findByRole('button', { name: 'Rate Bright Painting' }));
    await user.click(screen.getByRole('radio', { name: 'Quality: 5 stars' }));
    await user.click(screen.getByRole('radio', { name: 'On time: 4 stars' }));
    await user.click(screen.getByRole('radio', { name: 'Communication: 5 stars' }));
    await user.type(screen.getByLabelText(/Comment/), 'Lovely colours');
    await user.click(screen.getByRole('button', { name: 'Save rating' }));
    expect(await screen.findByRole('button', { name: 'Change your rating' })).toBeInTheDocument();
    expect(screen.getByText('Lovely colours')).toBeInTheDocument();
    expect(sentBody(fetchMock, 'PUT', '/job/w1')).toEqual(rating);
  });

  it('shows a business its average and who said what', async () => {
    signInAs(person('owner'));
    mockRoutes({ 'GET /ratings/received': {
      items: [{ id: 'r1', jobId: 'w1', side: 'client', by: 'Kim Lee', mainName: 'Harbour Build Co', trade: 'Painter', projectName: '12 Wattle St', quality: 3, timeliness: 3, communication: 3, comment: 'Fine' }],
      hasMore: false, average: { count: 1, average: 3, quality: 3, timeliness: 3, communication: 3 },
    } });
    renderApp('/ratings');
    expect(await screen.findByText(/Average of 1 rating\./)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Client of Harbour Build Co' })).toBeInTheDocument();
    expect(screen.getByText('Fine')).toBeInTheDocument();
  });
});
