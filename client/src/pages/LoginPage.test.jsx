import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs } from '../test-utils.jsx';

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
    await user.click(screen.getByRole('radio', { name: 'Admin' }));
    expect(screen.getByRole('button', { name: 'Sign in as admin' })).toBeInTheDocument();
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

const client = { id: 'c1', email: 'nina@example.com', fullName: 'Nina Kaur', role: 'client', tenant: owner.tenant, mustChangePassword: false };

describe('Two sign-in pages', () => {
  it('has Employer, Employee and Admin on the team page, with a link for clients', () => {
    renderApp('/login');
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['Employer', 'Employee', 'Admin']);
    expect(screen.getByRole('link', { name: 'Open the client page' })).toHaveAttribute('href', '/client-login');
    expect(screen.getByText('Forgot your password?')).toBeInTheDocument();
    expect(screen.getByText('Designed by Harinder Kaur')).toBeInTheDocument();
  });

  it('gives clients a page of their own, and asks for the starting password when they have a login already', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi([
      { status: 403, body: { error: { code: 'CLIENT_CODE_REQUIRED', message: 'Type the starting password' } } },
      { status: 400, body: { error: { code: 'VALIDATION', message: 'Check', fields: { code: 'This is not the starting password from your invitation' } } } },
      { status: 200, body: { token: 'abc', user: client } },
    ]);
    renderApp('/client-login');
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.getByText('Designed by Harinder Kaur')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Email'), 'nina@example.com');
    await user.type(screen.getByLabelText('Password'), 'MyOwn1234');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    const code = await screen.findByLabelText('Starting password from your invitation');
    await user.type(code, 'wrong');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('This is not the starting password from your invitation')).toBeInTheDocument();
    await user.clear(code);
    await user.type(code, 'Kq7mPz2xWr4N');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByTestId('home-role')).toHaveTextContent('Client');
    expect(fetchMock.mock.calls[2][0]).toContain('/auth/client/login');
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ email: 'nina@example.com', password: 'MyOwn1234', code: 'Kq7mPz2xWr4N' });
  });

  it('lets someone who is signed in for the team still open the client page', () => {
    signInAs(owner);
    renderApp('/client-login');
    expect(screen.getByText(/Client portal/)).toBeInTheDocument();
  });

  it('brings a client back to the client page after logging out', async () => {
    const user = userEvent.setup();
    localStorage.setItem('buildora.door', 'client');
    signInAs(client);
    renderApp('/');
    await user.click(screen.getByRole('button', { name: 'Log out' }));
    expect(await screen.findByText(/Client portal/)).toBeInTheDocument();
  });
});

describe('Admin login page', () => {
  it('has no category choice', () => {
    renderApp('/admin-login');
    expect(screen.getByText('Platform administration')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });
});
