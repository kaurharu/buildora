// Signs and checks login tokens (JWT, HS256, 10 hours: System Design 6.2)
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export const TOKEN_LIFETIME_SECONDS = 10 * 60 * 60;

export function signToken({ userId, tenantId, role, tokenVersion, mustChangePassword }) {
  return jwt.sign(
    { sub: userId, tid: tenantId || null, role, tv: tokenVersion, pwc: Boolean(mustChangePassword) },
    env.jwtSecret,
    { algorithm: 'HS256', expiresIn: TOKEN_LIFETIME_SECONDS },
  );
}

export function verifyToken(token) {
  return jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
}
