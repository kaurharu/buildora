import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockRoutes, renderApp, sentBody, signInAs } from '../../test-utils.jsx';

const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant: { id: 't1', businessName: 'Harbour Build Co' }, mustChangePassword: false };
const enquiry = { id: 'e1', subject: 'Painting inside', place: 'Bardon QLD', neededFrom: '2027-03-08', sent: true, closed: false, otherId: 'c1', otherName: 'Bright Painting', listStatus: null };
const message = (id, mine, body) => ({ id, mine, body, authorName: mine ? 'Alex Tran' : null, at: '2026-12-23T05:00:00Z' });

describe('Enquiries', () => {
  it('asks a contractor and opens the conversation', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const answer = { enquiry, messages: [message('1', true, 'Do you have time?')] };
    const fetchMock = mockRoutes({
      'GET /contractors/c1': { contractor: { id: 'c1', businessName: 'Bright Painting', trades: ['Painter'], suburb: 'Nerang', state: 'QLD', ratingCount: 0 } },
      'POST /enquiries': { status: 201, ...answer }, 'GET /enquiries/e1': answer,
    });
    renderApp('/enquiries/new/c1');
    await user.type(await screen.findByLabelText('What do you need?'), 'Painting inside');
    await user.type(screen.getByLabelText('Message'), 'Do you have time?');
    await user.click(screen.getByRole('button', { name: 'Send enquiry' }));
    expect(await screen.findByRole('heading', { name: 'Painting inside' })).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST')).toMatchObject({ contractorId: 'c1', subject: 'Painting inside', message: 'Do you have time?' });
  });

  it('answers, then asks before it closes', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const received = { ...enquiry, sent: false };
    const first = message('1', false, 'Do you have time?');
    mockRoutes({
      'GET /enquiries/e1': { enquiry: received, messages: [first] },
      'POST /enquiries/e1/messages': (body) => ({ status: 201, enquiry: received, messages: [first, message('2', true, body.body)] }),
      'POST /enquiries/e1/close': { enquiry: { ...received, closed: true, closedByUs: true }, messages: [first] },
    });
    renderApp('/enquiries/e1');
    await user.type(await screen.findByLabelText('Message'), 'Yes, from the 8th.');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Yes, from the 8th.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close this enquiry' }));
    expect(screen.getByText(/new enquiry for 30 days/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Yes, close it' }));
    expect(await screen.findByText('You closed this enquiry.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Message')).not.toBeInTheDocument();
  });
});
