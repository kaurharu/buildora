// Reads one conversation from the person's mailbox (System Design 10.4).
// Only a conversation that Buildora started for an order is ever asked for.
import addressparser from 'nodemailer/lib/addressparser/index.js';
import { callMail } from './send.js';

const MAX_BODY = 20_000;
const address = (value) => addressparser(value || '', { flatten: true })[0]?.address || '';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export function htmlToText(html) {
  return html.slice(0, 200_000)
    .replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<(br|\/p|\/div|\/tr|\/li)\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#\d{1,7}|[a-z]+);/gi, (all, name) => {
      const code = name.startsWith('#') ? Number(name.slice(1)) : 0;
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ENTITIES[name.toLowerCase()] ?? all;
    })
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// Mail programs repeat the whole conversation under a reply. Keep only what is new.
export function withoutQuote(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const cut = lines.findIndex((line, i) =>
    /^On .{5,200}wrote:\s*$/.test(line)
    || (/^On .{5,200}$/.test(line) && /wrote:\s*$/.test(lines[i + 1] || '')) // the same line, wrapped in two
    || /^-{3,}\s*Original Message\s*-{3,}/i.test(line)
    || (/^From: .+/.test(line) && lines.slice(i + 1, i + 5).some((l) => /^(Sent|Date): /.test(l))));
  const kept = (cut < 0 ? lines : lines.slice(0, cut)).join('\n').replace(/(\n>[^\n]*)+\s*$/, '').trim();
  return (kept || text.trim()).slice(0, MAX_BODY);
}

const isAutomatic = (header) => {
  const auto = header('Auto-Submitted');
  return Boolean((auto && auto.toLowerCase() !== 'no') || header('X-Autoreply'));
};

function gmailParts(part, found = { plain: '', html: '', files: [] }) {
  if (part.filename) found.files.push(part.filename);
  else if (part.body?.data) {
    const text = Buffer.from(part.body.data, 'base64url').toString('utf8');
    if (part.mimeType === 'text/plain') found.plain ||= text;
    if (part.mimeType === 'text/html') found.html ||= text;
  }
  (part.parts || []).forEach((p) => gmailParts(p, found));
  return found;
}

async function gmailThread(accessToken, threadId) {
  const res = await callMail(`https://gmail.googleapis.com/gmail/v1/users/me/threads/${encodeURIComponent(threadId)}?format=full`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const { messages = [] } = await res.json();
  return messages.filter((m) => !m.labelIds?.includes('DRAFT')).map((m) => {
    const header = (name) => m.payload.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value;
    const { plain, html, files } = gmailParts(m.payload);
    return {
      messageId: m.id,
      rfcId: header('Message-ID') || null,
      direction: m.labelIds?.includes('SENT') ? 'out' : 'in',
      from: address(header('From')),
      to: address(header('To')),
      subject: header('Subject') || '(no subject)',
      body: withoutQuote(plain || htmlToText(html)),
      sentAt: new Date(Number(m.internalDate)),
      automatic: isAutomatic(header),
      files,
    };
  });
}

async function microsoftThread(accessToken, threadId, mailboxEmail) {
  const url = `https://graph.microsoft.com/v1.0/me/messages?${new URLSearchParams({
    $filter: `conversationId eq '${threadId.replace(/'/g, "''")}'`,
    $select: 'id,internetMessageId,from,toRecipients,subject,body,receivedDateTime,isDraft,internetMessageHeaders',
    $expand: 'attachments($select=name)',
    $top: '50',
  })}`;
  const res = await callMail(url, { headers: { Authorization: `Bearer ${accessToken}`, Prefer: 'outlook.body-content-type="text"' } });
  const { value = [] } = await res.json();
  return value.filter((m) => !m.isDraft).map((m) => {
    const header = (name) => m.internetMessageHeaders?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value;
    const from = m.from?.emailAddress?.address || '';
    return {
      messageId: m.id,
      rfcId: m.internetMessageId || null,
      direction: from.toLowerCase() === mailboxEmail.toLowerCase() ? 'out' : 'in',
      from,
      to: m.toRecipients?.[0]?.emailAddress?.address || '',
      subject: m.subject || '(no subject)',
      body: withoutQuote(m.body?.content || ''),
      sentAt: new Date(m.receivedDateTime),
      automatic: isAutomatic(header),
      files: (m.attachments || []).map((a) => a.name),
    };
  });
}

export const readThread = (mailbox, threadId) =>
  (mailbox.provider === 'gmail' ? gmailThread : microsoftThread)(mailbox.accessToken, threadId, mailbox.email);
