// Google and Microsoft sign-in for mailboxes: OAuth 2.0, authorisation code with PKCE (System Design 10.4)
import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { hasMailTokenKey } from '../secretBox.js';

const PROVIDERS = {
  gmail: {
    authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    revokeUrl: 'https://oauth2.googleapis.com/revoke',
    scopes: ['openid', 'email', 'https://www.googleapis.com/auth/gmail.send', 'https://www.googleapis.com/auth/gmail.readonly'],
    mustHave: ['gmail.send', 'gmail.readonly'],
    extra: { access_type: 'offline', prompt: 'consent' }, // both are needed to get a refresh token every time
    client: () => [env.googleClientId, env.googleClientSecret],
  },
  microsoft: {
    authUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    revokeUrl: null, // Microsoft has no address for this; people remove apps in their account settings
    scopes: ['openid', 'email', 'profile', 'offline_access', 'https://graph.microsoft.com/Mail.Send', 'https://graph.microsoft.com/Mail.Read'],
    mustHave: ['mail.send', 'mail.read'],
    extra: { prompt: 'select_account' },
    client: () => [env.microsoftClientId, env.microsoftClientSecret],
  },
};

const redirectUri = () => `${env.appUrl.replace(/\/+$/, '')}/settings/email/callback`;

// Only the providers whose keys are set on this server
export function availableProviders() {
  return hasMailTokenKey() ? Object.keys(PROVIDERS).filter((p) => PROVIDERS[p].client().every(Boolean)) : [];
}

// One line for the server log: what is on, or which setting to fix. Names only, never values.
export function mailSetupMessage() {
  const ready = availableProviders();
  if (ready.length) return `Mailboxes: ${ready.join(' and ')} ready`;
  const fixes = [
    !env.mailTokenKey ? 'MAIL_TOKEN_KEY is missing'
      : !hasMailTokenKey() && `MAIL_TOKEN_KEY must be 64 characters, 0-9 and a-f (it has ${env.mailTokenKey.length})`,
    !env.googleClientId && 'GOOGLE_CLIENT_ID is missing',
    !env.googleClientSecret && 'GOOGLE_CLIENT_SECRET is missing',
  ].filter(Boolean);
  return `Mailboxes: not set up. ${fixes.join('. ')}`;
}

export const newCodeVerifier = () => crypto.randomBytes(32).toString('base64url');

export function signInUrl(provider, { state, codeVerifier }) {
  const p = PROVIDERS[provider];
  const url = new URL(p.authUrl);
  url.search = new URLSearchParams({
    client_id: p.client()[0],
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: p.scopes.join(' '),
    state,
    code_challenge: crypto.createHash('sha256').update(codeVerifier).digest('base64url'),
    code_challenge_method: 'S256',
    ...p.extra,
  });
  return url.toString();
}

export class MailProviderError extends Error {}

async function askForTokens(provider, params) {
  const p = PROVIDERS[provider];
  const [clientId, clientSecret] = p.client();
  let res;
  let body;
  try {
    res = await fetch(p.tokenUrl, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: new URLSearchParams({ ...params, client_id: clientId, client_secret: clientSecret }),
      signal: AbortSignal.timeout(15_000),
    });
    body = await res.json();
  } catch (err) {
    throw new MailProviderError(`${provider}: no answer (${err.name})`);
  }
  // Only the short error code is kept: never log tokens or the whole answer
  if (!res.ok) throw Object.assign(new MailProviderError(`${provider}: ${body.error || res.status}`), { code: body.error });
  return body;
}

// Swaps the long-lived refresh token for an access token that works for about an hour.
// Microsoft may also hand back a new refresh token, which replaces the old one.
export async function refreshAccess(provider, refreshToken) {
  const body = await askForTokens(provider, { grant_type: 'refresh_token', refresh_token: refreshToken });
  return { accessToken: body.access_token, newRefreshToken: body.refresh_token };
}

// Swaps the one-time code for tokens. Returns { email, refreshToken, allowed }
export async function exchangeCode(provider, { code, codeVerifier }) {
  const p = PROVIDERS[provider];
  const body = await askForTokens(provider, { grant_type: 'authorization_code', code, code_verifier: codeVerifier, redirect_uri: redirectUri() });
  const granted = String(body.scope || '').toLowerCase().split(' ').map((s) => s.split('/').pop());
  // This came straight from the provider over HTTPS, so its signature does not need checking again
  const person = JSON.parse(Buffer.from(String(body.id_token).split('.')[1] || '', 'base64url').toString() || '{}');
  const email = provider === 'microsoft' ? person.preferred_username || person.email : person.email;
  const allowed = p.mustHave.every((s) => granted.includes(s));
  if (allowed && (!email || !body.refresh_token)) throw new MailProviderError(`${provider}: answer without an email or refresh token`);
  return { email, refreshToken: body.refresh_token, allowed };
}

// Tells Google we no longer need access. Best effort: our own copy is deleted either way.
export async function revoke(provider, refreshToken) {
  const { revokeUrl } = PROVIDERS[provider];
  if (!revokeUrl) return;
  await fetch(revokeUrl, { method: 'POST', body: new URLSearchParams({ token: refreshToken }), signal: AbortSignal.timeout(10_000) });
}
