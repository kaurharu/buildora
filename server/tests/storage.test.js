// Unit tests for the storage helper (memory driver, so no internet is needed).
import { describe, it, expect } from 'vitest';
import { storage, storagePath, ALLOWED_TYPES } from '../src/lib/storage.js';

describe('storage helper', () => {
  it('builds the tenant folder path from the design', () => {
    expect(storagePath({ tenantId: 't1', entityType: 'project', entityId: 'p1', fileId: 'f1', ext: 'jpg' }))
      .toBe('tenants/t1/project/p1/f1.jpg');
  });

  it('uploads, signs, downloads and deletes a file', async () => {
    const path = 'tenants/t1/project/p1/test.txt';
    await storage.upload(path, Buffer.from('hello'), 'text/plain');
    expect((await storage.download(path)).toString()).toBe('hello');
    expect(await storage.signedUrl(path)).toContain('expires=600');
    await storage.remove(path);
    await expect(storage.download(path)).rejects.toThrow('not found');
  });

  it('allows only photos and PDFs', () => {
    expect(Object.keys(ALLOWED_TYPES)).toEqual(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf']);
  });
});
