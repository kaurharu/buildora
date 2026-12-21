import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs } from '../../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const client = { ...owner, id: 'c1', fullName: 'Nina Kaur', role: 'client' };

const detail = {
  project: { id: 'p1', name: '12 Wattle St', status: 'in_progress', jobsTotal: 0, jobsDone: 0, progressPct: 0,
    health: { color: 'green', label: 'On track', tooEarly: true, expectedPct: 0, gap: 0 } },
  stages: [{ id: 's1', name: 'Slab', sortOrder: 1, jobsTotal: 0, jobsDone: 0, progressPct: 0, jobs: [] }],
  team: [],
  permissions: { canEdit: true, canManage: true, canClose: true, canDelete: true },
};
const photo = (extra = {}) => ({
  id: 'f1', projectId: 'p1', stageId: 's1', stageName: 'Slab', kind: 'photo', caption: 'Slab poured', originalName: 'slab.jpg',
  mimeType: 'image/jpeg', sizeBytes: 1200, shareWithClient: false, status: 'ready', uploadedBy: 'o1', uploadedByName: 'Alex Tran',
  createdAt: '2026-12-21T01:00:00Z', url: 'https://storage.test/slab.jpg?token=x', ...extra,
});

describe('Project photos tab', () => {
  it('uploads a photo in three calls and shows it in the grid', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockApi([
      { status: 200, body: detail },
      { status: 200, body: { items: [] } },
      { status: 201, body: { file: photo({ status: 'pending' }), upload: { url: 'https://storage.test/upload?token=t', token: 't' } } },
      { status: 200, body: {} },
      { status: 200, body: { file: photo() } },
    ]);
    renderApp('/projects/p1');
    await user.click(await screen.findByRole('tab', { name: 'Photos' }));
    expect(await screen.findByText('No photos yet')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(/^Stage/), 's1');
    await user.click(screen.getByLabelText('Share with the client'));
    const file = new File(['x'.repeat(1200)], 'slab.jpg', { type: 'image/jpeg' });
    await user.upload(screen.getByTestId('photo-input'), file);

    expect(await screen.findByRole('button', { name: 'Open photo Slab poured' })).toBeInTheDocument();
    const [startUrl, start] = fetchMock.mock.calls[2];
    expect(startUrl).toContain('/api/v1/projects/p1/files');
    expect(JSON.parse(start.body)).toMatchObject({ fileName: 'slab.jpg', mimeType: 'image/jpeg', sizeBytes: 1200, stageId: 's1', shareWithClient: true });
    expect(fetchMock.mock.calls[3][0]).toBe('https://storage.test/upload?token=t');
    expect(fetchMock.mock.calls[3][1].method).toBe('PUT');
    expect(fetchMock.mock.calls[4][0]).toContain('/api/v1/files/f1/confirm');
  });

  it('opens a photo to change its caption', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockApi([
      { status: 200, body: detail },
      { status: 200, body: { items: [photo()] } },
      { status: 200, body: { file: photo({ caption: 'Slab cured' }) } },
    ]);
    renderApp('/projects/p1');
    await user.click(await screen.findByRole('tab', { name: 'Photos' }));
    await user.click(await screen.findByRole('button', { name: 'Open photo Slab poured' }));
    const caption = screen.getByLabelText('Caption');
    await user.clear(caption);
    await user.type(caption, 'Slab cured');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByDisplayValue('Slab cured')).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toMatchObject({ caption: 'Slab cured', stageId: 's1' });
  });

  it('gives the client a view-only gallery', async () => {
    const user = userEvent.setup();
    signInAs(client);
    mockApi([
      { status: 200, body: { ...detail, permissions: { canEdit: false, canManage: false, canClose: false, canDelete: false } } },
      { status: 200, body: { items: [photo({ shareWithClient: true })] } },
    ]);
    renderApp('/projects/p1');
    await user.click(await screen.findByRole('tab', { name: 'Photos' }));
    expect(await screen.findByRole('button', { name: 'Open photo Slab poured' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add photos' })).not.toBeInTheDocument();
  });
});
