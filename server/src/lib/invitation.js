// Builds the invitation message from a template (FR-AUTH-11, FR-AUTH-12).
// The temporary password is only ever in this message, never stored or logged in plain text.
import { query } from '../db/pool.js';
import { env } from '../config/env.js';

function fill(text, fields) {
  return text.replace(/\{(\w+)\}/g, (match, key) => (fields[key] ?? match));
}

export function firstNameOf(fullName = '') {
  return fullName.trim().split(/\s+/)[0] || fullName;
}

// Clients sign in on a page of their own, and their invitation links to that page only
export const clientLoginUrl = `${env.appUrl.replace(/\/+$/, '')}/client-login`;

export async function buildInvitation({ roleKey, person, businessName, temporaryPassword, sender }) {
  const { rows } = await query(
    `SELECT role_name, intro_line, body FROM invitation_templates WHERE role_key = $1`,
    [roleKey],
  );
  const template = rows[0];
  const fields = {
    first_name: firstNameOf(person.fullName),
    business_name: businessName,
    app_url: roleKey === 'client' ? clientLoginUrl : env.appUrl,
    role_name: template.role_name,
    login_email: person.email,
    temporary_password: temporaryPassword,
    sender_name: sender.fullName,
    sender_email: sender.email,
    sender_business: sender.businessName,
    inviting_business: sender.businessName,
  };
  fields.intro_line = fill(template.intro_line, fields);
  return {
    subject: 'Your Buildora login',
    message: fill(template.body, fields),
    email: person.email,
    phone: person.phone || null,
  };
}
