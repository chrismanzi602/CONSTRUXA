import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import { Router, Request } from 'express';
import jwt from 'jsonwebtoken';
import { db } from './db.js';
import { sendMail } from './mail.js';
import { BUILT_IN_ROLES } from './roles.js';

export const supplierApi = Router();

async function who(req: Request) {
  try {
    const t: any = jwt.verify((req.headers.authorization ?? '').replace('Bearer ', ''), process.env.JWT_SECRET!);
    return (await db.query(
      `SELECT u.*, ARRAY(SELECT unnest(r.permissions) FROM user_roles ur JOIN roles r ON r.id=ur.role_id AND r.company_id=u.company_id WHERE ur.user_id=u.id) AS permissions
       FROM users u JOIN sessions s ON s.user_id=u.id
       WHERE u.id=$1 AND s.id=$2 AND s.expires_at>now() AND u.status='active'`, [t.sub, t.sid])).rows[0];
  } catch { return undefined; }
}

const toQuote = (x: any) => ({ ...x.quote, id: x.id, requestId: x.request_id, supplierId: x.supplier_id });

supplierApi.get('/workspace/bootstrap', async (req, res, next) => {
  try {
    const u = await who(req);
    if (!u) return next();
    if (u.account_type !== 'supplier') {
      if (!u.permissions.includes('procurement.manage_rfq')) return next();
      const q = await db.query(
        `SELECT f.* FROM rfqs f JOIN material_requests m ON m.id=f.request_id
         WHERE m.company_id=$1 AND f.status='quoted'`, [u.company_id]);
      const send = res.json.bind(res);
      res.json = ((body: any) => send({ ...body, quotations: q.rows.map(toQuote) })) as typeof res.json;
      return next();
    }
    const r = await db.query(
      `SELECT f.*, m.code, m.data, c.name AS company FROM rfqs f
       JOIN material_requests m ON m.id=f.request_id JOIN companies c ON c.id=m.company_id
       WHERE f.supplier_id=$1`, [u.id]);
    res.json({
      roles: BUILT_IN_ROLES.filter(x => x.id === 'supplier'),
      suppliers: [{ id: u.id, businessName: u.name, registrationNumber: '', location: '', contactName: u.name,
        email: u.email, phone: u.phone, categories: [], deliveryCapability: '', verificationStatus: 'pending_review',
        products: [], documents: [] }],
      materialRequests: r.rows.filter(x => x.status === 'sent').map(x => ({
        id: x.request_id, code: x.code, materialName: x.data.materialName,
        specification: `${x.data.specification} (from ${x.company})`,
        quantity: x.data.quantity, unit: x.data.unit, neededBy: x.data.neededBy })),
      quotations: r.rows.filter(x => x.status === 'quoted').map(toQuote),
    });
  } catch (err) { next(err); }
});

supplierApi.post('/procurement/rfq', async (req, res, next) => {
  try {
    const u = await who(req);
    if (!u) return res.status(401).json({ message: 'Please sign in.' });
    if (!u.permissions.includes('procurement.manage_rfq')) return res.status(403).json({ message: 'You do not have permission.' });
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const m = (await db.query('SELECT * FROM material_requests WHERE id::text=$1 AND company_id=$2', [req.body?.requestId, u.company_id])).rows[0];
    if (!m || !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email) || !['manager_approved', 'rfq_sent', 'quotes_received'].includes(m.data.stage))
      return res.status(422).json({ message: 'Enter one valid email for an approved request.' });

    let s = (await db.query('SELECT * FROM users WHERE email=$1', [email])).rows[0];
    if (s && s.account_type !== 'supplier')
      return res.status(422).json({ message: 'That email belongs to a company account. Use another one.' });
    let link = `Sign in: ${process.env.FRONTEND_URL}/login\nNo password yet? Use "Forgot password" on that page.`;
    if (!s) {
      s = (await db.query(
        "INSERT INTO users (name,email,password_hash,title,account_type) VALUES ($1,$2,$3,'Supplier','supplier') RETURNING *",
        [email.split('@')[0], email, await bcrypt.hash(randomBytes(32).toString('hex'), 12)])).rows[0];
      const token = randomBytes(32).toString('hex');
      await db.query("INSERT INTO password_resets VALUES ($1,$2,now() + interval '48 hours')",
        [s.id, createHash('sha256').update(token).digest('hex')]);
      link = `Set your password (valid 48 hours): ${process.env.FRONTEND_URL}/activate-account?token=${token}`;
    }
    await db.query('INSERT INTO rfqs (request_id, supplier_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [m.id, s.id]);
    if (m.data.stage === 'manager_approved')
      await db.query(`UPDATE material_requests SET data = data || '{"stage":"rfq_sent"}'::jsonb WHERE id=$1`, [m.id]);
    await sendMail(email, `Request for quotation ${m.code}`,
      `${u.name} asks for your price:\n${m.data.materialName}, ${m.data.quantity} ${m.data.unit}\n\n${link}`);
    res.json({ message: 'RFQ sent.' });
  } catch (err) { next(err); }
});

supplierApi.post('/suppliers/quotations', async (req, res, next) => {
  try {
    const u = await who(req);
    if (!u || u.account_type !== 'supplier') return res.status(403).json({ message: 'Suppliers only.' });
    const b = req.body ?? {};
    const x = (await db.query(
      `SELECT f.id, f.request_id, m.data FROM rfqs f JOIN material_requests m ON m.id=f.request_id
       WHERE f.request_id::text=$1 AND f.supplier_id=$2 AND f.status='sent'`, [b.requestId, u.id])).rows[0];
    const unitPrice = Number(b.unitPrice);
    const deliveryCost = Number(b.deliveryCost);
    if (!x || !(unitPrice > 0) || !(deliveryCost >= 0))
      return res.status(422).json({ message: 'Enter a valid price for an open request.' });
    const quote = {
      supplierName: u.name, materialName: x.data.materialName, specificationMatch: b.specificationMatch ?? 'exact',
      specNotes: String(b.specNotes ?? ''), quantity: x.data.quantity, unit: x.data.unit, unitPrice, deliveryCost,
      totalPrice: unitPrice * x.data.quantity + deliveryCost, deliveryDays: Number(b.deliveryDays) || 0,
      availability: 'in_stock', validUntil: b.validUntil ?? '', qualityCertification: 'Pending review',
      submittedAt: new Date().toISOString(), status: 'submitted',
    };
    const saved = (await db.query("UPDATE rfqs SET status='quoted', quote=$1 WHERE id=$2 RETURNING *", [quote, x.id])).rows[0];
    await db.query(`UPDATE material_requests SET data = data || '{"stage":"quotes_received"}'::jsonb WHERE id=$1`, [x.request_id]);
    res.status(201).json(toQuote(saved));
  } catch (err) { next(err); }
});

supplierApi.post('/suppliers/rfqs/:id/decline', async (req, res, next) => {
  try {
    const u = await who(req);
    if (!u || u.account_type !== 'supplier') return res.status(403).json({ message: 'Suppliers only.' });
    await db.query("UPDATE rfqs SET status='declined' WHERE request_id::text=$1 AND supplier_id=$2 AND status='sent'", [req.params.id, u.id]);
    res.json({ message: 'Declined.' });
  } catch (err) { next(err); }
});
