// Project photos and documents (SRS 7.1: C6, CR-04; System Design section 8).
// Upload in three calls, so file bytes never pass through the API:
//   1. POST /projects/{id}/files  -> a pending file record and a one-time upload address
//   2. the browser PUTs the file straight to Supabase Storage
//   3. POST /files/{id}/confirm   -> the API checks the stored file and marks it ready
import { randomUUID } from 'node:crypto';
import { withTransaction } from '../../db/pool.js';
import { AppError, errors, businessRule } from '../../lib/errors.js';
import { storage, storagePath, extensionFor, MAX_FILE_BYTES } from '../../lib/storage.js';
import { recordAudit } from '../../lib/audit.js';
import { notify, projectClientIds } from '../../lib/notify.js';
import * as projectsRepo from '../projects/projects.repository.js';
import { maySeeFiles } from '../projects/projects.service.js';
import * as repo from './files.repository.js';

const ADMINS = ['owner', 'office_admin'];

// 6.4: tell the project's clients when a photo or document is shared with them
async function notifyClientsOfShare(db, auth, file) {
  const project = await db.query(`SELECT name FROM projects WHERE id = $1`, [file.project_id]);
  const what = file.kind === 'photo' ? 'photo' : 'document';
  await notify(db, {
    tenantId: auth.tenantId,
    userIds: await projectClientIds(db, auth.tenantId, file.project_id),
    forClient: true,
    kind: file.kind === 'photo' ? 'shared_photo' : 'shared_document',
    title: `New ${what} on ${project.rows[0].name}`,
    body: file.caption || file.original_name,
    link: `/projects/${file.project_id}?tab=${file.kind === 'photo' ? 'photos' : 'documents'}`,
  });
}
const forbidden = (message = 'Not available for your role') => new AppError(403, 'FORBIDDEN', message);

export function fileView(f, url) {
  return {
    id: f.id,
    projectId: f.project_id,
    stageId: f.stage_id,
    stageName: f.stage_name ?? null,
    kind: f.kind,
    category: f.category,
    caption: f.caption,
    originalName: f.original_name,
    mimeType: f.mime_type,
    sizeBytes: f.size_bytes,
    shareWithClient: f.share_with_client,
    status: f.status,
    uploadedBy: f.uploaded_by,
    uploadedByName: f.uploaded_by_name,
    createdAt: f.created_at,
    url: url ?? null,
  };
}

// A project the user can see (404 outside their scope, DS-05)
async function loadProject(auth, projectId) {
  const p = await projectsRepo.findProject(auth, projectId);
  if (!p) throw errors.notFound('Project');
  return p;
}

// Who may add files: owner and Office Admin any project; supervisor and employee only
// photos on projects they are assigned to; clients never (they view only)
async function checkCanUpload(auth, project, kind) {
  if (project.status === 'closed') throw businessRule('PROJECT_CLOSED', 'This project is closed and read-only.');
  if (ADMINS.includes(auth.role)) return;
  if (['supervisor', 'employee'].includes(auth.role) && kind === 'photo') {
    if (await projectsRepo.isActiveAssignee(project.id, auth.userId)) return;
  }
  throw forbidden(auth.role === 'client' ? 'You can view photos but not add them.' : undefined);
}

export async function startUpload(auth, projectId, input) {
  if (!maySeeFiles(auth, input.kind)) throw errors.noAccess();
  const project = await loadProject(auth, projectId);
  await checkCanUpload(auth, project, input.kind);
  const ext = extensionFor(input.fileName, input.mimeType);
  if (!ext) throw errors.validation({ fileName: 'The file name does not match its type' });
  if (input.stageId && !(await repo.stageBelongsToProject(auth.tenantId, projectId, input.stageId))) {
    throw errors.validation({ stageId: 'Choose a stage of this project' });
  }
  // Only the owner and Office Admin decide what the client sees
  const shareWithClient = ADMINS.includes(auth.role) ? input.shareWithClient : false;

  const id = randomUUID();
  const path = storagePath({ tenantId: auth.tenantId, entityType: 'project', entityId: projectId, fileId: id, ext });
  await withTransaction((db) => repo.insertFile(db, {
    id, tenantId: auth.tenantId, projectId, stageId: input.stageId ?? null, kind: input.kind,
    category: input.category, caption: input.caption, storagePath: path, originalName: input.fileName,
    mimeType: input.mimeType, sizeBytes: input.sizeBytes, shareWithClient, uploadedBy: auth.userId,
  }));
  const upload = await storage.createUploadUrl(path);
  const file = await repo.findFile(auth.tenantId, id);
  return { file: fileView(file), upload: { url: upload.url, token: upload.token, contentType: input.mimeType } };
}

