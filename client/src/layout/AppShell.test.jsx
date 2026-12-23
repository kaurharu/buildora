import { describe, it, expect } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, signInAs } from '../test-utils.jsx';
import { MENUS } from '../config/menus.js';

const base = { id: 'u1', email: 'a@example.com', fullName: 'Alex Tran', mustChangePassword: false };
const tenant = { id: 't1', businessName: 'Harbour Build Co' };

const sidebar = () => within(screen.getAllByRole('navigation', { name: 'Main menu' })[0]);

describe('Role menus (FR-NAV-01 to 06)', () => {
  it('shows the owner every contractor feature, with Preview badges on unbuilt ones', () => {
    signInAs({ ...base, role: 'owner', tenant });
    renderApp('/');
    const menu = sidebar();
    for (const label of ['Dashboard', 'Projects', 'Clients', 'Users (Staff)', 'Payroll', 'Orders', 'WHS', 'Invoices', 'Settings']) {
      expect(menu.getByRole('link', { name: new RegExp(label.replace(/[()]/g, '.')) })).toBeInTheDocument();
    }
    expect(menu.getByRole('link', { name: /Marketing.*Preview.*S7/ })).toBeInTheDocument();
    expect(menu.getByRole('link', { name: /^Projects$/ })).toBeInTheDocument();
  });

  it('gives each role its own menu', () => {
    signInAs({ ...base, role: 'client', tenant });
    renderApp('/');
    const menu = sidebar();
    expect(menu.getByRole('link', { name: 'My Project' })).toBeInTheDocument();
    expect(menu.queryByRole('link', { name: /Payroll/ })).not.toBeInTheDocument();
  });

  it('gives ABN employees My Invoices and TFN employees Payslips', () => {
    signInAs({ ...base, role: 'employee', employeeType: 'abn', tenant });
    renderApp('/');
    expect(sidebar().getByRole('link', { name: /My Invoices/ })).toBeInTheDocument();
    expect(sidebar().queryByRole('link', { name: /Payslips/ })).not.toBeInTheDocument();
  });

  it('lists every menu item only once per role', () => {
    for (const groups of Object.values(MENUS)) {
      const paths = groups.flatMap((g) => g.items.map((i) => i.path));
      expect(new Set(paths).size).toBe(paths.length);
    }
  });

  it('opens the full menu from the Menu tab', async () => {
    const user = userEvent.setup();
    signInAs({ ...base, role: 'supervisor', tenant });
    renderApp('/');
    await user.click(screen.getByRole('button', { name: 'Menu' }));
    const drawer = within(screen.getByRole('dialog', { name: 'Menu' }));
    expect(drawer.getByText('Site Supervisor')).toBeInTheDocument();
    expect(drawer.getByRole('link', { name: /Toolbox Talks/ })).toBeInTheDocument();
  });
});

describe('Preview screens (FR-NAV-03 to 05)', () => {
  it('shows sample data and says actions come later', async () => {
    const user = userEvent.setup();
    signInAs({ ...base, role: 'owner', tenant });
    renderApp('/p/marketing');
    expect(screen.getByRole('heading', { name: 'Marketing' })).toBeInTheDocument();
    expect(screen.getByText(/arrives in/)).toHaveTextContent('Stage 7');
    await user.click(screen.getByRole('button', { name: '+ Add new' }));
    expect(screen.getByText('Available in a later version')).toBeInTheDocument();
  });

  it('refuses a preview screen that is not in the role menu', () => {
    signInAs({ ...base, role: 'client', tenant });
    renderApp('/p/payroll');
    expect(screen.getByRole('heading', { name: 'Not available for your role' })).toBeInTheDocument();
  });

  it('refuses working screens of other roles', () => {
    signInAs({ ...base, role: 'employee', employeeType: 'tfn', tenant });
    renderApp('/users');
    expect(screen.getByRole('heading', { name: 'Not available for your role' })).toBeInTheDocument();
  });
});
