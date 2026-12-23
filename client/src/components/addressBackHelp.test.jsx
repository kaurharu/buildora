// Address suggestions, the back arrow, Help and the profile picture
import { describe, it, expect, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockRoutes, renderApp, sentBody, signInAs } from '../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co', logoId: null };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false, avatarId: null };
const platformAdmin = { id: 'a1', email: 'admin@example.com', fullName: 'Sam Admin', role: 'platform_admin', tenant: null, mustChangePassword: false };
const wattle = { label: '12 Wattle Street, Raceview QLD 4305', street: '12 Wattle Street', suburb: 'Raceview', state: 'QLD', postcode: '4305', latitude: -27.61, longitude: 152.76, exact: true };

describe('Address suggestions', () => {
  it('fill the address fields and the map pin of a project', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({ 'GET /addresses': { items: [wattle] }, 'GET /clients': { items: [] }, 'GET /stage-templates': { items: [], builtIn: [] }, 'GET /users': { items: [] }, 'POST /projects': { status: 400, error: { message: 'Stop here' } } });
    renderApp('/projects/new');
    const street = await screen.findByLabelText(/^Street/);
    await user.type(street, '12 watt');
    await user.click(await screen.findByRole('option', { name: wattle.label }));
    expect(street).toHaveValue('12 Wattle Street');
    expect(screen.getByLabelText(/^Suburb/)).toHaveValue('Raceview');
    expect(screen.getByLabelText(/^State/)).toHaveValue('QLD');
    expect(screen.getByLabelText(/^Postcode/)).toHaveValue('4305');
    expect(screen.getByText(/Pin set at -27.61000, 152.76000/)).toBeInTheDocument();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('/addresses'))).toHaveLength(1);
  });

  it('work with the keyboard, and never stand in the way of typing by hand', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    let down = false;
    const fetchMock = mockRoutes({
      'GET /addresses': () => (down ? { status: 503, error: { code: 'ADDRESS_SEARCH_DOWN', message: 'x' } } : { items: [wattle] }),
      'POST /clients': { status: 400, error: { message: 'Stop here' } },
    });
    renderApp('/clients/new');
    const box = await screen.findByLabelText(/^Postal address/);
    await user.type(box, '12 watt');
    await screen.findByRole('option');
    await user.keyboard('{ArrowDown}{Enter}');
    expect(box).toHaveValue(wattle.label);
    await user.clear(box);
    await user.type(box, 'PO Box 12');
    await user.click(await screen.findByRole('button', { name: 'Not here? Type it by hand' }));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    down = true;
    await user.type(box, ', Ipswich');
    expect(await screen.findByText(/Suggestions are not available right now/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Create client login' }));
    await screen.findByText('Stop here');
    expect(sentBody(fetchMock, 'POST').postalAddress).toBe('PO Box 12, Ipswich');
  });
});

describe('Back arrow', () => {
  it('is on every screen except Home', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    mockRoutes({ 'GET /users': { items: [] }, 'GET /users/invitations': { items: [] }, 'GET /dashboard': { counts: { red: 0, yellow: 0, green: 0 }, projects: [] } });
    renderApp('/users');
    await user.click(await screen.findByRole('button', { name: 'Back' }));
    expect(await screen.findByRole('heading', { name: 'Welcome, Alex' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
  });
});

describe('Help', () => {
  it('is in the menu, with the designer below Log out', async () => {
    signInAs({ ...owner, role: 'employee', employeeType: 'tfn' });
    mockRoutes({ 'GET /help/manual': { manual: null } });
    renderApp('/help');
    expect(await screen.findByRole('heading', { name: 'Help for employees' })).toBeInTheDocument();
    const menu = within(screen.getAllByRole('navigation', { name: 'Main menu' })[0]);
    expect(menu.getByRole('link', { name: 'Help' })).toHaveAttribute('href', '/help');
    expect(menu.getByText('Designed by Harinder Kaur')).toBeInTheDocument();
    expect(screen.queryByText('Choose a PDF')).not.toBeInTheDocument();
  });

  it('gets its manual from the Platform Admin', async () => {
    const user = userEvent.setup();
    signInAs(platformAdmin);
    const manual = { fileName: 'manual.pdf', sizeBytes: 5, uploadedAt: '2026-12-23T00:00:00Z', url: 'https://files.example.com/manual.pdf' };
    mockRoutes({
      'GET /help/manual': { manual: null },
      'POST /help/manual': { status: 201, fileId: 'f1', upload: { url: 'https://files.example.com/api/v1/put' } },
      'PUT /put': {}, 'POST /help/manual/f1/confirm': { manual },
    });
    renderApp('/help');
    await user.upload(await screen.findByLabelText('Choose a PDF'), new File(['%PDF'], 'manual.pdf', { type: 'application/pdf' }));
    expect(await screen.findByRole('link', { name: 'Open the manual' })).toHaveAttribute('href', manual.url);
  });
});

describe('Profile picture', () => {
  it('is separate from the logo of the business', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({
      'GET /me/profile': { profile: { fullName: 'Alex Tran', email: owner.email } },
      'POST /me/avatar': { status: 201, fileId: 'f1', upload: { url: 'https://files.example.com/api/v1/put' } },
      'PUT /put': {}, 'POST /me/avatar/f1/confirm': { avatarId: 'f1', url: 'https://files.example.com/me.png' },
      'GET /me/avatar': { avatarId: 'f1', url: 'https://files.example.com/me.png' },
    });
    renderApp('/profile');
    expect(await screen.findByText('Add your business logo')).toBeInTheDocument();
    await user.upload(screen.getByLabelText('Add a profile picture'), new File(['x'], 'me.png', { type: 'image/png' }));
    expect(await screen.findByText('Change profile picture')).toBeInTheDocument();
    await vi.waitFor(() => expect(document.querySelector('.profile-head img')).toHaveAttribute('src', 'https://files.example.com/me.png'));
    expect(screen.getByText('Add your business logo')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/me/logo'))).toBe(false);
  });
});
