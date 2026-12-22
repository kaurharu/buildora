// Sends one email through the person's own mailbox (System Design 10.4)
import MailComposer from 'nodemailer/lib/mail-composer/index.js';
import { MailProviderError } from './providers.js';

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// The email in its standard text form (MIME). The library escapes every header, so nobody can slip in an extra one.
export function buildEmail({ from, to, subject, text, attachments, inReplyTo }) {
  return new MailComposer({ from, to, subject, text, attachments, inReplyTo, references: inReplyTo }).compile().build();
}

export async function callMail(url, options) {
  let res;
  try {
    res = await fetch(url, { ...options, signal: AbortSignal.timeout(30_000) });
  } catch (err) {
    // No answer is not the same as "not sent"
    throw Object.assign(new MailProviderError(`mail: no answer (${err.name})`), { unsure: true });
  }
  if (!res.ok) throw new MailProviderError(`mail: ${res.status}`);
  return res;
}

async function sendWithGmail(accessToken, email, thread) {
  const res = await callMail('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw: email.toString('base64url'), threadId: thread }),
  });
  const { id, threadId } = await res.json();
  return { messageId: id, threadId };
}

// Microsoft answers "accepted" without an id, so look the email up in the mailbox by its Message-ID
async function sendWithMicrosoft(accessToken, email) {
  const headers = { Authorization: `Bearer ${accessToken}` };
  await callMail('https://graph.microsoft.com/v1.0/me/sendMail', {
    method: 'POST', headers: { ...headers, 'Content-Type': 'text/plain' }, body: email.toString('base64'),
  });
  const rfcId = /^Message-ID:\s*(<[^>]+>)/im.exec(email.toString('latin1'))?.[1];
  const search = `https://graph.microsoft.com/v1.0/me/messages?${new URLSearchParams({ $filter: `internetMessageId eq '${rfcId}'`, $select: 'id,conversationId' })}`;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await wait(1000);
    try {
      const { value } = await (await callMail(search, { headers })).json();
      if (value[0]) return { messageId: value[0].id, threadId: value[0].conversationId };
    } catch {
      // The email is already sent: never report a failed lookup as a failed send
    }
  }
  return { messageId: null, threadId: null };
}

// threadId is given when the email answers an earlier one
export const sendEmail = (provider, accessToken, email, threadId) =>
  (provider === 'gmail' ? sendWithGmail : sendWithMicrosoft)(accessToken, email, threadId);
