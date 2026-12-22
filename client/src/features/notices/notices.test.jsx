import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs } from '../../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const worker = { ...owner, id: 'w1', fullName: 'Jo Singh', role: 'employee', employeeType: 'tfn' };


describe('Notice board', () => {
  it('lets the owner post a notice for staff and clients', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const notice = { id: 'n1', title: 'Office closed 25 Dec', body: 'Merry Christmas!', audience: 'everyone', pinned: true, authorName: 'Alex Tran', createdAt: '2026-12-21T01:00:00Z' };
    const fetchMock = mockApi([
      { status: 200, body: { items: [], canPost: true } },
      { status: 201, body: { items: [notice], canPost: true } },
    ]);
    renderApp('/notices');
    await user.click(await screen.findByRole('button', { name: 'Post a notice' }));
    await user.type(screen.getByLabelText('Title'), 'Office closed 25 Dec');
    await user.type(screen.getByLabelText('Notice'), 'Merry Christmas!');
    await user.selectOptions(screen.getByLabelText('Who sees it'), 'everyone');
    await user.click(screen.getByLabelText('Pin to the top'));
    await user.click(screen.getByRole('button', { name: 'Post' }));
    expect(await screen.findByRole('heading', { name: /Office closed 25 Dec/ })).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ title: 'Office closed 25 Dec', body: 'Merry Christmas!', audience: 'everyone', pinned: true });
  });

  it('shows workers notices without the post button', async () => {
    signInAs(worker);
    mockApi([{ status: 200, body: { items: [{ id: 'n1', title: 'Rain day', body: 'No work', audience: 'staff', pinned: false, authorName: 'Alex Tran', createdAt: '2026-12-21T01:00:00Z' }], canPost: false } }]);
    renderApp('/notices');
    expect(await screen.findByText('No work')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Post a notice' })).not.toBeInTheDocument();
  });
});

describe('Notifications', () => {
  it('marks a notification read and opens its link', async () => {
    const user = userEvent.setup();
    signInAs(worker);
    const n = { id: 'x1', kind: 'assigned', title: 'You were added to 12 Wattle St', body: null, link: '/notices', read: false, createdAt: '2026-12-21T01:00:00Z' };
    const fetchMock = mockApi([
      { status: 200, body: { items: [n], unreadCount: 1 } },
      { status: 200, body: { items: [{ ...n, read: true }], unreadCount: 0 } },
      { status: 200, body: { items: [], canPost: false } },
    ]);
    renderApp('/notifications');
    expect(await screen.findByText('1 unread')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /You were added to 12 Wattle St/ }));
    expect(await screen.findByRole('heading', { name: 'Notice board' })).toBeInTheDocument();
    expect(fetchMock.mock.calls[1][0]).toContain('/api/v1/notifications/x1/read');
  });

  it('has a bell and search in the app bar', async () => {
    signInAs(worker);
    mockApi([{ status: 200, body: { items: [], canPost: false } }]);
    renderApp('/notices');
    expect(screen.getByRole('link', { name: 'Notifications' })).toHaveAttribute('href', '/notifications');
    expect(screen.getByRole('link', { name: 'Search' })).toHaveAttribute('href', '/search');
  });
});

describe('Search', () => {
  it('waits for typing to pause, then shows grouped results', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockApi([{ status: 200, body: {
      q: 'wattle',
      projects: [{ id: 'p1', name: '12 Wattle St', suburb: 'Paddington', status: 'in_progress' }],
      people: [],
      files: [{ id: 'f1', kind: 'document', name: 'wattle-plans.pdf', category: 'Plans and drawings', projectId: 'p1', projectName: '12 Wattle St' }],
    } }]);
    renderApp('/search');
    await user.type(await screen.findByLabelText('Search Buildora'), 'wattle');
    // One call after the pause, not one per letter
    expect(await screen.findByRole('link', { name: /^12 Wattle St/ })).toHaveAttribute('href', '/projects/p1');
    expect(screen.getByRole('link', { name: /wattle-plans.pdf/ })).toHaveAttribute('href', '/projects/p1?tab=documents');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
