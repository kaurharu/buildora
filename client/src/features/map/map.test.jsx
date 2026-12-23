import { describe, it, expect, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, mockApi, signInAs, mockRoutes, sentBody } from '../../test-utils.jsx';
import { distanceKm } from './geo.js';

const tenant = { id: 't1', businessName: 'Harbour Build Co' };
const owner = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', role: 'owner', tenant, mustChangePassword: false };
const health = { color: 'green', label: 'On track', tooEarly: false, expectedPct: 20, gap: 0 };
const project = (id, name, latitude, longitude) => ({
  id, name, suburb: name.split(' ')[0], status: 'in_progress', progressPct: 20, jobsTotal: 5, jobsDone: 1, health,
  startDate: '2026-11-01', targetEndDate: '2027-06-30', latitude, longitude,
});
// You are in Brisbane CBD; Paddington is about 3 km away, Ipswich about 35 km, the Gold Coast about 70 km
const ME = { latitude: -27.4698, longitude: 153.0251 };
const items = [
  project('p3', 'Southport build', -27.9671, 153.4000),
  project('p1', 'Paddington reno', -27.4598, 152.9988),
  project('p2', 'Ipswich duplex', -27.6144, 152.7581),
  project('p4', 'Unmapped job', null, null),
];

function allowLocation(coords) {
  vi.stubGlobal('navigator', {
    userAgent: navigator.userAgent, // the map library reads these when it loads
    platform: navigator.platform,
    geolocation: { getCurrentPosition: (ok, fail) => (coords ? ok({ coords }) : fail({ code: 1 })) },
  });
}

describe('Project map', () => {
  it('measures distance in km', () => {
    expect(distanceKm({ lat: -27.4698, lng: 153.0251 }, { lat: -27.4598, lng: 152.9988 })).toBeCloseTo(2.8, 0);
  });

  it('lists projects nearest to you first and links each one to its project', async () => {
    signInAs(owner);
    allowLocation(ME);
    mockApi([{ status: 200, body: { items } }]);
    renderApp('/projects/map');
    expect(await screen.findByText('Showing projects nearest to you first.')).toBeInTheDocument();
    const list = screen.getByRole('heading', { name: 'Nearest to you' }).nextElementSibling;
    const links = within(list).getAllByRole('link');
    expect(links.map((a) => a.textContent)).toEqual([
      expect.stringMatching(/Paddington reno.*km away/),
      expect.stringMatching(/Ipswich duplex/),
      expect.stringMatching(/Southport build/),
    ]);
    expect(links[0]).toHaveAttribute('href', '/projects/p1');
    expect(screen.getByText(/1 project has no map location yet: Unmapped job/)).toBeInTheDocument();
  });

  it('still shows the projects when location is turned off', async () => {
    signInAs(owner);
    allowLocation(null);
    mockApi([{ status: 200, body: { items } }]);
    renderApp('/projects/map');
    expect(await screen.findByText(/Location is turned off/)).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Projects on the map' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('saves a pin from "Use my location" with a new project', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    allowLocation(ME);
    const fetchMock = mockRoutes({
      'GET /clients': { items: [] }, 'GET /stage-templates': { items: [], builtIn: [] }, 'POST /projects': { status: 201, project: { id: 'p9' } },
    });
    renderApp('/projects/new');
    await user.type(await screen.findByLabelText('Project name'), 'CBD fit-out');
    await user.type(screen.getByLabelText('Start date'), '2026-11-01');
    await user.type(screen.getByLabelText('Target end date'), '2027-06-30');
    await user.click(screen.getByRole('button', { name: 'Use my location' }));
    expect(await screen.findByText(/Pin set at -27.46980, 153.02510/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Create project' }));
    expect(sentBody(fetchMock, 'POST')).toMatchObject({ latitude: -27.4698, longitude: 153.0251 });
  });
});
