// A made-up business, so a template can be looked at without the data of a real one
import { readFile } from 'node:fs/promises';

const picture = (file) => readFile(new URL(`../../assets/marketing/${file}`, import.meta.url));

const BUSINESS = {
  name: 'Harbour Build Co', phone: '07 5550 0142', email: 'hello@harbourbuild.example', website: 'www.harbourbuild.example', address: 'Brisbane, QLD', licence: '0000000 (sample)', abn: '00 000 000 000',
  about: 'We are a small building company in Brisbane. We build new homes, duplexes and extensions, and we look after each project from the first drawing to the last coat of paint.\nYou talk to the same person from start to finish. You get a clear plan, a clear price and photos of your site while we work.',
};
const PROJECTS = [
  {
    name: 'Banksia Family Home', suburb: 'Paddington', state: 'QLD', type: 'New house', finished: '2026', pictures: ['a1', 'a2', 'a3', 'a4'],
    story: 'A light family home on a narrow, sloping block. The living area opens to a covered deck, so the inside and the garden work as one space.\nWe kept the old street front in mind: a simple roof, warm timber and big windows to the north. Bedrooms are upstairs, away from the noise of the kitchen.',
    facts: [['Type', 'New house'], ['Floor area', '212 m²'], ['Land', '405 m²'], ['Bedrooms', '4'], ['Bathrooms', '2'], ['Build time', '8 months']],
    features: ['Engineered oak floor in the living areas', 'Stone kitchen bench, 40 mm', 'Covered hardwood deck, 28 m²', 'Double glazing on the street side', 'Timber screen on the west wall', 'Solar panels, 6.6 kW'],
  },
  {
    name: 'Treetop House', suburb: 'The Gap', state: 'QLD', type: 'New house', finished: '2025', pictures: ['b1', 'a4', 'a2'],
    story: 'A house for a couple who work from home. The upper floor is set back, so the study looks over the trees and not into the neighbour’s garden.',
    facts: [['Floor area', '186 m²'], ['Bedrooms', '3'], ['Bathrooms', '2'], ['Build time', '7 months']], features: [],
  },
  {
    name: 'Two Gables Duplex', suburb: 'Bardon', state: 'QLD', type: 'Duplex', finished: '2025', pictures: ['c1', 'a3', 'a2'],
    story: 'Two homes under two roofs. Each one has its own front door, garden and garage, and a double wall between them keeps the sound out.',
    facts: [['Floor area', '296 m²'], ['Bedrooms', '6'], ['Bathrooms', '4'], ['Build time', '10 months']], features: [],
  },
];

export async function sampleData() {
  const projects = await Promise.all(PROJECTS.map(async ({ pictures, ...p }) => ({ ...p, photos: await Promise.all(pictures.map((name) => picture(`${name}.jpg`))) })));
  return { business: { ...BUSINESS, logo: await picture('logo.png') }, projects };
}
