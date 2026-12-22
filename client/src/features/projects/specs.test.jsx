import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs } from '../../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const client = { ...owner, id: 'c1', role: 'client' };

const project = { id: 'p1', name: '3 Fig Tree Ct', status: 'in_progress', jobsTotal: 0, jobsDone: 0, progressPct: 0,
  health: { color: 'green', label: 'On track', tooEarly: true, expectedPct: 0, gap: 0 } };
const detail = (stages = []) => ({ project, stages, team: [], permissions: { canEdit: true, canAddPhotos: true, canManage: true, canClose: true, canDelete: true } });
const noDims = { landAreaM2: null, floorAreaM2: null, frontageM: null, depthM: null, storeys: null, bedrooms: null, bathrooms: null, carSpaces: null };

describe('Specs tab', () => {
  it('saves dimensions and adds an interior item', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const item = { id: 'i1', side: 'interior', category: 'Kitchen', description: 'Stone benchtop 40 mm', sortOrder: 1 };
    const fetchMock = mockApi([
      { status: 200, body: detail() },
      { status: 200, body: { dimensions: noDims, items: [], canEdit: true } },
      { status: 200, body: { dimensions: { ...noDims, landAreaM2: 612.5, bedrooms: 4 }, items: [], canEdit: true } },
      { status: 201, body: { dimensions: { ...noDims, landAreaM2: 612.5, bedrooms: 4 }, items: [item], canEdit: true } },
    ]);
    renderApp('/projects/p1?tab=specs');
    await user.type(await screen.findByLabelText(/Land area/), '612.5');
    await user.type(screen.getByLabelText(/^Bedrooms/), '4');
    await user.click(screen.getByRole('button', { name: 'Save dimensions' }));
    expect(await screen.findByDisplayValue('612.5')).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toMatchObject({ landAreaM2: '612.5', bedrooms: '4' });

    await user.selectOptions(screen.getByLabelText('Interior specification category'), 'Kitchen');
    await user.type(screen.getByLabelText('New interior item'), 'Stone benchtop 40 mm');
    await user.click(screen.getAllByRole('button', { name: 'Add' })[0]);
    expect(await screen.findByText('Stone benchtop 40 mm')).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[3][1].body)).toEqual({ side: 'interior', category: 'Kitchen', description: 'Stone benchtop 40 mm' });
  });

  it('shows the client a read-only specification', async () => {
    signInAs(client);
    mockApi([
      { status: 200, body: { ...detail(), permissions: { canEdit: false, canAddPhotos: false, canManage: false, canClose: false, canDelete: false } } },
      { status: 200, body: { dimensions: { ...noDims, floorAreaM2: 245 }, items: [{ id: 'i1', side: 'exterior', category: 'Roof', description: 'Colorbond Monument', sortOrder: 1 }], canEdit: false } },
    ]);
    renderApp('/projects/p1?tab=specs');
    expect(await screen.findByText('245 m²')).toBeInTheDocument();
    expect(screen.getByText('Colorbond Monument')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save dimensions' })).not.toBeInTheDocument();
  });
});

describe('Stage templates', () => {
  it('adds stages from a saved template', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const template = { id: 'tpl1', name: 'Single storey', stages: [{ name: 'Slab', jobs: ['Formwork', 'Pour'] }, { name: 'Frame', jobs: [] }] };
    const applied = detail([
      { id: 's1', name: 'Slab', sortOrder: 1, jobsTotal: 2, jobsDone: 0, progressPct: 0, photoCount: 0, jobs: [
        { id: 'j1', title: 'Formwork', sortOrder: 1, isDone: false }, { id: 'j2', title: 'Pour', sortOrder: 2, isDone: false }] },
      { id: 's2', name: 'Frame', sortOrder: 2, jobsTotal: 0, jobsDone: 0, progressPct: 0, photoCount: 0, jobs: [] },
    ]);
    const fetchMock = mockApi([
      { status: 200, body: detail() },
      { status: 200, body: { items: [template] } },
      { status: 200, body: applied },
    ]);
    renderApp('/projects/p1');
    await user.click(await screen.findByRole('button', { name: 'Stage templates' }));
    expect(await screen.findByText('Slab (2) → Frame (0)')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add these stages' }));
    expect(await screen.findByRole('checkbox', { name: 'Formwork' })).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ templateId: 'tpl1' });
  });
});

describe('Specification templates', () => {
  const item = { id: 'i1', side: 'interior', category: 'Flooring', description: 'Engineered oak', sortOrder: 1 };
  const template = { id: 'sp1', name: 'Standard finish', items: [item, { ...item, id: 'i2', category: 'Kitchen', description: 'Stone benchtop' }] };
  const specs = (items) => ({ dimensions: noDims, items, canEdit: true });

  it('adds the items of a saved template', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockApi([
      { status: 200, body: detail() },
      { status: 200, body: specs([]) },
      { status: 200, body: { items: [template] } },
      { status: 200, body: { ...specs([item]), added: 2 } },
    ]);
    renderApp('/projects/p1?tab=specs');
    await user.click(await screen.findByRole('button', { name: 'Specification templates' }));
    expect(await screen.findByText('2 items: Flooring, Kitchen')).toBeInTheDocument();
    expect(screen.queryByLabelText('Template name')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add these items' }));
    expect(await screen.findByText('Engineered oak')).toBeInTheDocument();
    expect(fetchMock.mock.calls[3][0]).toContain('/projects/p1/apply-spec-template');
    expect(JSON.parse(fetchMock.mock.calls[3][1].body)).toEqual({ templateId: 'sp1' });
  });

  it('saves this project as a template, and asks before deleting one', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const older = { id: 'sp0', name: 'Basic finish', items: [item] };
    const fetchMock = mockApi([
      { status: 200, body: detail() },
      { status: 200, body: specs([item]) },
      { status: 200, body: { items: [older] } },
      { status: 201, body: { items: [older, template] } },
      { status: 200, body: { items: [] } },
    ]);
    renderApp('/projects/p1?tab=specs');
    await user.click(await screen.findByRole('button', { name: 'Specification templates' }));
    await user.type(await screen.findByLabelText('Template name'), 'Standard finish');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.click(await screen.findByRole('button', { name: 'Delete template' }));
    expect(fetchMock).toHaveBeenCalledTimes(4);
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }));
    expect(await screen.findByText(/No templates yet/)).toBeInTheDocument();
    expect(fetchMock.mock.calls[4][0]).toContain('/spec-templates/sp1');
  });
});
