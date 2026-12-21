import { errors } from './errors.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Express param check: an id that is not a UUID can never exist, so answer 404
export function uuidParam(name = 'id', what = 'Record') {
  return (req, res, next) => (UUID.test(req.params[name]) ? next() : next(errors.notFound(what)));
}
