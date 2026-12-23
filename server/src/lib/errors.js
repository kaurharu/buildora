// One error type for the whole API. The error handler turns it into
// { "error": { "code", "message", "fields"? } } (System Design 5.1).
export class AppError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export const INVALID_CREDENTIALS = 'Email or password is incorrect';

export const errors = {
  invalidCredentials: () => new AppError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS),
  sessionEnded: () => new AppError(401, 'SESSION_ENDED', 'Your session has ended. Please sign in again.'),
  forbidden: () => new AppError(403, 'FORBIDDEN', 'Not available for your role'),
  noAccess: () => new AppError(403, 'NO_ACCESS', 'Your employer has not given you access to this.'),
  passwordChangeRequired: () =>
    new AppError(403, 'PASSWORD_CHANGE_REQUIRED', 'Please choose a new password to continue.'),
  notFound: (what = 'Record') => new AppError(404, 'NOT_FOUND', `${what} not found`),
  validation: (fields) => new AppError(400, 'VALIDATION_ERROR', 'Please check the highlighted fields.', fields),
};

export function conflict(code, message, fields) {
  return new AppError(409, code, message, fields);
}

export function businessRule(code, message) {
  return new AppError(422, code, message);
}
