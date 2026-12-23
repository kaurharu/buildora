import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { textOf } from '../../hooks/useDictation.js';
import { renderApp, mockRoutes, sentBody, signInAs } from '../../test-utils.jsx';

const supervisor = { id: 's1', email: 'sam@example.com', fullName: 'Sam Lee', role: 'supervisor', tenant: { id: 't1', businessName: 'Harbour Build Co' }, mustChangePassword: false };
const entry = { id: 'd1', projectId: 'p1', projectName: 'Lot 12', day: '2027-03-01', weather: null, hoursLost: null, notes: 'Slab poured. The crane was late', crew: 0, photos: [], writtenBy: 'Sam Lee', createdAt: '2027-03-01T05:00:00Z', canChange: true };
const said = (...parts) => ({ results: parts.map((transcript) => [{ transcript }]) });
afterEach(() => { delete window.webkitSpeechRecognition; });

describe('Site diary (1.24)', () => {
  it('builds the text again each time, so repeated results of a phone do not repeat words', () => {
    expect(textOf(said('Pour', 'Pour the', 'Pour the slab').results)).toBe('Pour the slab');
    expect(textOf(said('Slab poured.', ' The crane was late').results)).toBe('Slab poured. The crane was late');
  });

  it('adds spoken words after the typed ones', async () => {
    let mic;
    window.webkitSpeechRecognition = class { constructor() { mic = this; } start() {} stop() { this.onend(); } abort() {} };
    const user = userEvent.setup();
    signInAs(supervisor);
    const fetchMock = mockRoutes({ 'GET /projects': { items: [{ id: 'p1', name: 'Lot 12', status: 'in_progress' }] }, 'POST /diary': { status: 201, entry }, 'GET /diary/d1': { entry } });
    renderApp('/diary/new');
    await user.type(await screen.findByLabelText('What happened?'), 'Slab poured.');
    await user.click(screen.getByRole('button', { name: /Speak instead/ }));
    act(() => mic.onresult(said('The crane')));
    act(() => mic.onresult(said('The crane was late')));
    expect(screen.getByLabelText('What happened?')).toHaveValue('Slab poured. The crane was late');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /Stop/ }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Add up to 5 photos.')).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST', '/diary')).toMatchObject({ projectId: 'p1', notes: 'Slab poured. The crane was late' });
  });

  it('says why the microphone does not work, and works without speech to text', async () => {
    let mic;
    window.webkitSpeechRecognition = class { constructor() { mic = this; } start() {} abort() {} };
    const user = userEvent.setup();
    signInAs(supervisor);
    mockRoutes({ 'GET /projects': { items: [] } });
    const { unmount } = renderApp('/diary/new');
    await user.click(await screen.findByRole('button', { name: /Speak instead/ }));
    act(() => { mic.onerror({ error: 'not-allowed' }); mic.onend(); });
    expect(screen.getByRole('alert')).toHaveTextContent('The microphone is blocked');
    unmount();
    delete window.webkitSpeechRecognition;
    renderApp('/diary/new');
    expect(await screen.findByText(/use the microphone key of your keyboard/)).toBeInTheDocument();
    vi.restoreAllMocks();
  });
});
