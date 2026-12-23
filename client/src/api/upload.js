// Photo and document upload (System Design 8.2): ask the API for an upload address,
// send the file straight to storage, then tell the API it has arrived.
import { api, ApiError } from './client.js';

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const ACCEPTED = 'image/jpeg,image/png,image/webp,image/heic,application/pdf';
const LONGEST_SIDE = 1600;

// Shrinks a photo to 1600 px on its longest side and saves it as JPEG.
// A phone photo of 4 to 8 MB usually becomes 200 to 500 KB. PDFs are left as they are.
export async function resizePhoto(file, longestSide = LONGEST_SIDE, type = 'image/jpeg') {
  if (!file.type.startsWith('image/') || typeof createImageBitmap !== 'function') return file;
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file; // the browser cannot read this format (for example HEIC on some browsers): send as it is
  }
  const scale = Math.min(1, longestSide / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.type === type && file.size < 1024 * 1024) return file;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, 0.82));
  if (!blob) return file;
  const name = file.name.replace(/\.[^.]+$/, '') + (type === 'image/png' ? '.png' : '.jpg');
  return new File([blob], name, { type });
}

export async function sendToStorage(url, file, name) {
  let sent;
  try {
    sent = await fetch(url, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'The upload stopped. Check your connection and try again.');
  }
  if (!sent.ok) throw new ApiError(sent.status, 'UPLOAD_FAILED', `${name} could not be uploaded. Please try again.`);
}

// Uploads one file to a project and returns the ready file record
export async function uploadProjectFile(projectId, original, { kind = 'photo', stageId, caption, category, shareWithClient } = {}) {
  const file = kind === 'photo' ? await resizePhoto(original) : original;
  if (file.size > MAX_FILE_BYTES) throw new ApiError(400, 'FILE_TOO_LARGE', `${original.name} is larger than 10 MB.`);

  const { fileId, url } = await startProjectUpload(projectId, file, { kind, stageId, caption, category, shareWithClient });
  try {
    await sendToStorage(url, file, original.name);
    return await confirmProjectUpload(fileId);
  } catch (err) {
    err.fileId = fileId; // the photo may have arrived: a later try asks about this one first
    throw err;
  }
}

export async function startProjectUpload(projectId, file, { kind = 'photo', stageId, caption, category, shareWithClient }) {
  const start = await api(`/api/v1/projects/${projectId}/files`, {
    method: 'POST',
    body: { fileName: file.name, mimeType: file.type, sizeBytes: file.size, kind, stageId: stageId || null, caption, category, shareWithClient },
  });
  return { fileId: start.file.id, url: start.upload.url };
}
export const confirmProjectUpload = async (fileId) => (await api(`/api/v1/files/${fileId}/confirm`, { method: 'POST' })).file;

// A photo or PDF of a licence or ticket (FR-USR-10): the same three calls, under My profile
export async function uploadLicenceFile(licenceId, original) {
  const file = original.type.startsWith('image/') ? await resizePhoto(original) : original;
  if (file.size > MAX_FILE_BYTES) throw new ApiError(400, 'FILE_TOO_LARGE', `${original.name} is larger than 10 MB.`);
  const start = await api(`/api/v1/me/licences/${licenceId}/file`, {
    method: 'POST',
    body: { fileName: file.name, mimeType: file.type, sizeBytes: file.size },
  });
  await sendToStorage(start.upload.url, file, original.name);
  const done = await api(`/api/v1/me/licences/${licenceId}/file/${start.fileId}/confirm`, { method: 'POST' });
  return done.licence;
}

// The logo of the business. It becomes a PNG, because a JPEG would turn a clear background black.
export async function uploadLogo(original) {
  const file = await resizePhoto(original, 800, 'image/png');
  if (file.size > MAX_FILE_BYTES) throw new ApiError(400, 'FILE_TOO_LARGE', `${original.name} is larger than 10 MB.`);
  const start = await api('/api/v1/me/logo', { method: 'POST', body: { fileName: file.name, mimeType: file.type, sizeBytes: file.size } });
  await sendToStorage(start.upload.url, file, original.name);
  return api(`/api/v1/me/logo/${start.fileId}/confirm`, { method: 'POST' });
}

// The profile picture of a login. PNG, because a company picture can have a clear background.
export async function uploadAvatar(original) {
  const file = await resizePhoto(original, 400, 'image/png');
  if (file.size > MAX_FILE_BYTES) throw new ApiError(400, 'FILE_TOO_LARGE', `${original.name} is larger than 10 MB.`);
  const start = await api('/api/v1/me/avatar', { method: 'POST', body: { fileName: file.name, mimeType: file.type, sizeBytes: file.size } });
  await sendToStorage(start.upload.url, file, original.name);
  return api(`/api/v1/me/avatar/${start.fileId}/confirm`, { method: 'POST' });
}

