import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs } from '../../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const worker = { id: 'w1', email: 'jo@example.com', fullName: 'Jo Singh', role: 'employee', tenant, mustChangePassword: false };

const detail = {
  project: { id: 'p1', name: '12 Wattle St', status: 'in_progress', jobsTotal: 1, jobsDone: 0, progressPct: 0,
    health: { color: 'green', label: 'On track', tooEarly: true, expectedPct: 0, gap: 0 } },
  stages: [{ id: 's1', name: 'Frame', sortOrder: 1, jobsTotal: 1, jobsDone: 0, progressPct: 0, photoCount: 0,
    jobs: [{ id: 'j1', title: 'Stand the frame', sortOrder: 1, isDone: false }] }],
  team: [],
  permissions: { canEdit: false, canAddPhotos: true, canManage: false, canClose: false, canDelete: false },
};
const photo = { id: 'f1', projectId: 'p1', stageId: 's1', stageName: 'Frame', kind: 'photo', caption: null, originalName: 'frame.jpg',
  mimeType: 'image/jpeg', sizeBytes: 10, shareWithClient: false, status: 'ready', uploadedBy: 'w1', uploadedByName: 'Jo Singh',
  createdAt: '2026-12-21T01:00:00Z', url: 'https://storage.test/frame.jpg' };

describe('Progress photos on a stage (C6)', () => {
  it('lets a worker add a photo to a stage and then see it', async () => {
    const user = userEvent.setup();
    signInAs(worker);
    const fetchMock = mockApi([
      { status: 200, body: detail },
      { status: 201, body: { file: { ...photo, status: 'pending' }, upload: { url: 'https://storage.test/up', token: 't' } } },
      { status: 200, body: {} },
      { status: 200, body: { file: photo } },
      { status: 200, body: { items: [photo] } },
    ]);
    renderApp('/projects/p1');
    expect(await screen.findByRole('checkbox', { name: 'Stand the frame' })).toBeDisabled();
    await user.upload(screen.getByTestId('stage-photo-s1'), new File(['0123456789'], 'frame.jpg', { type: 'image/jpeg' }));

    await user.click(await screen.findByRole('button', { name: '1 photo' }));
    expect(await screen.findByRole('button', { name: 'Open photo frame.jpg' })).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ stageId: 's1' });
    expect(fetchMock.mock.calls[4][0]).toContain('/files?kind=photo&stageId=s1');
  });
});
