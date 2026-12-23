import { describe, it, expect } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockRoutes, renderApp, sentBody, signInAs } from '../../test-utils.jsx';

const supervisor = { id: 'u1', email: 'a@example.com', fullName: 'Alex Tran', role: 'supervisor', tenant: { id: 't1', businessName: 'Harbour Build Co' }, mustChangePassword: false };
const talk = {
  id: 't1', projectId: 'p1', projectName: '12 Wattle St', heldOn: '2027-05-11', topic: 'Working in the heat', notes: null, finishedAt: null, ledBy: 'Alex Tran', signed: 0,
  canChange: true, attendees: [], photos: [], people: [{ id: 'w1', name: 'Lee Wong' }],
};

describe('Toolbox talks', () => {
  it('saves a signature that was drawn in the box', async () => {
    const user = userEvent.setup();
    signInAs(supervisor);
    const signed = { ...talk, people: [], attendees: [{ id: 'a1', name: 'Lee Wong', company: null, signature: 'M10 10L20 20', signedAt: '2027-05-11T01:00:00Z' }] };
    const fetchMock = mockRoutes({ 'GET /toolbox-talks/t1': { talk }, 'POST /toolbox-talks/t1/attendees': { status: 201, talk: signed } });
    renderApp('/toolbox-talks/t1');
    await user.selectOptions(await screen.findByLabelText('Who signs?'), 'Lee Wong');
    await user.click(screen.getByRole('button', { name: 'Save signature' }));
    expect(screen.getByText('Sign in the box')).toBeInTheDocument();
    const pad = screen.getByTestId('signature-pad');
    pad.setPointerCapture = () => {}; // the test browser has no real finger to follow
    fireEvent.pointerDown(pad, { clientX: 10, clientY: 10 });
    fireEvent.pointerMove(pad, { clientX: 20, clientY: 20 });
    fireEvent.pointerUp(pad);
    await user.click(screen.getByRole('button', { name: 'Save signature' }));
    expect(await screen.findByRole('img', { name: 'Signature of Lee Wong' })).toBeInTheDocument();
    const sent = sentBody(fetchMock, 'POST', '/attendees');
    expect(sent.userId).toBe('w1');
    expect(sent.signature).toMatch(/^M\d+ \d+L\d+ \d+$/);
  });

  it('is only for reading after it is finished', async () => {
    signInAs(supervisor);
    mockRoutes({ 'GET /toolbox-talks/t1': { talk: { ...talk, canChange: false, finishedAt: '2027-05-11T02:00:00Z', people: [] } } });
    renderApp('/toolbox-talks/t1');
    expect(await screen.findByText('Finished', { selector: '.status-chip' })).toBeInTheDocument();
    expect(screen.queryByTestId('signature-pad')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Finish|Delete/ })).not.toBeInTheDocument();
  });
});
