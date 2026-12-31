import { BUILT_IN_ROLES } from './roles.js';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import { Router, Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { db } from './db.js';

export const auth = Router();
const secret = process.env.JWT_SECRET!;
const hash = (t: string) => createHash('sha256').update(t).digest('hex');
const limit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, message: { message: 'Too many attempts. Try again later.' } });
const cookie = { httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', path: '/api/auth' };
const week = 7 * 24 * 60 * 60 * 1000;

const PERMISSIONS = ('overview.view projects.view projects.create projects.edit projects.compare finance.view finance.record_expense finance.manage_budget finance.approve finance.invoices finance.payments finance.payroll procurement.view procurement.request_material procurement.manage_rfq procurement.create_po procurement.approve_po contracts.view contracts.manage materials.manage_stock warehouse.manage suppliers.view equipment.view equipment.manage workforce.view workforce.manage workforce.approve_leave hr.recruitment hr.payroll hr.performance tasks.view tasks.manage tasks.update_own site_reports.view site_reports.submit safety.manage qs.view qs.manage_boq qs.valuations qs.variations risk.view risk.manage audit.view documents.view documents.upload documents.approve communication.view reports.view approvals.view approvals.decide ai.use settings.company settings.roles subscription.manage').split(' ');
const MODULES = 'overview projects finance procurement workforce tasks documents communication reports settings qs inventory equipment site_ops contracts risk'.split(' ');

const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);

async function payload(userId: string, sessionId: string) {
  const u = (await db.query('SELECT * FROM users WHERE id=$1', [userId])).rows[0];
  const c = u.account_type === 'supplier' ? { id: '', name: u.name, profile: {} as any } : (await db.query('SELECT * FROM companies WHERE id=$1', [u.company_id])).rows[0];
  const roles = (await db.query(
    'SELECT r.* FROM roles r JOIN user_roles ur ON ur.role_id=r.id WHERE ur.user_id=$1 AND r.company_id=$2',
    [u.id, u.company_id])).rows;
  if (u.account_type === 'supplier') roles.push(BUILT_IN_ROLES.find(r => r.id === 'supplier'));
  return {
    accessToken: jwt.sign({ sub: u.id, sid: sessionId }, secret, { expiresIn: '8h' }),
    user: {
      id: u.id, name: u.name, email: u.email, phone: u.phone, title: u.title,
      accountType: u.account_type, roleIds: roles.map(r => r.id), department: u.department,
      assignedProjectIds: [], companyId: u.company_id, status: u.status, emailVerified: false,
      avatarInitials: u.name.split(/\s+/).map((p: string) => p[0]).join('').slice(0, 2).toUpperCase(),
    },
    company: {
      id: c.id, name: c.name, registrationNumber: '', companyType: '', industry: 'Construction',
      location: '', country: '', email: u.email, phone: '', website: '', description: '', size: '',
      currency: 'USD', dateFormat: 'YYYY-MM-DD', language: 'en', fiscalYearStart: 'January',
      logoText: c.name.slice(0, 2).toUpperCase(), departments: [], onboardingComplete: false,
      onboardingChecklist: { profileComplete: false, departmentsSetup: false, employeesInvited: false, configComplete: false, firstProjectCreated: false },
      ...c.profile,
    },
    roles: roles.map(r => ({ id: r.id, name: r.name, description: '', isCustom: false,
      permissions: r.permissions, modules: r.modules, projectScope: 'all' })),
  };
}

async function startSession(res: Response, userId: string) {
  const token = randomBytes(32).toString('hex');
  const s = await db.query('INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1,$2,$3) RETURNING id',
    [userId, hash(token), new Date(Date.now() + week)]);
  res.cookie('session', token, { ...cookie, maxAge: week });
  res.json(await payload(userId, s.rows[0].id));
}

export const registerCompany = [limit, wrap(async (req, res) => {
  const b = req.body ?? {};
  const { adminName: name, adminEmail: email, password } = b;
  const { name: companyName, ...profile } = b.company ?? {};
  if (![name, email, password, companyName].every(v => typeof v === 'string' && v.trim()) || password.length < 8)
    return res.status(422).json({ message: 'Name, email, company name and a password of 8+ characters are required.' });
  const passwordHash = await bcrypt.hash(password, 12);
  const client = await db.connect();
  let userId: string;
  try {
    await client.query('BEGIN');
    const c = await client.query('INSERT INTO companies (name, profile) VALUES ($1,$2) RETURNING id', [companyName.trim(), profile]);
    const u = await client.query(
      "INSERT INTO users (company_id,name,email,password_hash,account_type,title) VALUES ($1,$2,$3,$4,'company','CEO') RETURNING id",
      [c.rows[0].id, name.trim(), email.trim().toLowerCase(), passwordHash]);
    userId = u.rows[0].id;
    await client.query('UPDATE users SET phone=$1 WHERE id=$2', [String(b.adminPhone ?? ''), userId]);
    await client.query("INSERT INTO roles VALUES ($1,'ceo','Chief Executive Officer',$2,$3)", [c.rows[0].id, PERMISSIONS, MODULES]);
    await client.query("INSERT INTO user_roles VALUES ($1,'ceo')", [userId]);
    await client.query('COMMIT');
  } catch (err: any) {
    await client.query('ROLLBACK');
    if (err.code === '23505') return res.status(422).json({ message: 'That email is already registered.' });
    throw err;
  } finally {
    client.release();
  }
  await startSession(res, userId);
})];

auth.post('/login', limit, wrap(async (req, res) => {
  const { email, password } = req.body ?? {};
  const u = (await db.query('SELECT * FROM users WHERE email=$1', [String(email ?? '').trim().toLowerCase()])).rows[0];
  if (!u || u.status !== 'active' || !(await bcrypt.compare(String(password ?? ''), u.password_hash)))
    return res.status(401).json({ message: 'Invalid email or password.' });
  await startSession(res, u.id);
}));

auth.get('/me', wrap(async (req, res) => {
  const s = (await db.query(
    "SELECT s.id, s.user_id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.status='active'",
    [hash(req.cookies.session ?? '')])).rows[0];
  if (!s) return res.status(401).json({ message: 'Please sign in.' });
  res.json(await payload(s.user_id, s.id));
}));

auth.post('/logout', wrap(async (req, res) => {
  await db.query('DELETE FROM sessions WHERE token_hash=$1', [hash(req.cookies.session ?? '')]);
  res.clearCookie('session', cookie).status(204).end();
}));


