import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs } from '../../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const client = { ...owner, id: 'c1', fullName: 'Nina Kaur', role: 'client' };

const project = { id: 'p1', name: '12 Wattle St', status: 'in_progress', jobsTotal: 0, jobsDone: 0, progressPct: 0,
  health: { color: 'green', label: 'On track', tooEarly: true, expectedPct: 0, gap: 0 } };
const detail = { project, stages: [], team: [], permissions: { canEdit: true, canAddPhotos: true, canManage: true, canClose: true, canDelete: true } };
const doc = (extra = {}) => ({
  id: 'd1', projectId: 'p1', stageId: null, kind: 'document', category: 'Plans and drawings', caption: null, originalName: 'site-plan.pdf',
  mimeType: 'application/pdf', sizeBytes: 2 * 1024 * 1024, shareWithClient: false, status: 'ready', uploadedBy: 'o1',
  uploadedByName: 'Alex Tran', createdAt: '2026-12-21T01:00:00Z', url: 'https://storage.test/site-plan.pdf', ...extra,
});

describe('Project documents tab', () => {
  it('adds a PDF to a folder, shared with the client', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockApi([
      { status: 200, body: detail },
      { status: 200, body: { items: [] } },
      { status: 201, body: { file: doc({ status: 'pending' }), upload: { url: 'https://storage.test/up', token: 't' } } },
      { status: 200, body: {} },
      { status: 200, body: { file: doc({ category: 'Permits and approvals', shareWithClient: true }) } },
    ]);
    renderApp('/projects/p1?tab=documents');
    expect(await screen.findByText('No documents yet')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Folder'), 'Permits and approvals');
    await user.click(screen.getByLabelText('Share with the client'));
    await user.upload(screen.getByTestId('doc-input'), new File(['%PDF'], 'site-plan.pdf', { type: 'application/pdf' }));

    expect(await screen.findByRole('link', { name: 'site-plan.pdf' })).toHaveAttribute('href', 'https://storage.test/site-plan.pdf');
    expect(screen.getByRole('heading', { name: /Permits and approvals/ })).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toMatchObject({ kind: 'document', category: 'Permits and approvals', shareWithClient: true, sizeBytes: 4 });
  });

  it('turns client sharing on from the list', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockApi([
      { status: 200, body: detail },
      { status: 200, body: { items: [doc()] } },
      { status: 200, body: { file: doc({ shareWithClient: true }) } },
    ]);
    renderApp('/projects/p1?tab=documents');
    await user.click(await screen.findByLabelText('Share site-plan.pdf with the client'));
    expect(await screen.findByLabelText('Share site-plan.pdf with the client')).toBeChecked();
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ shareWithClient: true });
  });

  it('opens the client straight on their project documents from the menu', async () => {
    signInAs(client);
    mockApi([
      { status: 200, body: { items: [{ ...project, startDate: '2026-11-01', targetEndDate: '2027-06-30' }] } },
      { status: 200, body: { ...detail, permissions: { canEdit: false, canAddPhotos: false, canManage: false, canClose: false, canDelete: false } } },
      { status: 200, body: { items: [doc({ shareWithClient: true })] } },
    ]);
    renderApp('/documents');
    expect(await screen.findByRole('link', { name: 'site-plan.pdf' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add documents' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Share site-plan.pdf with the client')).not.toBeInTheDocument();
  });
});
