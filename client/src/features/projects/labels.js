export const STATUS_LABELS = { planned: 'Planned', in_progress: 'In progress', completed: 'Completed', closed: 'Closed' };
export const STATES = ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT'];
export const PROPERTY_TYPES = {
  house: 'House',
  townhouse_duplex: 'Townhouse or duplex',
  apartment: 'Apartment',
  extension_renovation: 'Extension or renovation',
  commercial: 'Commercial',
  other: 'Other',
};
export const NCC_CLASSES = ['1a', '1b', '2', '3', '4', '5', '6', '7', '8', '9', '10a', '10b', '10c'];
export const TEAM_ROLES = { supervisor: 'Site Supervisor', worker: 'Worker', client: 'Client' };

export const address = (p) => [p.street, p.suburb, [p.state, p.postcode].filter(Boolean).join(' ')].filter(Boolean).join(', ');

export function formatDay(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
}
