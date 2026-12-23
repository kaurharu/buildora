// Figure 2 steps 3 and 4: a valid token, and the user, membership and tenant are still active.
// Then the areas the employer ticked for this person (lib/access.js).
import { verifyToken } from '../lib/token.js';
import { checkAccess } from '../lib/access.js';
import { errors } from '../lib/errors.js';
import { findSessionState } from '../modules/auth/auth.repository.js';

export async function authenticate(req, res, next) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return next(errors.sessionEnded());

  let claims;
  try {
    claims = verifyToken(token);
  } catch {
    return next(errors.sessionEnded());
  }

  const state = await findSessionState(claims.sub, claims.tid, claims.role);
  if (!state || state.user_status !== 'active' || state.token_version !== claims.tv) {
    return next(errors.sessionEnded());
  }

  if (claims.role === 'platform_admin') {
    if (!state.is_platform_admin) return next(errors.sessionEnded());
  } else if (
    state.membership_status !== 'active' ||
    state.tenant_status !== 'active' ||
    state.membership_role !== claims.role
  ) {
    return next(errors.sessionEnded());
  }

  req.auth = {
    userId: claims.sub,
    tenantId: claims.tid,
    role: claims.role,
    mustChangePassword: state.must_change_password,
    permissions: state.permissions ?? [],
    orderProjectIds: state.order_project_ids ?? [],
  };
  try {
    checkAccess(req);
  } catch (err) {
    return next(err);
  }
  next();
}

// Figure 2 step 5: until the first password change, only change-password and logout are allowed.
export function passwordGate(req, res, next) {
  if (req.auth?.mustChangePassword) return next(errors.passwordChangeRequired());
  next();
}

// Figure 2 step 6: only the listed roles may use this route.
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.auth?.role)) return next(errors.forbidden());
    next();
  };
}
