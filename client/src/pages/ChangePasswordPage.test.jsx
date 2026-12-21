import { describe, it, expect } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi } from '../test-utils.jsx';

const employee = {
  id: 'u2', email: 'sam@example.com', fullName: 'Sam Lee', role: 'employee',
  tenant: { id: 't1', businessName: 'Harbour Build' }, mustChangePassword: true,
};

function signInAs(user) {
  localStorage.setItem('buildora.token', 'abc');
  localStorage.setItem('buildora.user', JSON.stringify(user));
}

describe('Set your password page', () => {
  it('keeps a user who must change their password on this page', () => {
    signInAs(employee);
    renderApp('/');
    expect(screen.getByText(/Welcome, Sam/)).toBeInTheDocument();
  });

  it('ticks each password rule as it is met', async () => {
    const user = userEvent.setup();
    signInAs(employee);
    renderApp('/change-password');
    await user.type(screen.getByLabelText('New password'), 'abcdefgh');
    const rules = within(screen.getByTestId('password-rules'));
    expect(rules.getByText(/At least 8 characters/).closest('li')).toHaveClass('is-met');
    expect(rules.getByText(/At least one number/).closest('li')).not.toHaveClass('is-met');
  });

  it('saves the new password and opens the home screen', async () => {
    const user = userEvent.setup();
    signInAs(employee);
    mockApi([
      { status: 200, body: { token: 'new-token' } },
      { status: 200, body: { user: { ...employee, mustChangePassword: false } } },
    ]);
    renderApp('/change-password');
    await user.type(screen.getByLabelText('New password'), 'MyNewPass2027');
    await user.type(screen.getByLabelText('Confirm new password'), 'MyNewPass2027');
    await user.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(await screen.findByTestId('home-role')).toHaveTextContent('Employee');
    expect(localStorage.getItem('buildora.token')).toBe('new-token');
  });

  it('says so when the two passwords do not match', async () => {
    const user = userEvent.setup();
    signInAs(employee);
    renderApp('/change-password');
    await user.type(screen.getByLabelText('New password'), 'MyNewPass2027');
    await user.type(screen.getByLabelText('Confirm new password'), 'MyNewPass2028');
    await user.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(screen.getByRole('alert')).toHaveTextContent('The two passwords do not match.');
  });
});