// The user manual behind Help (Platform Admin)
export async function uploadManual(file) {
  if (file.type !== 'application/pdf') throw new ApiError(400, 'NOT_A_PDF', 'Choose a PDF.');
  if (file.size > MAX_FILE_BYTES) throw new ApiError(400, 'FILE_TOO_LARGE', `${file.name} is larger than 10 MB.`);
  const start = await api('/api/v1/help/manual', { method: 'POST', body: { fileName: file.name, mimeType: file.type, sizeBytes: file.size } });
  await sendToStorage(start.upload.url, file, file.name);
  return api(`/api/v1/help/manual/${start.fileId}/confirm`, { method: 'POST', body: { fileName: file.name } });
}

// A document of one worker (3.21). userId only when the office adds it for someone. Returns the fresh list.
export async function uploadPersonDocument(original, { userId, title, category }) {
  const file = await resizePhoto(original); // a PDF stays as it is
  if (file.size > MAX_FILE_BYTES) throw new ApiError(400, 'FILE_TOO_LARGE', `${original.name} is larger than 10 MB.`);
  const start = await api('/api/v1/person-documents', { method: 'POST', body: { userId, title, category, fileName: file.name, mimeType: file.type, sizeBytes: file.size } });
  await sendToStorage(start.upload.url, file, original.name);
  return api(`/api/v1/person-documents/${start.id}/confirm`, { method: 'POST' });
}

// A material's picture (E3). 800 px is plenty for a list, and keeps a long library quick to load.
export async function uploadMaterialPicture(materialId, original) {
  const file = await resizePhoto(original, 800);
  if (file.size > MAX_FILE_BYTES) throw new ApiError(400, 'FILE_TOO_LARGE', `${original.name} is larger than 10 MB.`);
  const start = await api(`/api/v1/materials/${materialId}/picture`, {
    method: 'POST',
    body: { fileName: file.name, mimeType: file.type, sizeBytes: file.size },
  });
  await sendToStorage(start.upload.url, file, original.name);
  return api(`/api/v1/materials/${materialId}/picture/${start.fileId}/confirm`, { method: 'POST' });
}

// The photo of a delivery docket (E8). Saving the delivery confirms it, so this returns only its id.
export async function uploadDocket(orderId, original) {
  const file = await resizePhoto(original);
  if (file.size > MAX_FILE_BYTES) throw new ApiError(400, 'FILE_TOO_LARGE', `${original.name} is larger than 10 MB.`);
  const { fileId, url } = await startDocketUpload(orderId, file);
  await sendToStorage(url, file, original.name);
  return fileId;
}

export async function startDocketUpload(orderId, file) {
  const start = await api(`/api/v1/orders/${orderId}/docket`, {
    method: 'POST',
    body: { fileName: file.name, mimeType: file.type, sizeBytes: file.size },
  });
  return { fileId: start.fileId, url: start.upload.url };
}

// A photo of a requested change (D1). Returns the variation with its photos.
export async function uploadVariationPhoto(variationId, original) {
  const file = await resizePhoto(original);
  if (file.size > MAX_FILE_BYTES) throw new ApiError(400, 'FILE_TOO_LARGE', `${original.name} is larger than 10 MB.`);
  const start = await api(`/api/v1/variations/${variationId}/photos`, {
    method: 'POST',
    body: { fileName: file.name, mimeType: file.type, sizeBytes: file.size },
  });
  await sendToStorage(start.upload.url, file, original.name);
  return api(`/api/v1/variations/${variationId}/photos/${start.fileId}/confirm`, { method: 'POST' });
}

// A receipt as a photo or PDF. url is what it belongs to: an expense claim (F11) or a subcontractor's expense (H8).
// folder: 'photos' or 'fix-photos' of a defect (H7).
// Returns that claim or expense with its receipts.
export async function uploadReceipt(url, original, folder = 'receipts') {
  const file = await resizePhoto(original); // a PDF stays as it is
  if (file.size > MAX_FILE_BYTES) throw new ApiError(400, 'FILE_TOO_LARGE', `${original.name} is larger than 10 MB.`);
  const start = await api(`${url}/${folder}`, {
    method: 'POST',
    body: { fileName: file.name, mimeType: file.type, sizeBytes: file.size },
  });
  await sendToStorage(start.upload.url, file, original.name);
  return api(`${url}/${folder}/${start.fileId}/confirm`, { method: 'POST' });
}
