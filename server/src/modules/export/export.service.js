// Full data export (K7). The ZIP is streamed: rows and files go to the browser piece by piece,
// so a business with thousands of photos needs no more memory than a small one.
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import yazl from 'yazl';
import { pool, query } from '../../db/pool.js';
import { AppError, errors } from '../../lib/errors.js';
import { CSV_START, csvLine } from '../../lib/csv.js';
import { recordAudit } from '../../lib/audit.js';
import { todayLocal } from '../../lib/dates.js';
import { checkPassword } from '../../lib/password.js';
import { storage } from '../../lib/storage.js';
import { EXPORTED, HIDDEN_COLUMNS } from './tables.js';

const ROWS_AT_ONCE = 1000;
const IDLE_MS = 60_000;

// Ready files of the business, without those of claims that only the worker may see
const FILES = `FROM files f LEFT JOIN projects p ON p.id = f.project_id AND p.tenant_id = f.tenant_id
  WHERE f.tenant_id = $1 AND f.status = 'ready' AND f.deleted_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM expense_claims c WHERE f.entity_type = 'expense_claim' AND c.id = f.entity_id AND c.status = 'draft')`;

export async function overview({ tenantId }) {
  const { rows } = await query(
    `SELECT p.id, p.name, count(*)::int AS files, sum(f.size_bytes)::bigint AS bytes ${FILES} GROUP BY p.id, p.name ORDER BY p.name NULLS LAST`, [tenantId]);
  return { groups: rows.map((r) => ({ projectId: r.id, name: r.name, files: r.files, bytes: Number(r.bytes) })) };
}

// Asked again although the owner is signed in: an open laptop must not be enough to take all data away
export async function checkOwner({ userId }, password) {
  const { rows: [user] } = await query('SELECT password_hash FROM users WHERE id = $1', [userId]);
  if (!(await checkPassword(password, user.password_hash))) throw errors.validation({ password: 'This password is not right' });
}

const README = (name) => `Buildora: all data of ${name}, ${todayLocal()}

Each .csv file is one list. It opens in Excel, Numbers or Google Sheets.
Lists point to each other with ids: project_id in jobs.csv is the id in projects.csv, and user_id or created_by is the id in people.csv.
Times are in UTC. Days are written as year-month-day.
files.csv lists the photos and documents. The files themselves are separate downloads.
Not included: passwords, connection keys, notifications, and drafts of expense claims that a worker has not sent yet.
`;

async function* tableRows(db, name, sql, tenantId) {
  // A cursor fetches some rows at a time. Names come from tables.js, never from a request.
  await db.query(`DECLARE "${name}" NO SCROLL CURSOR FOR ${sql}`, [tenantId]);
  let columns = null;
  for (;;) {
    const { rows, fields } = await db.query(`FETCH ${ROWS_AT_ONCE} FROM "${name}"`);
    if (!columns) {
      columns = fields.map((f) => f.name).filter((c) => !HIDDEN_COLUMNS.includes(c));
      yield CSV_START + csvLine(columns);
    }
    if (rows.length) yield rows.map((r) => csvLine(columns.map((c) => r[c]))).join('');
    if (rows.length < ROWS_AT_ONCE) break;
  }
  await db.query(`CLOSE "${name}"`);
}

const lazy = (zip, path, options, open) => zip.addReadStreamLazy(path, options, (cb) => {
  Promise.resolve().then(open).then((stream) => cb(null, stream), cb);
});

async function send(res, fileName, zip) {
  res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${fileName}"`, 'Cache-Control': 'no-store' });
  res.setTimeout(IDLE_MS, () => res.destroy()); // a browser that stopped reading must not hold a connection
  zip.on('error', (err) => zip.outputStream.destroy(err));
  zip.end();
  await pipeline(zip.outputStream, res);
}

// One export per business at a time, because each one holds a database connection
const running = new Set();
async function alone(tenantId, work) {
  if (running.has(tenantId)) throw new AppError(409, 'EXPORT_RUNNING', 'A download is already running. Please wait until it is finished.');
  running.add(tenantId);
  try {
    await work();
  } finally {
    running.delete(tenantId);
  }
}
const audit = (auth, summary) => recordAudit({ query }, { tenantId: auth.tenantId, actorUserId: auth.userId, action: 'create', entityType: 'export', entityId: auth.tenantId, summary });

export const sendLists = (auth, res) => alone(auth.tenantId, async () => {
  await audit(auth, 'Downloaded all lists of the business');
  const db = await pool.connect();
  let done = false;
  try {
    // One snapshot for all lists, so an order that is saved meanwhile is in all of them or in none
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const { rows: [t] } = await db.query('SELECT business_name FROM tenants WHERE id = $1', [auth.tenantId]);
    const zip = new yazl.ZipFile();
    zip.addBuffer(Buffer.from(README(t.business_name)), 'README.txt');
    for (const [name, sql] of EXPORTED) lazy(zip, `${name}.csv`, {}, () => Readable.from(tableRows(db, name, sql, auth.tenantId), { objectMode: false }));
    await send(res, `buildora-lists-${todayLocal()}.zip`, zip);
    await db.query('COMMIT');
    done = true;
  } finally {
    db.release(!done); // after a stop in the middle the connection is closed, not used again
  }
});

// A name from a person, made safe as a file name on every computer
const safe = (name) => name.normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 100) || 'file';

export const sendFiles = (auth, projectId, res) => alone(auth.tenantId, async () => {
  const { rows } = await query(
    `SELECT f.id, f.entity_type, f.original_name, f.storage_path, f.created_at, p.name AS project ${FILES} AND p.id IS NOT DISTINCT FROM $2::uuid ORDER BY f.created_at`, [auth.tenantId, projectId]);
  if (rows.length === 0) throw errors.notFound('File');
  const title = rows[0].project ?? 'Other files';
  await audit(auth, `Downloaded all files: ${title}`);
  const zip = new yazl.ZipFile();
  const missing = [];
  for (const f of rows) {
    // The start of the id keeps two files with the same name apart, and is the id in files.csv
    lazy(zip, `${f.entity_type}/${f.id.slice(0, 8)}-${safe(f.original_name)}`, { compress: false, mtime: f.created_at }, async () => {
      try {
        return Readable.from([await storage.download(f.storage_path)], { objectMode: false });
      } catch (err) {
        console.error(`Export: file ${f.id} could not be read: ${err.message}`);
        missing.push(`${f.id}  ${f.original_name}`);
        return Readable.from([], { objectMode: false });
      }
    });
  }
  // Read last, when it is known which files failed
  lazy(zip, 'README.txt', {}, () => Readable.from([`${title}: ${rows.length - missing.length} of ${rows.length} files\n${missing.length ? `\nThese could not be read and are empty here:\n${missing.join('\n')}\n` : ''}`], { objectMode: false }));
  const ascii = safe(title).replace(/[^A-Za-z0-9]+/g, '-').toLowerCase();
  await send(res, `buildora-files-${ascii}.zip`, zip);
});
