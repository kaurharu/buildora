import { describe, it, expect } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs } from '../../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const worker = { ...owner, id: 'u1', fullName: 'Jordan Mills', role: 'employee', employeeType: 'tfn' };
const person = { id: 'u1', fullName: 'Jordan Mills', status: 'active' };
const hello = { id: '9', authorId: 'u1', authorName: 'Jordan Mills', kind: 'message', body: 'Is the crane booked?', at: '2026-12-23T01:00:00Z' };
const reply = { id: '10', authorId: 'o1', authorName: 'Alex Tran', kind: 'message', body: 'Yes, 9 am', at: '2026-12-23T01:05:00Z' };
const read = { status: 204, body: null };

describe('Messages', () => {
  it('shows the office who wrote, then answers', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const row = { ...person, role: 'employee', employeeType: 'tfn', lastBody: hello.body, lastKind: 'message', lastAt: hello.at, lastFromThem: true, unread: 1 };
    const fetchMock = mockApi([{ status: 200, body: { items: [row] } }, { status: 200, body: { person, messages: [hello], hasMore: false } }, read, { status: 201, body: { message: reply } }]);
    renderApp('/messages');
    expect(await screen.findByText('1 new')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: /Is the crane booked/ }));
    expect(await screen.findByRole('heading', { name: 'Jordan Mills' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    await user.type(screen.getByLabelText('Message'), 'Yes, 9 am');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(await within(screen.getByRole('list', { name: 'Messages' })).findByText('Yes, 9 am')).toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toHaveValue('');
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ lastId: '9' });
    expect(JSON.parse(fetchMock.mock.calls[3][1].body)).toEqual({ body: 'Yes, 9 am', kind: 'message' });
  });

  it('saves a note for the office only', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockApi([{ status: 200, body: { person, messages: [], hasMore: false } }, { status: 201, body: { message: { ...reply, kind: 'note', body: 'Called about Monday' } } }]);
    renderApp('/messages/u1');
    await user.click(await screen.findByRole('checkbox', { name: /Only a note/ }));
    await user.type(screen.getByLabelText('Note'), 'Called about Monday');
    await user.click(screen.getByRole('button', { name: 'Save note' }));
    expect(await screen.findByText('Note, only the office sees this')).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).kind).toBe('note');
  });

  it('takes a worker straight to their conversation, keeping the text when sending fails', async () => {
    const user = userEvent.setup();
    signInAs(worker);
    mockApi([{ status: 200, body: { person, messages: [hello, reply], hasMore: true } }, read, { status: 500, body: { error: { code: 'INTERNAL', message: 'Something went wrong.' } } }]);
    renderApp('/messages');
    expect(await screen.findByText(/Alex Tran,/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show older messages' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Message'), 'Thanks');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Something went wrong.')).toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toHaveValue('Thanks');
  });
});