export async function confirmUpload(auth, fileId) {
  const file = await repo.findFile(auth.tenantId, fileId);
  if (!file || file.uploaded_by !== auth.userId) throw errors.notFound('File');
  if (file.status === 'ready') return { file: fileView(file, await storage.signedUrl(file.storage_path)) };

  const stored = await storage.info(file.storage_path);
  if (!stored) throw businessRule('UPLOAD_MISSING', 'The file has not arrived yet. Please try the upload again.');
  if (stored.size > MAX_FILE_BYTES) {
    await storage.remove(file.storage_path);
    throw businessRule('FILE_TOO_LARGE', 'The file is larger than 10 MB.');
  }
  await withTransaction(async (db) => {
    await db.query(`UPDATE files SET status = 'ready', size_bytes = $2 WHERE id = $1`, [fileId, stored.size || file.size_bytes]);
    await recordAudit(db, {
      tenantId: auth.tenantId, actorUserId: auth.userId, action: 'create', entityType: 'file', entityId: fileId,
      summary: `Added ${file.kind} ${file.original_name}`,
      after: { projectId: file.project_id, stageId: file.stage_id, kind: file.kind, name: file.original_name, caption: file.caption },
    });
    if (file.share_with_client) await notifyClientsOfShare(db, auth, file);
  });
  const ready = await repo.findFile(auth.tenantId, fileId);
  return { file: fileView(ready, await storage.signedUrl(ready.storage_path)) };
}

export async function listForProject(auth, projectId, { kind, stageId }) {
  await loadProject(auth, projectId);
  if (kind && !maySeeFiles(auth, kind)) throw errors.noAccess();
  const rows = (await repo.listProjectFiles(auth.tenantId, projectId, { kind, stageId, clientView: auth.role === 'client' })).filter((f) => maySeeFiles(auth, f.kind));
  const urls = await Promise.all(rows.map((f) => storage.signedUrl(f.storage_path)));
  return { items: rows.map((f, i) => fileView(f, urls[i])) };
}

// A file the user can see: same project scope, and clients only shared files
async function loadVisibleFile(auth, fileId) {
  const file = await repo.findFile(auth.tenantId, fileId);
  if (!file || file.status !== 'ready' || !maySeeFiles(auth, file.kind)) throw errors.notFound('File');
  await loadProject(auth, file.project_id).catch(() => { throw errors.notFound('File'); });
  if (auth.role === 'client' && !file.share_with_client) throw errors.notFound('File');
  return file;
}

// Owner and Office Admin can change anything; the uploader can change their own caption and stage
export async function update(auth, fileId, input) {
  const file = await loadVisibleFile(auth, fileId);
  const isAdmin = ADMINS.includes(auth.role);
  if (!isAdmin && file.uploaded_by !== auth.userId) throw forbidden();
  if (!isAdmin && input.shareWithClient !== undefined) throw forbidden('Only the owner or Office Admin can share with the client.');
  if (input.stageId && !(await repo.stageBelongsToProject(auth.tenantId, file.project_id, input.stageId))) {
    throw errors.validation({ stageId: 'Choose a stage of this project' });
  }
  const columns = { caption: 'caption', category: 'category', stageId: 'stage_id', shareWithClient: 'share_with_client' };
  const sets = [];
  const params = [fileId];
  for (const [key, column] of Object.entries(columns)) {
    if (input[key] === undefined) continue;
    params.push(input[key]);
    sets.push(`${column} = $${params.length}`);
  }
  await withTransaction(async (db) => {
    await db.query(`UPDATE files SET ${sets.join(', ')} WHERE id = $1`, params);
    await recordAudit(db, {
      tenantId: auth.tenantId, actorUserId: auth.userId, action: 'update', entityType: 'file', entityId: fileId,
      summary: `Changed ${file.kind} ${file.original_name}`,
      before: { caption: file.caption, category: file.category, stageId: file.stage_id, shareWithClient: file.share_with_client },
      after: Object.fromEntries(Object.keys(columns).filter((k) => input[k] !== undefined).map((k) => [k, input[k]])),
    });
    if (input.shareWithClient === true && !file.share_with_client) await notifyClientsOfShare(db, auth, { ...file, caption: input.caption ?? file.caption });
  });
  const changed = await repo.findFile(auth.tenantId, fileId);
  return { file: fileView(changed, await storage.signedUrl(changed.storage_path)) };
}

// Soft delete: the record stays for the audit trail, the stored file is removed
export async function remove(auth, fileId) {
  const file = await loadVisibleFile(auth, fileId);
  if (!ADMINS.includes(auth.role) && file.uploaded_by !== auth.userId) throw forbidden();
  await withTransaction(async (db) => {
    await db.query(`UPDATE files SET deleted_at = now() WHERE id = $1`, [fileId]);
    await recordAudit(db, {
      tenantId: auth.tenantId, actorUserId: auth.userId, action: 'delete', entityType: 'file', entityId: fileId,
      summary: `Deleted ${file.kind} ${file.original_name}`,
      before: { projectId: file.project_id, kind: file.kind, name: file.original_name, caption: file.caption },
    });
  });
  await storage.remove(file.storage_path);
}
