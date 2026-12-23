import { describe, it, expect } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockRoutes, renderApp, sentBody, signInAs } from '../../test-utils.jsx';

const person = (role, employeeType) => ({ id: 'u1', email: 'a@example.com', fullName: 'Lee Wong', role, employeeType, tenant: { id: 't1', businessName: 'Harbour Build Co' }, mustChangePassword: false });
const page = {
  projectId: 'p1', projectName: '12 Wattle St', canEdit: false, canSign: true, people: null, records: [],
  induction: { id: 'i1', points: ['Wear a helmet', 'No alcohol'], emergency: 'Meet at the gate', validMonths: 12, version: 3 },
  mine: { id: 'u1', name: 'Lee Wong', state: 'todo', expiresOn: null },
};

describe('Site inductions', () => {
  it('lets a worker sign only after every point is ticked', async () => {
    const user = userEvent.setup();
    signInAs(person('employee', 'tfn'));
    const done = { ...page, canSign: false, mine: { ...page.mine, state: 'valid', expiresOn: '2028-05-11' }, records: [{ id: 'r1', name: 'Lee Wong', signedAt: '2027-05-11T01:00:00Z', expiresOn: '2028-05-11' }] };
    const fetchMock = mockRoutes({ 'GET /inductions/p1': page, 'POST /inductions/p1/sign': done });
    renderApp('/inductions/p1');
    await user.click(await screen.findByRole('checkbox', { name: 'Wear a helmet' }));
    await user.click(screen.getByRole('button', { name: 'I understand, sign' }));
    expect(screen.getByText('Read and tick every point first.')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'No alcohol' }));
    await user.click(screen.getByRole('checkbox', { name: 'Meet at the gate' }));
    const pad = screen.getByTestId('signature-pad');
    pad.setPointerCapture = () => {};
    pad.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 120 });
    fireEvent.pointerDown(pad, { clientX: 10, clientY: 20, pointerId: 1 });
    fireEvent.pointerMove(pad, { clientX: 30, clientY: 40, pointerId: 1 });
    fireEvent.pointerUp(pad, { pointerId: 1 });
    await user.click(screen.getByRole('button', { name: 'I understand, sign' }));
    expect(await screen.findByText(/valid until/)).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST', '/inductions/p1/sign')).toMatchObject({ version: 3 });
    expect(screen.queryByTestId('signature-pad')).not.toBeInTheDocument();
  });

  it('lets the office write one, starting with some common rules', async () => {
    const user = userEvent.setup();
    signInAs(person('owner'));
    const empty = { ...page, canEdit: true, canSign: false, induction: null, mine: null, people: [] };
    const fetchMock = mockRoutes({ 'GET /inductions/p1': empty, 'PUT /inductions/p1': empty });
    renderApp('/inductions/p1/edit');
    await user.click(await screen.findByRole('button', { name: 'Remove rule 1' }));
    await user.click(screen.getByRole('button', { name: '+ Add a rule' }));
    await user.type(screen.getByLabelText(/In an emergency/), 'Meet at the gate');
    await user.click(screen.getByRole('button', { name: 'Save induction' }));
    expect(await screen.findByRole('link', { name: 'Write the induction' })).toBeInTheDocument();
    const sent = sentBody(fetchMock, 'PUT', '/inductions/p1');
    expect(sent).toMatchObject({ version: 0, validMonths: 12, everyoneAgain: false });
    expect(sent.points).toHaveLength(3); // the empty one is left out
  });
});
