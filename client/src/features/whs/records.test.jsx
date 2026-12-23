import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import { mockRoutes, renderApp, signInAs } from '../../test-utils.jsx';

const owner = { id: 'u1', email: 'a@example.com', fullName: 'Alex Tran', role: 'owner', tenant: { id: 't1', businessName: 'Harbour Build Co' }, mustChangePassword: false };

describe('WHS records', () => {
  it('shows the records of a closed project and how long to keep them', async () => {
    signInAs(owner);
    mockRoutes({ 'GET /whs-records/p1': {
      project: { id: 'p1', name: '12 Wattle St', status: 'closed' }, keepUntil: '2034-05-11', keepYears: 7,
      incidents: [{ id: 'i1', title: 'Fell from a ladder', severity: 'serious', happenedOn: '2027-05-11', status: 'closed' }], talks: [], inductions: [],
      swms: [{ id: 's1', title: 'Painting at heights', number: 2, trade: 'Painter', signed: 3 }],
    } });
    renderApp('/whs/records/p1');
    expect(await screen.findByText(/until 11 May 2034/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Fell from a ladder' })).toHaveAttribute('href', '/incidents/i1');
    expect(screen.getByRole('link', { name: 'Painting at heights' })).toHaveAttribute('href', '/swms/revisions/s1');
    expect(screen.getByRole('button', { name: 'Download everything as PDF' })).toBeEnabled();
  });
});
