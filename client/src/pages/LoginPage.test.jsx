import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi } from '../test-utils.jsx';

const owner = {
  id: 'u1', email: 'alex@example.com', fullName: 'Alex Morgan', role: 'owner',
  tenant: { id: 't1', businessName: 'Harbour Build' }, mustChangePassword: false,
};

describe('Login page', () => {
  it('sends a signed-out visitor to the login page', () => {
    renderApp('/');
    expect(screen.getByRole('heading', { name: 'Buildora' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Employer' })).toHaveAttribute('aria-checked', 'true');
  });

  it('changes the button text when another category is chosen', async () => {
    const user = userEvent.setup();
    renderApp('/login');
    await user.click(screen.getByRole('radio', { name: 'Client' }));
    expect(screen.getByRole('button', { name: 'Sign in as client' })).toBeInTheDocument();
  });

  it('shows the same friendly message when the login is wrong', async () => {
    const user = userEvent.setup();
    mockApi([{ status: 401, body: { error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect' } } }]);
    renderApp('/login');
    await user.type(screen.getByLabelText('Email'), 'alex@example.com');
    await user.type(screen.getByLabelText('Password'), 'Wrong1234');
    await user.click(screen.getByRole('button', { name: 'Sign in as employer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.');
  });

  it('sends the chosen category and opens the home screen after login', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi([{ status: 200, body: { token: 'abc', user: owner } }]);
    renderApp('/login');
    await user.type(screen.getByLabelText('Email'), 'alex@example.com');
    await user.type(screen.getByLabelText('Password'), 'Password123');
    await user.click(screen.getByRole('button', { name: 'Sign in as employer' }));

    expect(await screen.findByRole('heading', { name: 'Welcome, Alex' })).toBeInTheDocument();
    expect(screen.getByTestId('home-role')).toHaveTextContent('Builder / Contractor Owner');
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(sent).toEqual({ email: 'alex@example.com', password: 'Password123', category: 'employer' });
  });

  it('opens Set your password first when the starting password must be changed', async () => {
    const user = userEvent.setup();
    mockApi([{ status: 200, body: { token: 'abc', user: { ...owner, mustChangePassword: true } } }]);
    renderApp('/login');
    await user.type(screen.getByLabelText('Email'), 'alex@example.com');
    await user.type(screen.getByLabelText('Password'), 'Temp12345abc');
    await user.click(screen.getByRole('button', { name: 'Sign in as employer' }));
    expect(await screen.findByText(/Choose your own password before you continue/)).toBeInTheDocument();
  });
});

describe('Admin login page', () => {
  it('has no category choice', () => {
    renderApp('/admin-login');
    expect(screen.getByText('Platform administration')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });
});
