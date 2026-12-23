// Login rules (SRS 4.1, System Design 6.3 and 6.4)
import { AppError, errors } from '../../lib/errors.js';
import { checkPassword, checkDummyPassword, hashPassword, meetsPasswordRules, PASSWORD_RULE_MESSAGE } from '../../lib/password.js';
import { signToken } from '../../lib/token.js';
import * as repo from './auth.repository.js';

// Login category -> roles it covers (FR-AUTH-01)
export const CATEGORY_ROLES = {
  employer: ['owner', 'office_admin'],
  employee: ['supervisor', 'employee'],
  client: ['client'],
};

export function userView(user, role, tenant) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    preferredName: user.preferred_name,
    role,
    employeeType: role === 'employee' ? tenant?.employee_type || 'tfn' : null,
    tenant: tenant ? { id: tenant.tenant_id, businessName: tenant.business_name, logoId: tenant.logo_file_id ?? null } : null,
    mustChangePassword: user.must_change_password,
  };
}

// Shared checks for both login pages. pickAccess returns { role, membership } or null.
async function login(email, password, pickAccess) {
  const user = await repo.findUserByEmail(email);
  if (!user) {
    await checkDummyPassword(password);
    throw errors.invalidCredentials();
  }

  if (user.locked_until && new Date(user.locked_until) > new Date()) {
    throw new AppError(429, 'ACCOUNT_LOCKED', 'Too many failed attempts. Try again in 15 minutes.');
  }

  const passwordOk = await checkPassword(password, user.password_hash);
  const memberships = user.is_platform_admin ? [] : await repo.findMemberships(user.id);
  const access = passwordOk ? pickAccess(user, memberships) : null;

  if (!access) {
    // A wrong category counts exactly like a wrong password (System Design 6.4)
    await repo.recordFailedLogin(user.id);
    throw errors.invalidCredentials();
  }

  if (user.status !== 'active' || (access.membership && access.membership.status !== 'active')) {
    throw new AppError(403, 'ACCOUNT_DEACTIVATED', 'This login has been deactivated. Please contact your employer.');
  }
  if (access.membership?.tenant_status === 'pending') {
    throw new AppError(403, 'TENANT_PENDING', 'Your account is waiting for Buildora to activate it. You can sign in after that.');
  }
  if (access.membership && access.membership.tenant_status !== 'active') {
    throw new AppError(403, 'TENANT_SUSPENDED', 'This business account is not active. Please contact Buildora.');
  }
  if (user.must_change_password && user.temp_password_expires_at && new Date(user.temp_password_expires_at) < new Date()) {
    throw new AppError(401, 'TEMP_PASSWORD_EXPIRED', 'Your starting password has expired. Ask for a new one.');
  }

  await repo.recordSuccessfulLogin(user.id);
  const token = signToken({
    userId: user.id,
    tenantId: access.membership?.tenant_id,
    role: access.role,
    tokenVersion: user.token_version,
    mustChangePassword: user.must_change_password,
  });
  return { token, user: userView(user, access.role, access.membership) };
}

// Public login page: Employer, Employee or Client. Never the Platform Admin (FR-AUTH-01).
export function loginWithCategory({ email, password, category }) {
  return login(email, password, (user, memberships) => {
    if (user.is_platform_admin) return null;
    const roles = CATEGORY_ROLES[category];
    // Prefer an active membership; otherwise any matching one, so a deactivated login gets a clear message
    const match =
      memberships.find((m) => roles.includes(m.role) && m.status === 'active' && m.tenant_status === 'active') ||
      memberships.find((m) => roles.includes(m.role));
    return match ? { role: match.role, membership: match } : null;
  });
}

// /admin-login page: only the Platform Admin (FR-AUTH-15)
export function loginAsPlatformAdmin({ email, password }) {
  return login(email, password, (user) => (user.is_platform_admin ? { role: 'platform_admin', membership: null } : null));
}

// FR-AUTH-09 and FR-AUTH-13. On the first (forced) change the user has just signed in with the
// starting password, so the current password is not asked again.
export async function changePassword(auth, { currentPassword, newPassword }) {
  const user = await repo.findUserById(auth.userId);
  if (!user.must_change_password) {
    if (!currentPassword || !(await checkPassword(currentPassword, user.password_hash))) {
      throw errors.validation({ currentPassword: 'Current password is incorrect' });
    }
  }
  if (!meetsPasswordRules(newPassword)) {
    throw errors.validation({ newPassword: PASSWORD_RULE_MESSAGE });
  }
  if (await checkPassword(newPassword, user.password_hash)) {
    throw errors.validation({ newPassword: 'Choose a password different from your current one' });
  }
  const tokenVersion = await repo.updatePassword(user.id, await hashPassword(newPassword));
  const token = signToken({ ...auth, tokenVersion, mustChangePassword: false });
  return { token };
}

export async function currentUser(auth) {
  const user = await repo.findUserById(auth.userId);
  const membership = auth.tenantId ? await repo.findMembership(auth.userId, auth.tenantId) : null;
  return { user: userView(user, auth.role, membership) };
}
