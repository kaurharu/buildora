// Photos of a variation (D1), with the usual three calls: start, send the file to storage, confirm
import { randomUUID } from 'node:crypto';
import { withTransaction } from '../../db/pool.js';
import { businessRule, errors } from '../../lib/errors.js';
import { storage, storagePath, extensionFor, MAX_FILE_BYTES } from '../../lib/storage.js';
import { PICTURE_TYPES } from '../materials/materials.schemas.js';
import * as repo from './variations.repository.js';
import { audit, checkOpen, get, variationNumberText } from './variations.service.js';

const MAX_PHOTOS = 10;

// Once there is a price, the request it answers must stay as it was
function checkCanAdd(variation, photos) {
  if (!variation) throw errors.notFound('Variation');
  checkOpen(variation.project_status);
  if (variation.status !== 'requested') throw businessRule('ALREADY_PRICED', 'This change already has a price, so photos can no longer be added.');
  if (photos.length >= MAX_PHOTOS) throw businessRule('TOO_MANY_PHOTOS', `A variation can have up to ${MAX_PHOTOS} photos.`);
}

export async function start(auth, id, input) {
  checkCanAdd(await repo.findVariation(auth, id), await repo.listPhotos(auth.tenantId, id));
  const ext = extensionFor(input.fileName, input.mimeType);
  if (!ext) throw errors.validation({ fileName: 'The file name does not match its type' });
  const fileId = randomUUID();
  const path = storagePath({ tenantId: auth.tenantId, entityType: 'variation', entityId: id, fileId, ext });
  await repo.insertPhoto(auth, id, fileId, path, input);
  const upload = await storage.createUploadUrl(path);
  return { fileId, upload: { url: upload.url, contentType: input.mimeType } };
}

export async function confirm(auth, id, fileId) {
  if (!(await repo.findVariation(auth, id))) throw errors.notFound('Variation');
  const file = await repo.findOwnPhoto(auth, id, fileId);
  if (!file) throw errors.notFound('File');
  if (file.status === 'ready') return get(auth, id); // confirmed twice
  const stored = await storage.info(file.storage_path);
  if (!stored) throw businessRule('UPLOAD_MISSING', 'The photo has not arrived yet. Please try the upload again.');
  if (stored.size > MAX_FILE_BYTES || !PICTURE_TYPES.includes(stored.contentType)) {
    await storage.remove(file.storage_path);
    throw businessRule('NOT_A_PICTURE', 'Choose a JPEG, PNG or WebP picture up to 10 MB.');
  }
  await withTransaction(async (db) => {
    const variation = await repo.lockVariation(db, auth, id);
    checkCanAdd(variation, await repo.listPhotos(auth.tenantId, id, db));
    await repo.markPhotoReady(db, auth.tenantId, fileId, stored.size);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Added a photo to variation ${variationNumberText(variation.variation_number)}` });
  });
  return get(auth, id);
}
