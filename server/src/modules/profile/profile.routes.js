// /api/v1/me/profile: My profile, Personal tab (FR-USR-08). Every signed-in user edits only their own details.
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, passwordGate } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { query } from '../../db/pool.js';

const router = Router();
router.use(authenticate, passwordGate);

const optional = (max, message) =>
  z.string().trim().max(max, message).nullable().optional().transform((v) => (v ? v : null));

// The login email is not here on purpose: it stays read-only (it is how the user signs in)
const personalSchema = z.object({
  fullName: z.string({ message: 'Enter your full name' }).trim().min(2, 'Enter your full name').max(120),
  preferredName: optional(60, 'Use 60 characters or fewer'),
  phone: optional(30, 'Use 30 characters or fewer'),
  homeAddress: optional(300, 'Use 300 characters or fewer'),
});

const view = (u) => ({
  fullName: u.full_name,
  preferredName: u.preferred_name,
  email: u.email,
  phone: u.phone,
  homeAddress: u.home_address,
});

router.get('/profile', async (req, res) => {
  const { rows } = await query(`SELECT full_name, preferred_name, email, phone, home_address FROM users WHERE id = $1`, [req.auth.userId]);
  res.json({ profile: view(rows[0]) });
});

router.patch('/profile', validateBody(personalSchema), async (req, res) => {
  const { fullName, preferredName, phone, homeAddress } = req.body;
  const { rows } = await query(
    `UPDATE users SET full_name = $2, preferred_name = $3, phone = $4, home_address = $5
      WHERE id = $1 RETURNING full_name, preferred_name, email, phone, home_address`,
    [req.auth.userId, fullName, preferredName, phone, homeAddress],
  );
  res.json({ profile: view(rows[0]) });
});

export default router;
