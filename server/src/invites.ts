import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import { RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import { db } from './db.js';
import { sendMail } from './mail.js';
import { BUILT_IN_ROLES } from './roles.js';

const hash = (t: string) => createHash('sha256').update(t).digest('hex');

export async function sendInvite(employee: any) {
  const token = randomBytes(32).toString('hex');
  await db.query(
    `INSERT INTO invitations VALUES ($1,$2,now() + interval '48 hours')
     ON CONFLICT (employee_id) DO UPDATE SET token_hash=$2, expires_at=now() + interval '48 hours'`,
    [employee.id, hash(token)]);
  const link = `${process.env.FRONTEND_URL}/activate-account?token=${token}`;
  await sendMail(employee.email, 'Activate your CONSTRUXA account',
    `Hello ${employee.data.name},\n\nYou have been invited to CONSTRUXA. Set your password here:\n${link}\n\nThis link expires in 48 hours.`);
}

const limit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, message: { message: 'Too many attempts. Try again later.' } });

const handler: RequestHandler = async (req, res, next) => {
  const { token, password, name } = req.body ?? {};
  if (typeof password !== 'string' || password.length < 8)
    return res.status(422).json({ message: 'Password must be at least 8 characters.' });
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const e = (await client.query(
      `DELETE FROM invitations i USING employees e
       WHERE i.employee_id=e.id AND i.token_hash=$1 AND i.expires_at>now() AND e.data->>'status'='invited'
       RETURNING e.*`, [hash(String(token ?? ''))])).rows[0];
    if (!e) {
      await client.query('ROLLBACK');
      return res.status(422).json({ message: 'This invitation is invalid or has expired.' });
    }
    await client.query(
      `INSERT INTO users (id,company_id,name,email,password_hash,phone,title,department,account_type)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'company')`,
      [e.id, e.company_id, String(name || e.data.name), e.email, await bcrypt.hash(password, 12),
       e.data.phone ?? '', e.data.position ?? '', e.data.department ?? '']);
    const blocked = ['ceo', 'private_engineer', 'supplier'];
    let roles = BUILT_IN_ROLES.filter(r => e.data.roleIds?.includes(r.id) && !blocked.includes(r.id));
    if (!roles.length) roles = BUILT_IN_ROLES.filter(r => r.id === 'employee');
    for (const r of roles) {
      await client.query('INSERT INTO roles (company_id,id,name,permissions,modules) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',
        [e.company_id, r.id, r.name, r.permissions, r.modules]);
      await client.query('INSERT INTO user_roles VALUES ($1,$2)', [e.id, r.id]);
    }
    await client.query("UPDATE employees SET data = data || jsonb_build_object('status','active') WHERE id=$1", [e.id]);
    await client.query('COMMIT');
    res.json({ message: 'Account activated.' });
  } catch (err: any) {
    await client.query('ROLLBACK');
    if (err.code === '23505') return res.status(422).json({ message: 'That email already has an account.' });
    next(err);
  } finally {
    client.release();
  }
};

export const activate = [limit, handler];
