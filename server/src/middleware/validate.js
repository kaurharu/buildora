import { errors } from '../lib/errors.js';

// Checks req.body against a Zod schema and replaces it with the cleaned data.
export function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      const fields = {};
      for (const issue of result.error.issues) {
        const key = issue.path.join('.') || '_';
        if (!fields[key]) fields[key] = issue.message;
      }
      return next(errors.validation(fields));
    }
    req.body = result.data;
    next();
  };
}
