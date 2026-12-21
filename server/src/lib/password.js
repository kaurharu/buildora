import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

const BCRYPT_COST = 12;

// FR-AUTH-09: at least 8 characters, at least one letter and one number
export const PASSWORD_RULE_MESSAGE = 'Use at least 8 characters, with at least one letter and one number.';
export function meetsPasswordRules(password) {
  return typeof password === 'string' && password.length >= 8 && /[A-Za-z]/.test(password) && /[0-9]/.test(password);
}

export function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_COST);
}

export function checkPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

// Used when the email does not exist, so a wrong email takes as long as a wrong password (System Design 6.4)
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password-1', BCRYPT_COST);
export function checkDummyPassword(password) {
  return bcrypt.compare(password || '', DUMMY_HASH);
}

// System Design 6.3: 12 characters, no look-alike characters, at least one letter and one number
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz';
const DIGITS = '23456789';
export function generateTempPassword(length = 12) {
  const all = LETTERS + DIGITS;
  while (true) {
    let out = '';
    for (let i = 0; i < length; i += 1) out += all[crypto.randomInt(all.length)];
    if (meetsPasswordRules(out)) return out;
  }
}
