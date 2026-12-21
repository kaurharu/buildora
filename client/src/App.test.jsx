import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import App from './App.jsx';

afterEach(() => vi.unstubAllGlobals());

// These tests replace fetch with a fake, so they run without the API.
function fakeFetch(ok, body) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok, status: ok ? 200 : 503, json: async () => body }));
}

describe('Welcome screen', () => {
  it('shows the Buildora name and tagline', () => {
    fakeFetch(true, { status: 'ok', database: 'ok' });
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Buildora' })).toBeInTheDocument();
    expect(screen.getByText('Build better. Manage smarter.')).toBeInTheDocument();
  });

  it('shows connected when the API health check is ok', async () => {
    fakeFetch(true, { status: 'ok', database: 'ok' });
    render(<App />);
    expect(await screen.findByText(/API and database connected/)).toBeInTheDocument();
  });

  it('shows an error when the API cannot be reached', async () => {
    fakeFetch(false, { status: 'error', database: 'unreachable' });
    render(<App />);
    expect(await screen.findByText(/Cannot reach the API/)).toBeInTheDocument();
  });
});
