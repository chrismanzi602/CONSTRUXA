import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { db } from './db.js';
import { sendMail } from './mail.js';

const hash = (t: string) => createHash('sha256').update(t).digest('hex');
const limit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, message: { message: 'Too many attempts. Try again later.' } });

async function sendReset(email: string) {
  const u = (await db.query("SELECT id, email FROM users WHERE email=$1 AND status='active'", [email])).rows[0];
  if (!u) return;
  const token = randomBytes(32).toString('hex');
  await db.query(
    `INSERT INTO password_resets VALUES ($1,$2,now() + interval '1 hour')
     ON CONFLICT (user_id) DO UPDATE SET token_hash=$2, expires_at=now() + interval '1 hour'`,
    [u.id, hash(token)]);
  await sendMail(u.email, 'Reset your CONSTRUXA password',
    `Set a new password here:\n${process.env.FRONTEND_URL}/activate-account?token=${token}\n\nThis link expires in 1 hour. If you did not ask for it, ignore this email.`);
}

const request: RequestHandler = (req, res) => {
  sendReset(String(req.body?.email ?? '').trim().toLowerCase()).catch(console.error);
  res.json({ message: 'If that account exists, an email has been sent.' });
};

const apply: RequestHandler = async (req, res, next) => {
  try {
    const { token, password } = req.body ?? {};
    if (typeof password !== 'string' || password.length < 8) return next();
    const r = await db.query(
      `WITH used AS (DELETE FROM password_resets WHERE token_hash=$1 AND expires_at>now() RETURNING user_id),
            gone AS (DELETE FROM sessions WHERE user_id IN (SELECT user_id FROM used))
       UPDATE users SET password_hash=$2 WHERE id IN (SELECT user_id FROM used)`,
      [hash(String(token ?? '')), await bcrypt.hash(password, 12)]);
    if (!r.rowCount) return next();
    res.json({ message: 'Password updated.' });
  } catch (err) { next(err); }
};

export const forgot = [limit, request];
export const resetIfToken = [limit, apply];
