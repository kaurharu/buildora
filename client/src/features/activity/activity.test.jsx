import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs } from '../../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const officeAdmin = { ...owner, id: 'a1', role: 'office_admin' };

const entry = (id, extra) => ({ id, action: 'create', entityType: 'project', entityId: 'p1', actorName: 'Alex Tran', before: null, after: null,
  createdAt: '2026-12-21T01:00:00Z', ...extra });

describe('Activity log', () => {
  it('shows changes with before and after, filters, and loads older entries', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockApi([
      { status: 200, body: { items: [
        entry(3, { action: 'update', summary: 'Changed project Lot 9', before: { name: 'Lot 9' }, after: { name: 'Lot 9 Ridge Rd' } }),
        entry(2, { summary: 'Created project Lot 9' }),
      ], nextBefore: 2 } },
      { status: 200, body: { items: [entry(1, { summary: 'Added Sam Lee as supervisor', entityType: 'user' })], nextBefore: null } },
      { status: 200, body: { items: [entry(1, { summary: 'Added Sam Lee as supervisor', entityType: 'user' })], nextBefore: null } },
    ]);
    renderApp('/activity');
    expect(await screen.findByText('Changed project Lot 9')).toBeInTheDocument();
    expect(screen.getByText('name: Lot 9 → Lot 9 Ridge Rd')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Show older' }));
    expect(await screen.findByText('Added Sam Lee as supervisor')).toBeInTheDocument();
    expect(fetchMock.mock.calls[1][0]).toContain('before=2');
    expect(screen.queryByRole('button', { name: 'Show older' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Staff' }));
    expect(await screen.findByText('Added Sam Lee as supervisor')).toBeInTheDocument();
    expect(fetchMock.mock.calls[2][0]).toContain('type=user');
  });

  it('is not open to the Office Admin', async () => {
    signInAs(officeAdmin);
    mockApi([]);
    renderApp('/activity');
    expect(screen.queryByRole('heading', { name: 'Activity log' })).not.toBeInTheDocument();
  });
});
