import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, signInAs } from '../../test-utils.jsx';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const projects = { items: [{ id: 'p1', name: '12 Banksia St' }, { id: 'p2', name: '18 Wattle St' }] };
const codes = { items: [
  { id: 'c1', code: '01', name: 'Site works', status: 'active' },
  { id: 'c2', code: '02', name: 'Slab', status: 'active' },
  { id: 'c9', code: '09', name: 'Old code', status: 'archived' },
] };
const banksia = { id: 'p1', name: '12 Banksia St', status: 'in_progress' };
const budget = {
  targetAmount: '1000.00', contractPrice: '1500.00', contingencyPct: 5, contingencyAmount: '50.00', expectedProfit: '450.00',
  splitAmount: '400.00', unsplitAmount: '600.00', lines: [{ costCodeId: 'c1', code: '01', name: 'Site works', targetAmount: '400.00' }],
};

// Answers by address, because two screens load several things at the same time
function mockRoutes(routes) {
  const fetchMock = vi.fn(async (url, { method = 'GET' } = {}) => {
    const { status = 200, ...body } = routes[`${method} ${String(url).split('/api/v1')[1]}`];
    return { ok: status < 400, status, json: async () => body };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('Budgets', () => {
  it('shows one project at a time, and offers to set a missing budget', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    mockRoutes({
      'GET /projects': projects,
      'GET /projects/p1/budget': { project: banksia, budget },
      'GET /projects/p2/budget': { project: { id: 'p2', name: '18 Wattle St', status: 'planned' }, budget: null },
    });
    renderApp('/budgets?project=p1');
    expect(await screen.findByText('$450.00')).toBeInTheDocument();
    expect(screen.getByText('Expected profit')).toBeInTheDocument();
    expect(screen.getByText('$600.00')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Project'), 'p2');
    expect(await screen.findByRole('link', { name: 'Set budget' })).toHaveAttribute('href', '/projects/p2/budget/edit');
  });

  it('counts down what is left to split, then saves', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    const fetchMock = mockRoutes({
      'GET /projects/p1/budget': { project: banksia, budget: null }, 'GET /cost-codes': codes,
      'PUT /projects/p1/budget': { project: banksia, budget }, 'GET /projects': projects,
    });
    renderApp('/projects/p1/budget/edit');
    await user.type(await screen.findByLabelText('Target budget'), '1,000');
    await user.type(screen.getByLabelText('01 Site works'), '400.10');
    expect(screen.getByText('$599.90 left to split')).toBeInTheDocument();
    await user.type(screen.getByLabelText('02 Slab'), '700');
    expect(screen.getByText('$100.10 over the target')).toBeInTheDocument();
    expect(screen.queryByLabelText('09 Old code')).not.toBeInTheDocument();
    await user.clear(screen.getByLabelText('02 Slab'));
    await user.click(screen.getByRole('button', { name: 'Save budget' }));
    expect(await screen.findByRole('heading', { name: 'Budgets' })).toBeInTheDocument();
    const sent = fetchMock.mock.calls.find(([, o]) => o?.method === 'PUT')[1].body;
    expect(JSON.parse(sent)).toEqual({ targetAmount: '1,000', contractPrice: '', contingencyPct: '5', lines: [{ costCodeId: 'c1', targetAmount: '400.10' }] });
  });

  it('shows a wrong amount on its own cost code', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    mockRoutes({
      'GET /projects/p1/budget': { project: banksia, budget: null }, 'GET /cost-codes': codes,
      'PUT /projects/p1/budget': { status: 400, error: { code: 'VALIDATION_ERROR', message: 'Please check the highlighted fields.', fields: { 'lines.0.targetAmount': 'Enter a price such as 7.80' } } },
    });
    renderApp('/projects/p1/budget/edit');
    await user.type(await screen.findByLabelText('02 Slab'), 'abc');
    await user.click(screen.getByRole('button', { name: 'Save budget' }));
    expect(await screen.findByText('Enter a price such as 7.80')).toBeInTheDocument();
    expect(screen.getByLabelText('02 Slab')).toHaveAttribute('aria-invalid', 'true');
  });
});
