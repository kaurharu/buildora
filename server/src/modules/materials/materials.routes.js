// /api/v1/materials, /material-categories and /item-types: the owner and Office Admin manage them;
// a supervisor can read them to raise an order
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { pageOf } from '../../lib/paging.js';
import { uuidParam } from '../../lib/ids.js';
import { categorySchema, itemTypeSchema, materialSchema, pictureSchema, quoteSchema, renameCategorySchema } from './materials.schemas.js';
import * as setup from './setup.service.js';
import * as service from './materials.service.js';
import * as pictures from './pictures.service.js';
import * as prices from './prices.service.js';

const canRead = requireRole('owner', 'office_admin', 'supervisor');
const canEdit = requireRole('owner', 'office_admin');
const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const idFilter = (value) => (typeof value === 'string' && UUID.test(value) ? value : null);

export const materialRoutes = Router();
materialRoutes.use(authenticate, passwordGate);
const materialId = uuidParam('id', 'Material');

materialRoutes.get('/', canRead, async (req, res) => {
  // Without a limit it sends the whole list, which the order form needs to offer every choice
  res.json(await service.list(req.auth, {
    ...pageOf(req.query, 2000),
    pictures: req.query.limit !== undefined, // the order form shows none, so do not ask storage for them
    q: typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '',
    status: req.query.status === 'archived' ? 'archived' : 'active',
    categoryId: idFilter(req.query.categoryId),
    supplierId: idFilter(req.query.supplierId),
  }));
});
materialRoutes.post('/', canEdit, validateBody(materialSchema), async (req, res) => {
  res.status(201).json({ material: await service.create(req.auth, req.body) });
});
// Before /:id, or "price-benchmarks" would be read as an id
materialRoutes.get('/price-benchmarks', canRead, async (req, res) => res.json({ items: await prices.benchmarks(req.auth) }));
materialRoutes.get('/:id/prices', canEdit, materialId, async (req, res) => res.json(await prices.history(req.auth, req.params.id)));
materialRoutes.post('/:id/prices', canEdit, materialId, validateBody(quoteSchema), async (req, res) => {
  res.status(201).json(await prices.addQuote(req.auth, req.params.id, req.body));
});
materialRoutes.delete('/:id/prices/:priceId', canEdit, materialId, uuidParam('priceId', 'Price'), async (req, res) => {
  res.json(await prices.removeQuote(req.auth, req.params.id, req.params.priceId));
});
materialRoutes.get('/:id', canRead, materialId, async (req, res) => res.json({ material: await service.get(req.auth, req.params.id) }));
materialRoutes.put('/:id', canEdit, materialId, validateBody(materialSchema), async (req, res) => {
  res.json({ material: await service.update(req.auth, req.params.id, req.body) });
});
materialRoutes.post('/:id/archive', canEdit, materialId, async (req, res) => {
  res.json({ material: await service.setStatus(req.auth, req.params.id, 'archived') });
});
materialRoutes.post('/:id/restore', canEdit, materialId, async (req, res) => {
  res.json({ material: await service.setStatus(req.auth, req.params.id, 'active') });
});

// The picture: the same three-call upload as project photos (System Design 8.2)
materialRoutes.post('/:id/picture', canEdit, materialId, validateBody(pictureSchema), async (req, res) => {
  res.status(201).json(await pictures.start(req.auth, req.params.id, req.body));
});
materialRoutes.post('/:id/picture/:fileId/confirm', canEdit, materialId, uuidParam('fileId', 'File'), async (req, res) => {
  res.json({ material: await pictures.confirm(req.auth, req.params.id, req.params.fileId) });
});
materialRoutes.delete('/:id/picture', canEdit, materialId, async (req, res) => {
  res.json({ material: await pictures.remove(req.auth, req.params.id) });
});

// Categories and item types work the same way; every change answers with the fresh list
function setupRoutes({ what, list, create, createSchema, update, updateSchema, setStatus }) {
  const router = Router();
  router.use(authenticate, passwordGate);
  const id = uuidParam('id', what);
  router.get('/', canRead, async (req, res) => res.json(await list(req.auth)));
  router.post('/', canEdit, validateBody(createSchema), async (req, res) => res.status(201).json(await create(req.auth, req.body)));
  router.put('/:id', canEdit, id, validateBody(updateSchema), async (req, res) => res.json(await update(req.auth, req.params.id, req.body)));
  router.post('/:id/archive', canEdit, id, async (req, res) => res.json(await setStatus(req.auth, req.params.id, 'archived')));
  router.post('/:id/restore', canEdit, id, async (req, res) => res.json(await setStatus(req.auth, req.params.id, 'active')));
  return router;
}

export const materialCategoryRoutes = setupRoutes({
  what: 'Category', list: setup.listCategories, create: setup.createCategory, createSchema: categorySchema,
  update: setup.renameCategory, updateSchema: renameCategorySchema, setStatus: setup.setCategoryStatus,
});
export const itemTypeRoutes = setupRoutes({
  what: 'Item type', list: setup.listItemTypes, create: setup.createItemType, createSchema: itemTypeSchema,
  update: setup.updateItemType, updateSchema: itemTypeSchema, setStatus: setup.setItemTypeStatus,
});
