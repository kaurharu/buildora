import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockRoutes, sentBody, signInAs } from '../../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const person = (role, extra) => ({ id: 'u1', email: 'x@example.com', fullName: 'Alex Tran', role, tenant, mustChangePassword: false, ...extra });
const count = { items: [], unread: 0, count: 0 };
const base = { 'GET /notifications/count': count, 'GET /notifications': count, 'GET /messages/unread': count, 'GET /me/workspaces': { items: [] } };
const settings = {
  business: { businessName: 'Harbour Build Co', abn: '51824753556', suburb: 'Ipswich', state: 'QLD' },
  trades: [{ id: 'a', name: 'Builder', chosen: true }, { id: 'b', name: 'Painter', chosen: false }],
  health: { greenGap: 5, yellowGap: 15 },
};
const templates = { 'GET /stage-templates': { items: [{ id: 's1', name: 'New house', stages: [{ name: 'Slab', jobs: [] }, { name: 'Frame', jobs: [] }] }] }, 'GET /spec-templates': { items: [] } };

describe('Settings', () => {
  it('lets the owner change trades and colours, delete a template and see the plan', async () => {
    const user = userEvent.setup();
    signInAs(person('owner'));
    const plan = { name: 'Small team', description: null, monthPrice: '49.00', paidUntil: '2026-12-01', payment: 'overdue' };
    const fetchMock = mockRoutes({ ...base, ...templates, 'GET /settings': { ...settings, plan }, 'PUT /settings/trades': { ...settings, plan }, 'PUT /settings/health': { ...settings, plan }, 'DELETE /stage-templates/s1': { items: [] } });
    renderApp('/settings');
    await user.click(await screen.findByLabelText('Painter'));
    await user.click(screen.getByRole('button', { name: 'Save trades' }));
    expect(sentBody(fetchMock, 'PUT', 'trades')).toEqual({ tradeIds: ['a', 'b'] });
    const green = screen.getByLabelText('On track (green) up to');
    await user.clear(green);
    await user.type(green, '8');
    await user.click(screen.getByRole('button', { name: 'Save colours' }));
    expect(sentBody(fetchMock, 'PUT', 'health')).toEqual({ greenGap: '8', yellowGap: '15' });
    expect(screen.getByText('Slab → Frame')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete New house' }));
    await user.click(screen.getByRole('button', { name: 'Yes, delete New house' }));
    expect(await screen.findByText('None yet. Open a project with stages and save them as a template there.')).toBeInTheDocument();
    expect(screen.getByText(/Payment overdue since/)).toBeInTheDocument();
  });

  it('hides roles and the plan from the Office Admin', async () => {
    signInAs(person('office_admin'));
    mockRoutes({ ...base, ...templates, 'GET /settings': settings });
    renderApp('/settings');
    expect(await screen.findByText('Only the owner can change these details.')).toBeInTheDocument();
    expect(screen.queryByText('Your Buildora plan')).not.toBeInTheDocument();
    expect(screen.queryByText('Who sees what')).not.toBeInTheDocument();
  });
});

describe('Download your data', () => {
  it('asks for the password first, then downloads the files of a project', async () => {
    const user = userEvent.setup();
    signInAs(person('owner'));
    URL.createObjectURL = () => 'blob:x';
    const fetchMock = mockRoutes({ ...base, 'GET /export': { groups: [{ projectId: 'p1', name: 'Wharf St', files: 2, bytes: 3 * 1024 * 1024 }] }, 'POST /export/files': {} });
    renderApp('/settings/export');
    expect(await screen.findByText('2 files, 3.0 MB')).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Download the files of Wharf St' });
    await user.click(button);
    expect(screen.getByText('Enter your password first')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Your password'), 'Password123');
    await user.click(button);
    expect(await screen.findByText('Download finished')).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST')).toEqual({ password: 'Password123', projectId: 'p1' });
  });
});

describe('My documents', () => {
  it('shows a worker their documents and adds one', async () => {
    const user = userEvent.setup();
    signInAs(person('employee', { employeeType: 'tfn' }));
    const doc = { id: 'd1', title: 'Employment contract', category: 'contract', createdAt: '2026-12-01T00:00:00Z', uploadedByName: 'Mia Office', canDelete: false, url: 'https://files.test/1' };
    const mine = { ...doc, id: 'd2', title: 'First aid course', category: 'certificate', canDelete: true };
    const routes = { ...base, 'GET /person-documents': { items: [doc] }, 'POST /person-documents': { status: 201, id: 'd2', upload: { url: 'https://files.test/api/v1/put', contentType: 'application/pdf' } },
      'PUT /put': {}, 'POST /person-documents/d2/confirm': { items: [mine, doc] } };
    const fetchMock = mockRoutes(routes);
    renderApp('/my-documents');
    expect(await screen.findByRole('link', { name: 'Employment contract' })).toHaveAttribute('href', 'https://files.test/1');
    expect(screen.queryByRole('button', { name: /Delete/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'My payslips' }).length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: '+ Add a document' }));
    await user.type(screen.getByLabelText('Name'), 'First aid course');
    await user.selectOptions(screen.getByLabelText('What is it?'), 'certificate');
    await user.click(screen.getByRole('button', { name: 'Add document' }));
    expect(screen.getByText('Choose a file')).toBeInTheDocument();
    await user.upload(screen.getByLabelText('File'), new File(['x'], 'aid.pdf', { type: 'application/pdf' }));
    await user.click(screen.getByRole('button', { name: 'Add document' }));
    expect(await screen.findByRole('button', { name: 'Delete First aid course' })).toBeInTheDocument();
    const start = fetchMock.mock.calls.find(([url, o]) => o?.method === 'POST' && url.endsWith('/person-documents'));
    expect(JSON.parse(start[1].body)).toMatchObject({ title: 'First aid course', category: 'certificate', fileName: 'aid.pdf' });
  });
});

describe('Plans and platform audit', () => {
  const admin = { id: 'a1', email: 'a@example.com', fullName: 'Harper Admin', role: 'platform_admin', tenant: null, mustChangePassword: false };
  it('adds a plan', async () => {
    const user = userEvent.setup();
    signInAs(admin);
    const fetchMock = mockRoutes({ ...base, 'GET /admin/plans': { items: [] }, 'POST /admin/plans': { status: 201, items: [{ id: 'p1', name: 'Small team', monthPrice: '49.00', description: null, status: 'active', tenantCount: 0 }] } });
    renderApp('/admin/plans');
    await user.type(await screen.findByLabelText('Name'), 'Small team');
    await user.type(screen.getByLabelText('Price a month'), '49');
    await user.click(screen.getByRole('button', { name: 'Add plan' }));
    expect(await screen.findByText('Small team · $49.00 a month')).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST')).toEqual({ name: 'Small team', monthPrice: '49', description: '' });
  });

  it('shows the log of the platform', async () => {
    signInAs(admin);
    const fetchMock = mockRoutes({ ...base, 'GET /admin/audit': { items: [{ id: 1, action: 'update', entityType: 'tenant', summary: 'Suspended Harbour Build Co', actorName: 'Harper Admin', before: null, after: null, createdAt: '2026-12-01T00:00:00Z' }], nextBefore: null } });
    renderApp('/admin/audit');
    expect(await screen.findByText(/Suspended Harbour Build Co/)).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => url.includes('/admin/audit'))).toBe(true);
  });
});
