import { z } from 'zod';

const optional = (max) => z.string().trim().max(max, `Use ${max} characters or fewer`).nullable().optional().transform((v) => v || null);
const required = (max, message) => z.string({ message }).trim().min(2, message).max(max, `Use ${max} characters or fewer`);

export const profileSchema = z.object({
  phone: optional(30),
  email: z.preprocess((v) => (typeof v === 'string' && v.trim() ? v.trim() : null), z.email('Enter a valid email').max(254).nullable()),
  website: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '') || null : v ?? null),
    z.string().max(120, 'Use 120 characters or fewer').regex(/^[\p{L}\d-]+(\.[\p{L}\d-]+)+(\/[^\s]*)?$/u, 'Enter a website such as www.mybusiness.com.au').nullable()),
  area: optional(80),
  licence: optional(60),
  about: optional(700),
}).refine((v) => v.phone || v.email, { message: 'Enter a phone number or an email', path: ['phone'] });

export const brochureSchema = z.object({
  title: required(60, 'Enter a title'),
  story: optional(500),
  features: z.array(z.string().trim().max(80, 'Use 80 characters or fewer')).max(6, 'Use 6 points or fewer').default([]).transform((list) => list.filter(Boolean)),
  photoIds: z.array(z.uuid('Choose photos of this project')).max(4, 'Choose 4 photos or fewer')
    .refine((ids) => new Set(ids).size === ids.length, 'Choose each photo once').default([]),
  templateId: z.uuid('Choose a template').nullable().optional().transform((v) => v ?? null),
  clientAgreed: z.boolean().default(false),
});

export const portfolioSchema = z.object({
  projectIds: z.array(z.uuid('Choose projects from the list')).min(2, 'Choose at least 2 projects').max(4, 'Choose 4 projects or fewer')
    .refine((ids) => new Set(ids).size === ids.length, 'Choose each project once'),
  templateId: z.uuid('Choose a template').nullable().optional().transform((v) => v ?? null),
});

// White text sits on the main colour, so it must be dark enough to read (WCAG AA: 4.5 to 1)
function contrastWithWhite(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}
const colour = z.string().regex(/^#[0-9a-f]{6}$/i, 'Choose a colour');
const colours = z.object({
  main: colour.refine((v) => !/^#[0-9a-f]{6}$/i.test(v) || contrastWithWhite(v) >= 4.5, 'Choose a darker colour: white text must be easy to read on it'),
  accent: colour,
  highlight: colour,
  paper: colour,
});
const heading = required(40, 'Enter a heading');
const contact = { contactTitle: heading, contactText: required(110, 'Enter a sentence') };
const base = { name: required(60, 'Enter a name'), colours };

export const templateSchema = z.discriminatedUnion('kind', [
  z.object({ ...base, kind: z.literal('brochure'), words: z.object({ about: heading, features: heading, ...contact }) }),
  z.object({ ...base, kind: z.literal('portfolio'), words: z.object({ title: required(20, 'Enter a heading'), about: heading, list: heading, ...contact }) }),
]);
