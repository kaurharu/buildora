import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockRoutes, renderApp, sentBody, signInAs } from '../../test-utils.jsx';

const base = { id: 'o1', email: 'alex@example.com', fullName: 'Alex Tran', mustChangePassword: false };
const owner = { ...base, role: 'owner', tenant: { id: 't1', businessName: 'Harbour Build Co' } };
const page = {
  project: { id: 'p1', name: '12 Banksia St', suburb: 'Paddington', state: 'QLD' }, saved: false,
  brochure: { title: 'New house in Paddington', story: null, features: [], photoIds: [], templateId: null, clientAgreed: false },
  facts: [['Type', 'New house']], photos: ['a', 'b', 'c'].map((id) => ({ id, caption: `Photo ${id}`, url: `https://x.test/${id}` })),
  templates: [{ id: 't1', name: 'Classic' }], missing: ['Choose at least 2 photos.'],
  business: { name: 'Harbour Build Co', saved: true, phone: '07 5550 0142', email: null, website: null, area: null, licence: null, about: 'We build.', logoUrl: null },
};

describe('Brochures', () => {
  it('sends the photos in the order they were tapped, then checks the business details before the PDF', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    URL.createObjectURL = vi.fn(() => 'blob:x');
    const fetchMock = mockRoutes({
      'GET /marketing/projects/p1': page,
      'PUT /marketing/projects/p1': (body) => ({ ...page, saved: true, missing: [], brochure: { ...body } }),
      'PUT /marketing/business': (body) => ({ business: { ...page.business, ...body } }),
      'GET /marketing/projects/p1/pdf': {},
    });
    renderApp('/marketing/p1');
    await user.type(await screen.findByLabelText('About the project'), 'A light home.');
    for (const name of ['Photo c', 'Photo a', 'Photo b', 'Photo a']) await user.click(screen.getByRole('button', { name }));
    await user.type(screen.getByLabelText(/What went into it/), 'Oak floor{enter}{enter}Solar panels');
    await user.click(screen.getByLabelText(/The client agreed/));
    expect(screen.queryByRole('button', { name: 'Make the PDF' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save brochure' }));
    expect(await screen.findByRole('button', { name: 'Make the PDF' })).toBeInTheDocument();
    expect(sentBody(fetchMock, 'PUT')).toEqual({ title: 'New house in Paddington', story: 'A light home.', features: ['Oak floor', 'Solar panels'], photoIds: ['c', 'b'], templateId: 't1', clientAgreed: true });
    expect(sentBody(fetchMock, 'PUT', '/projects/p1').photoIds).toEqual(['c', 'b']);

    await user.click(screen.getByRole('button', { name: 'Make the PDF' }));
    expect(screen.getByLabelText('Phone')).toHaveValue('07 5550 0142');
    await user.type(screen.getByLabelText(/Website/), 'www.harbour.example');
    await user.click(screen.getByRole('button', { name: 'Yes, download the PDF' }));
    expect(await screen.findByText('PDF downloaded')).toBeInTheDocument();
    expect(sentBody(fetchMock, 'PUT', '/business')).toMatchObject({ website: 'www.harbour.example', about: 'We build.' }); // nothing gets lost

    await user.type(screen.getByLabelText('Title'), '!'); // a change hides the PDF again: it would show the old text
    expect(screen.queryByRole('button', { name: 'Make the PDF' })).not.toBeInTheDocument();
  });

  it('says what is still missing', async () => {
    signInAs(owner);
    mockRoutes({ 'GET /marketing/projects/p1': { ...page, saved: true } });
    renderApp('/marketing/p1');
    expect(await screen.findByText('Choose at least 2 photos.')).toBeInTheDocument();
  });

  it('makes a portfolio of finished brochures, and shows a missing text on its field', async () => {
    const user = userEvent.setup();
    signInAs(owner);
    URL.createObjectURL = vi.fn(() => 'blob:x');
    const project = (id, title, ready = true) => ({ id, name: id, title, ready, started: true, suburb: 'Bardon', state: 'QLD' });
    const fetchMock = mockRoutes({
      'GET /marketing': { business: { ...page.business, about: null }, portfolioTemplates: [{ id: 't9', name: 'Classic' }], projects: [project('p1', 'House One'), project('p2', 'House Two'), project('p3', 'House Three', false)] },
      'PUT /marketing/business': (body) => ({ business: { ...page.business, ...body } }),
      'POST /marketing/portfolio/pdf': () => (JSON.parse(fetchMock.mock.calls.findLast(([, o]) => o?.method === 'PUT')[1].body).about ? {} : { status: 400, error: { message: 'Check the form', fields: { about: 'Write a few sentences' } } }),
    });
    renderApp('/marketing/portfolio');
    await user.click(await screen.findByRole('button', { name: /House Two/ }));
    expect(screen.getByRole('button', { name: 'Make the PDF' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /House Three/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /House One/ }));
    await user.click(screen.getByRole('button', { name: 'Make the PDF' }));
    await user.click(screen.getByRole('button', { name: 'Yes, download the PDF' }));
    expect(await screen.findByText('Write a few sentences')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/About your business/), 'We build.');
    await user.click(screen.getByRole('button', { name: 'Yes, download the PDF' }));
    expect(await screen.findByText('PDF downloaded')).toBeInTheDocument();
    expect(sentBody(fetchMock, 'POST')).toEqual({ projectIds: ['p2', 'p1'], templateId: null });
  });

  it('lets the Platform Admin copy and publish a template', async () => {
    const user = userEvent.setup();
    signInAs({ ...base, role: 'platform_admin', tenant: null });
    const classic = { id: 't1', kind: 'brochure', name: 'Classic', published: true, colours: { main: '#034247', accent: '#fd7b5d', highlight: '#fbbb39', paper: '#fff8ec' }, words: { about: 'About', features: 'Details', contactTitle: 'Call us', contactText: 'We help.' } };
    const copy = { ...classic, id: 't2', name: 'Night', published: false };
    mockRoutes({
      'GET /admin/pdf-templates': { items: [classic] },
      'POST /admin/pdf-templates': { status: 201, items: [classic, copy] },
      'POST /admin/pdf-templates/t2/publish': { items: [classic, { ...copy, published: true }] },
    });
    renderApp('/admin/pdf-templates');
    await user.click(await screen.findByRole('button', { name: 'Copy Brochure Classic' }));
    await user.clear(screen.getByLabelText('Name'));
    await user.type(screen.getByLabelText('Name'), 'Night');
    await user.click(screen.getByRole('button', { name: 'Save template' }));
    await user.click(await screen.findByRole('button', { name: 'Publish Brochure Night' }));
    expect(await screen.findByRole('button', { name: 'Take back Brochure Night' })).toBeInTheDocument();
  });
});
