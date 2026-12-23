// What an Admin or a supervisor sees when the employer ticked only some things
import { describe, it, expect } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ADMIN_AREAS, SUPERVISOR_AREAS } from '../../../server/src/lib/access.js';
import { mockRoutes, renderApp, sentBody, signInAs } from '../test-utils.jsx';
import { mayOpen, ticksFor } from './access.js';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const base = { id: 'p1', email: 'priya@example.com', fullName: 'Priya Shah', tenant, mustChangePassword: false };
const admin = (permissions) => ({ ...base, role: 'office_admin', permissions, orderProjectIds: [] });
const supervisor = (permissions, orderProjectIds = []) => ({ ...base, role: 'supervisor', permissions, orderProjectIds });
const owner = { ...base, id: 'o1', fullName: 'Alex Tran', role: 'owner' };
const menu = () => within(screen.getAllByRole('navigation', { name: 'Main menu' })[0]);
const nothing = { counts: { red: 0, yellow: 0, green: 0 }, projects: [] };

describe('Ticks', () => {
  it('are the same on the screen and on the server', () => {
    const keys = (role) => ticksFor(role).flatMap((g) => g.items.map((i) => i.key)).sort();
    expect(keys('office_admin')).toEqual([...ADMIN_AREAS].sort());
    expect(keys('supervisor')).toEqual([...SUPERVISOR_AREAS].sort());
  });

  it('decide which addresses open', () => {
    const open = (user, ...paths) => paths.map((p) => mayOpen(user, p));
    expect(open(admin(['clients']), '/clients', '/clients/c1', '/quotes', '/projects/p1', '/profile', '/')).toEqual([true, true, false, false, true, true]);
    expect(open(admin(['stages']), '/stages', '/projects/p1', '/projects/p1/timeline', '/projects/new', '/projects')).toEqual([true, true, true, false, false]);
    expect(open(admin(['map']), '/projects/map', '/projects')).toEqual([true, false]);
    expect(open(admin(['email']), '/settings/email', '/settings')).toEqual([true, false]);
    expect(open(supervisor(['stages']), '/stages', '/diary', '/orders', '/deliveries', '/clock', '/swms')).toEqual([true, false, false, false, true, true]);
    expect(open(supervisor([], ['p1']), '/orders/o1', '/settings/email', '/deliveries')).toEqual([true, true, true]);
    expect(open(owner, '/quotes')).toEqual([true]);
  });

  it('shape the menu and stop a typed address', async () => {
    signInAs(admin(['clients', 'quotes']));
    mockRoutes({ 'GET /dashboard': nothing });
    renderApp('/orders');
    expect(await screen.findByRole('heading', { name: 'Not opened for you' })).toBeInTheDocument();
    expect(menu().getByRole('link', { name: 'Clients' })).toBeInTheDocument();
    expect(menu().queryByRole('link', { name: 'Orders' })).not.toBeInTheDocument();
  });

  it('tells an Admin without any tick what to do', async () => {
    signInAs(admin([]));
    mockRoutes({ 'GET /dashboard': nothing });
    renderApp('/');
    expect(await screen.findByText('Your employer has not chosen your access yet')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '+ New project' })).not.toBeInTheDocument();
  });

  it('follow a change by the employer when the app opens', async () => {
    signInAs(admin(['clients']));
    mockRoutes({ 'GET /dashboard': nothing, 'GET /auth/me': { user: admin(['suppliers']) } });
    renderApp('/');
    expect(await menu().findByRole('link', { name: 'Suppliers' })).toBeInTheDocument();
    expect(menu().queryByRole('link', { name: 'Clients' })).not.toBeInTheDocument();
  });
});

describe('The employer ticks', () => {
  it('while adding an Admin', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({ 'POST /users': { status: 201, user: { ...base, role: 'office_admin' }, invitation: { subject: 's', message: 'm', email: 'e', phone: null } } });
    renderApp('/users/new');
    await user.type(await screen.findByLabelText('Full name'), 'Priya Shah');
    await user.type(screen.getByLabelText('Email'), 'priya@example.com');
    await user.click(screen.getByRole('radio', { name: 'Office Admin' }));
    expect(screen.getByRole('checkbox', { name: 'Clients' })).not.toBeChecked();
    await user.click(screen.getByRole('checkbox', { name: 'Clients' }));
    await user.click(screen.getByRole('checkbox', { name: 'Stages' }));
    await user.click(screen.getByRole('button', { name: 'Create login' }));
    await screen.findByText('User added');
    expect(sentBody(fetchMock, 'POST')).toMatchObject({ role: 'office_admin', areas: ['clients', 'stages'] });
  });

  it('what a supervisor opens, with orders for each project', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const person = { ...base, role: 'supervisor', status: 'active', areas: ['stages', 'diary'], projects: [{ id: 'p1', name: 'Wattle St', canSeeOrders: false }, { id: 'p2', name: 'Gum Rd', canSeeOrders: true }] };
    const fetchMock = mockRoutes({
      'GET /users/p1': { user: person }, 'GET /users/p1/emergency-contacts': { items: [] },
      'PUT /users/p1/access': { user: { ...person, areas: ['stages'] } },
    });
    renderApp('/users/p1');
    await user.click(await screen.findByRole('checkbox', { name: 'Site Diary' }));
    await user.click(screen.getByRole('checkbox', { name: 'Wattle St' }));
    await user.click(screen.getByRole('checkbox', { name: 'Gum Rd' }));
    await user.click(screen.getByRole('button', { name: 'Save access' }));
    expect(await screen.findByText('Access saved')).toBeInTheDocument();
    expect(sentBody(fetchMock, 'PUT')).toEqual({ areas: ['stages'], orderProjectIds: ['p1'] });
  });
});
