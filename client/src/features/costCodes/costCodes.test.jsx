import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs } from '../../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const siteWorks = { id: 'c1', code: '01', name: 'Site works', status: 'active' };
const frame = { id: 'c3', code: '03', name: 'Frame', status: 'active' };
const answer = (status, ...items) => ({ status, body: { items } });

describe('Cost codes', () => {
  it('offers the starter list while there are no codes', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockApi([answer(200), answer(201, siteWorks, frame)]);
    renderApp('/cost-codes');
    await user.click(await screen.findByRole('button', { name: 'Add the starter list' }));
    expect(await screen.findByRole('button', { name: 'Edit 03 Frame' })).toBeInTheDocument();
    expect(screen.queryByText('No cost codes yet')).not.toBeInTheDocument();
    expect(fetchMock.mock.calls[1][0]).toContain('/api/v1/cost-codes/starter');
  });

  it('shows the API message next to the wrong field, then adds the code', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockApi([
      answer(200, siteWorks),
      { status: 409, body: { error: { code: 'CODE_TAKEN', message: 'Used', fields: { code: 'This code is already used. Check the archived ones too.' } } } },
      answer(201, siteWorks, frame),
    ]);
    renderApp('/cost-codes');
    await user.type(await screen.findByLabelText('Code'), '01');
    await user.type(screen.getByLabelText('Name'), 'Frame');
    await user.click(screen.getByRole('button', { name: 'Add cost code' }));
    expect(await screen.findByText(/already used/)).toBeInTheDocument();
    await user.clear(screen.getByLabelText('Code'));
    await user.type(screen.getByLabelText('Code'), '03');
    await user.click(screen.getByRole('button', { name: 'Add cost code' }));
    expect(await screen.findByRole('button', { name: 'Edit 03 Frame' })).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ code: '03', name: 'Frame' });
    expect(screen.getByLabelText('Code')).toHaveValue('');
  });

  it('edits and archives a code', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const renamed = { ...frame, name: 'Steel frame' };
    const fetchMock = mockApi([answer(200, frame), answer(200, renamed), answer(200, { ...renamed, status: 'archived' })]);
    renderApp('/cost-codes');
    await user.click(await screen.findByRole('button', { name: 'Edit 03 Frame' }));
    await user.clear(screen.getByLabelText('Name of 03 Frame'));
    await user.type(screen.getByLabelText('Name of 03 Frame'), 'Steel frame');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.click(await screen.findByRole('button', { name: 'Archive 03 Steel frame' }));
    expect(await screen.findByRole('button', { name: 'Restore 03 Steel frame' })).toBeInTheDocument();
    expect(fetchMock.mock.calls[2][0]).toContain('/api/v1/cost-codes/c3/archive');
  });
});
