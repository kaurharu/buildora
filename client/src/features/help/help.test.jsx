// The Help page: everybody sees only the guides of their own role
import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockRoutes, renderApp, signInAs } from '../../test-utils.jsx';
import { GROUPS, GUIDES, guidesFor } from './guides.js';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const person = (role, extra) => ({ id: 'u1', email: 'alex@example.com', fullName: 'Alex Tran', role, tenant, mustChangePassword: false, ...extra });
const titles = (user) => guidesFor(user).map((g) => g.title);
const PEOPLE = [person('owner'), person('office_admin'), person('supervisor'), person('employee', { employeeType: 'tfn' }), person('employee', { employeeType: 'abn' }), person('client'), person('platform_admin', { tenant: null })];

describe('Help guides', () => {
  it('are complete, and each opens a screen that the role may use', () => {
    const app = readFileSync('src/App.jsx', 'utf8');
    const lists = Object.fromEntries([...app.matchAll(/^const ([A-Z_]+) = (\[[^\]]+\]);/gm)].map((m) => [m[1], m[2]]));
    for (const user of PEOPLE) {
      const guides = guidesFor(user);
      expect(guides.length).toBeGreaterThan(8);
      expect(new Set(guides.map((g) => g.title)).size, user.role).toBe(guides.length);
      for (const g of guides) {
        expect(GROUPS, g.title).toHaveProperty(g.group);
        expect(g.example, g.title).toBeTruthy();
        if (!g.screen) continue;
        const line = app.split('\n').find((l) => l.includes(`<Route path="${g.screen[0]}"`));
        expect(line, g.title).toBeTruthy();
        const roles = line.match(/only\((\[.*?\]|[A-Z_]+),/)?.[1].replace(/[A-Z_]{4,}/g, (name) => lists[name]);
        if (roles) expect(roles, `${g.title} for ${user.role}`).toContain(`'${user.role}'`);
      }
    }
    for (const text of GUIDES.flatMap((g) => [...g.steps, g.example, g.tip ?? ''])) expect(text.split('*').length % 2, text).toBe(1);
  });

  it('follow what the employer ticked', () => {
    const admin = titles(person('office_admin', { permissions: ['quotes'] }));
    expect(admin).toContain('Make and send a quote');
    expect(admin).toContain('Something is missing in my menu');
    expect(admin).not.toContain('Do the payroll');
    const supervisor = (orderProjectIds) => titles(person('supervisor', { permissions: ['stages'], orderProjectIds }));
    expect(supervisor([])).not.toContain('Order material by email');
    expect(supervisor(['p1'])).toContain('Order material by email');
  });
});

describe('Help page', () => {
  it('takes a client from a topic to the screen, and shows nothing of the staff', async () => {
    const user = userEvent.setup();
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    signInAs(person('client'));
    mockRoutes({ 'GET /help/manual': { manual: null }, 'GET /quotes': { items: [] }, 'GET /client-quotes': { items: [] } });
    renderApp('/help');
    const topics = within(await screen.findByRole('navigation', { name: 'Help topics' }));
    expect(topics.getAllByRole('button')).toHaveLength(3);
    await user.click(topics.getByRole('button', { name: /My project/ }));
    expect(scroll).toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'My project' })).toHaveFocus();
    expect(screen.queryByText('Do the payroll')).not.toBeInTheDocument();
    await user.click(screen.getByText('Accept or decline a quote'));
    await user.click(screen.getByRole('link', { name: 'Open Quotes' }));
    expect(await screen.findByRole('heading', { name: 'Quotes' })).toBeInTheDocument();
  });

  it('can be searched', async () => {
    const user = userEvent.setup();
    signInAs(person('owner'));
    mockRoutes({ 'GET /help/manual': { manual: null } });
    renderApp('/help');
    await user.type(await screen.findByLabelText('Search the help'), 'retention tiling');
    expect(screen.getByText('Give a subcontractor a job')).toBeInTheDocument();
    expect(screen.queryByText('Make a brochure')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Search the help'), ' zebra');
    expect(screen.getByText(/No guide found/)).toBeInTheDocument();
  });
});
