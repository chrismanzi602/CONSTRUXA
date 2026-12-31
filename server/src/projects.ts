import { BUILT_IN_ROLES } from './roles.js';
import { sendInvite } from './invites.js';
import { randomBytes } from 'crypto';
import { Router, RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { db } from './db.js';

export const api = Router();

const signedIn: RequestHandler = async (req, res, next) => {
  let token: any;
  try {
    token = jwt.verify((req.headers.authorization ?? '').replace('Bearer ', ''), process.env.JWT_SECRET!);
  } catch {
    return res.status(401).json({ message: 'Please sign in.' });
  }
  try {
    const u = (await db.query(
      `SELECT u.id, u.name, u.company_id,
         ARRAY(SELECT unnest(r.permissions) FROM user_roles ur JOIN roles r ON r.id=ur.role_id AND r.company_id=u.company_id WHERE ur.user_id=u.id) AS permissions
       FROM users u JOIN sessions s ON s.user_id=u.id
       WHERE u.id=$1 AND s.id=$2 AND s.expires_at>now() AND u.status='active'`,
      [token.sub, token.sid])).rows[0];
    if (!u) return res.status(401).json({ message: 'Please sign in.' });
    res.locals.user = u;
    next();
  } catch (err) { next(err); }
};

const can = (permission: string): RequestHandler => (_req, res, next) =>
  res.locals.user.permissions.includes(permission) ? next() : res.status(403).json({ message: 'You do not have permission.' });

const toProject = (row: any) => ({ ...row.data, id: row.id, code: row.code, lastUpdated: row.updated_at });

async function listProjects(companyId: string) {
  const r = await db.query('SELECT * FROM projects WHERE company_id=$1 ORDER BY updated_at DESC', [companyId]);
  return r.rows.map(toProject);
}

api.get('/workspace/bootstrap', signedIn, async (_req, res, next) => {
  try {
    const u = res.locals.user;
    res.json({ invoices: await invoicesFor(u), roles: await rolesFor(u.company_id), expenses: await expensesFor(u), approvals: [...await approvalsFor(u), ...await requestApprovalsFor(u)], materialRequests: await requestsFor(u), employees: u.permissions.includes('workforce.view') ? (await listEmployees(u.company_id)).map(e => u.permissions.some((p: string) => p.endsWith('.payroll')) ? e : { ...e, monthlySalary: undefined }) : [], tasks: u.permissions.includes('tasks.view') ? await visibleTasks(u) : [], projects: u.permissions.includes('projects.view') ? await projectsFor(u) : [] });
  } catch (err) { next(err); }
});

api.get('/projects', signedIn, can('projects.view'), async (req, res, next) => {
  try {
    const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
    const pageSize = Math.min(100, Math.max(1, Math.floor(Number(req.query.pageSize)) || 20));
    const all = await projectsFor(res.locals.user);
    res.json({ items: all.slice((page - 1) * pageSize, page * pageSize), total: all.length, page, pageSize });
  } catch (err) { next(err); }
});

api.post('/projects', signedIn, can('projects.create'), async (req, res, next) => {
  try {
    const u = res.locals.user;
    const b = req.body ?? {};
    const budget = Number(b.budget ?? 0);
    if (typeof b.name !== 'string' || !b.name.trim() || !Number.isFinite(budget) || budget < 0)
      return res.status(422).json({ message: 'A project name and a valid budget are required.' });
    const data = {
      name: b.name.trim(), budget,
      client: b.client ?? '', location: b.location ?? '', classification: b.classification ?? '',
      description: b.description ?? '', managerId: b.managerId || u.id, managerName: b.managerName || u.name,
      teamMemberIds: b.teamMemberIds ?? [], status: b.status ?? 'planning',
      progress: Number(b.progress) || 0, plannedProgress: Number(b.plannedProgress) || 0,
      startDate: b.startDate ?? '', expectedCompletion: b.expectedCompletion ?? '', riskLevel: b.riskLevel ?? 'low',
      spent: 0, committed: 0, revenue: 0, materialCost: 0, laborCost: 0, equipmentCost: 0, subcontractorCost: 0,
      milestones: [],
    };
    const code = 'PRJ-' + randomBytes(3).toString('hex').toUpperCase();
    const r = await db.query('INSERT INTO projects (company_id, code, data) VALUES ($1,$2,$3) RETURNING *', [u.company_id, code, data]);
    res.status(201).json(toProject(r.rows[0]));
  } catch (err) { next(err); }
});

const toTask = (row: any) => ({ ...row.data, id: row.id, code: row.code, projectId: row.project_id });
const STATUSES = ['not_started', 'in_progress', 'under_review', 'completed', 'delayed', 'cancelled'];
const isId = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);

async function listTasks(companyId: string) {
  const r = await db.query('SELECT * FROM tasks WHERE company_id=$1 ORDER BY created_at DESC', [companyId]);
  return r.rows.map(toTask);
}

api.get('/tasks', signedIn, can('tasks.view'), async (req, res, next) => {
  try {
    const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
    const pageSize = Math.min(100, Math.max(1, Math.floor(Number(req.query.pageSize)) || 20));
    const all = await visibleTasks(res.locals.user);
    res.json({ items: all.slice((page - 1) * pageSize, page * pageSize), total: all.length, page, pageSize });
  } catch (err) { next(err); }
});

api.post('/tasks', signedIn, can('tasks.manage'), async (req, res, next) => {
  try {
    const u = res.locals.user;
    const b = req.body ?? {};
    const project = isId(b.projectId)
      ? (await db.query('SELECT * FROM projects WHERE id=$1 AND company_id=$2', [b.projectId, u.company_id])).rows[0]
      : undefined;
    if (!project || !(await visibleProjects(u)).some(p => p.id === project.id) || typeof b.title !== 'string' || !b.title.trim())
      return res.status(422).json({ message: 'A task title and a valid project are required.' });
    const data = {
      title: b.title.trim(), description: b.description ?? '', projectName: project.data.name,
      assigneeId: b.assigneeId || u.id, assigneeName: b.assigneeName || u.name,
      priority: b.priority ?? 'medium', status: STATUSES.includes(b.status) ? b.status : 'not_started',
      startDate: b.startDate ?? '', dueDate: b.dueDate ?? '', progress: Number(b.progress) || 0,
      attachments: [], comments: [],
    };
    const code = 'TSK-' + randomBytes(3).toString('hex').toUpperCase();
    const r = await db.query('INSERT INTO tasks (company_id, project_id, code, data) VALUES ($1,$2,$3,$4) RETURNING *',
      [u.company_id, project.id, code, data]);
    res.status(201).json(toTask(r.rows[0]));
  } catch (err) { next(err); }
});

async function ownTask(id: unknown, u: any) {
  if (!isId(id)) return undefined;
  const t = (await db.query('SELECT * FROM tasks WHERE id=$1 AND company_id=$2', [id, u.company_id])).rows[0];
  const allowed = t && (u.permissions.includes('tasks.manage') ||
    (u.permissions.includes('tasks.update_own') && t.data.assigneeId === u.id));
  return allowed && (await visibleTasks(u)).some(x => x.id === t.id) ? t : undefined;
}

api.patch('/tasks/:id/status', signedIn, async (req, res, next) => {
  try {
    const t = await ownTask(req.params.id, res.locals.user);
    if (!t) return res.status(404).json({ message: 'Task not found.' });
    const { status } = req.body ?? {};
    if (!STATUSES.includes(status)) return res.status(422).json({ message: 'Invalid status.' });
    const r = await db.query("UPDATE tasks SET data = data || jsonb_build_object('status', $1::text) WHERE id=$2 RETURNING *", [status, t.id]);
    res.json(toTask(r.rows[0]));
  } catch (err) { next(err); }
});

api.post('/tasks/:id/comments', signedIn, async (req, res, next) => {
  try {
    const u = res.locals.user;
    const t = await ownTask(req.params.id, u);
    if (!t) return res.status(404).json({ message: 'Task not found.' });
    const text = String(req.body?.text ?? '').trim();
    if (!text) return res.status(422).json({ message: 'Comment cannot be empty.' });
    const title = (await db.query('SELECT title FROM users WHERE id=$1', [u.id])).rows[0].title;
    const comment = { id: randomBytes(8).toString('hex'), author: u.name, role: title, text, timestamp: new Date().toISOString() };
    const r = await db.query("UPDATE tasks SET data = jsonb_set(data, '{comments}', (data->'comments') || $1::jsonb) WHERE id=$2 RETURNING *",
      [JSON.stringify([comment]), t.id]);
    res.json(toTask(r.rows[0]));
  } catch (err) { next(err); }
});


const toEmployee = (row: any) => ({ ...row.data, id: row.id, employeeCode: row.code, email: row.email });

async function listEmployees(companyId: string) {
  const r = await db.query("SELECT * FROM employees WHERE company_id=$1 ORDER BY data->>'name'", [companyId]);
  return r.rows.map(toEmployee);
}

api.post('/employees/invite', signedIn, can('workforce.manage'), async (req, res, next) => {
  try {
    const b = req.body ?? {};
    const name = String(b.name ?? '').trim();
    const email = String(b.email ?? '').trim().toLowerCase();
    if (!name || !email.includes('@')) return res.status(422).json({ message: 'A name and valid email are required.' });
    const data = {
      name, phone: b.phone ?? '', position: b.position ?? '', department: b.department ?? '',
      roleIds: b.roleIds ?? [], assignedProjectIds: b.assignedProjectIds ?? [], status: 'invited',
      attendanceRate: 0, shift: b.shift ?? '', joinDate: b.joinDate ?? '', documents: [],
      monthlySalary: Number(b.monthlySalary) || 0,
    };
    const code = 'EMP-' + randomBytes(3).toString('hex').toUpperCase();
    const r = await db.query('INSERT INTO employees (company_id, email, code, data) VALUES ($1,$2,$3,$4) RETURNING *',
      [res.locals.user.company_id, email, code, data]);
    await sendInvite(r.rows[0]).catch(console.error);
    res.status(201).json(toEmployee(r.rows[0]));
  } catch (err: any) {
    if (err.code === '23505') return res.status(422).json({ message: 'That employee email already exists.' });
    next(err);
  }
});

api.patch('/employees/:id/status', signedIn, can('workforce.manage'), async (req, res, next) => {
  try {
    const { status } = req.body ?? {};
    if (!['active', 'on_leave', 'invited', 'inactive'].includes(status))
      return res.status(422).json({ message: 'Invalid status.' });
    const r = await db.query(
      "UPDATE employees SET data = data || jsonb_build_object('status', $1::text) WHERE id::text=$2 AND company_id=$3 RETURNING *",
      [status, req.params.id, res.locals.user.company_id]);
    if (!r.rows[0]) return res.status(404).json({ message: 'Employee not found.' });
    await db.query('UPDATE users SET status=$1 WHERE id=$2', [status === 'inactive' ? 'suspended' : 'active', r.rows[0].id]);
    res.json(toEmployee(r.rows[0]));
  } catch (err) { next(err); }
});



async function seesAll(userId: string) {
  const r = await db.query('SELECT role_id FROM user_roles WHERE user_id=$1', [userId]);
  return BUILT_IN_ROLES.some(role => role.projectScope === 'all' && r.rows.some(x => x.role_id === role.id));
}

async function visibleProjects(u: any) {
  const all = await listProjects(u.company_id);
  if (await seesAll(u.id)) return all;
  const tasks = await listTasks(u.company_id);
  const e = (await db.query('SELECT data FROM employees WHERE id=$1', [u.id])).rows[0];
  return all.filter(p => p.managerId === u.id || p.teamMemberIds?.includes(u.id) ||
    e?.data.assignedProjectIds?.includes(p.id) || tasks.some(t => t.projectId === p.id && t.assigneeId === u.id));
}

async function visibleTasks(u: any) {
  const all = await listTasks(u.company_id);
  if (await seesAll(u.id)) return all;
  const ids = u.permissions.includes('tasks.manage') ? (await visibleProjects(u)).map(p => p.id) : [];
  return all.filter(t => t.assigneeId === u.id || ids.includes(t.projectId));
}


const toExpense = (row: any) => ({ ...row.data, id: row.id, reference: row.code, projectId: row.project_id });

async function expensesFor(u: any) {
  if (!u.permissions.includes('finance.view')) return [];
  const ids = (await visibleProjects(u)).map(p => p.id);
  const r = await db.query('SELECT * FROM expenses WHERE company_id=$1 ORDER BY created_at DESC', [u.company_id]);
  return r.rows.filter(x => ids.includes(x.project_id)).map(toExpense);
}

async function projectsFor(u: any) {
  const projects = await visibleProjects(u);
  if (!u.permissions.includes('finance.view'))
    return projects.map(p => ({ ...p, budget: 0, spent: 0, committed: 0, revenue: 0, materialCost: 0, laborCost: 0, equipmentCost: 0, subcontractorCost: 0 }));
  const expenses = await expensesFor(u);
  const sum = (id: string, status: string) => expenses.filter(e => e.projectId === id && e.status === status).reduce((s, e) => s + e.amount, 0);
  return projects.map(p => ({ ...p, spent: sum(p.id, 'paid'), committed: sum(p.id, 'approved') }));
}

const toApproval = (e: any) => ({
  id: e.id, reference: e.reference, type: 'expense', title: e.description, description: e.category + ' expense',
  requester: e.submittedBy, projectId: e.projectId, projectName: e.projectName, amount: e.amount,
  supportingDocs: e.receiptName ? [e.receiptName] : [], submittedAt: e.date, requiredApproverRole: 'Finance approver',
  status: e.status === 'submitted' ? 'pending' : e.status === 'paid' ? 'approved' : e.status,
  history: e.history ?? [],
});

async function approvalsFor(u: any) {
  return u.permissions.includes('approvals.view') ? (await expensesFor(u)).map(toApproval) : [];
}

api.post('/finance/expenses', signedIn, can('finance.record_expense'), async (req, res, next) => {
  try {
    const u = res.locals.user;
    const b = req.body ?? {};
    const project = (await visibleProjects(u)).find(p => p.id === b.projectId);
    const amount = Number(b.amount);
    const description = String(b.description ?? '').trim();
    if (!project || !description || !Number.isFinite(amount) || amount <= 0)
      return res.status(422).json({ message: 'Project, description and an amount above zero are required.' });
    const data = {
      projectName: project.name, category: b.category ?? 'Materials', description, amount,
      date: b.date ?? new Date().toISOString().slice(0, 10), submittedBy: u.name, receiptName: b.receiptName,
      status: 'submitted', paymentRecorded: false, history: [],
    };
    const code = 'EXP-' + randomBytes(3).toString('hex').toUpperCase();
    const r = await db.query('INSERT INTO expenses (company_id, project_id, submitted_by, code, data) VALUES ($1,$2,$3,$4,$5) RETURNING *',
      [u.company_id, project.id, u.id, code, data]);
    res.status(201).json(toExpense(r.rows[0]));
  } catch (err) { next(err); }
});

api.post('/approvals/:id/decision', signedIn, can('approvals.decide'), async (req, res, next) => {
  try {
    const u = res.locals.user;
    const row = (await db.query('SELECT * FROM material_requests WHERE id::text=$1 AND company_id=$2', [req.params.id, u.company_id])).rows[0];
    if (!row) return next();
    const { decision, comment } = req.body ?? {};
    if (!['approved', 'rejected', 'changes_requested'].includes(decision))
      return res.status(422).json({ message: 'Invalid decision.' });
    const visible = (await visibleProjects(u)).some(p => p.id === row.project_id);
    const ceo = (await db.query("SELECT 1 FROM user_roles WHERE user_id=$1 AND role_id='ceo'", [u.id])).rowCount;
    if (!visible || !u.permissions.includes('projects.edit') || (!ceo && row.submitted_by === u.id))
      return res.status(403).json({ message: 'You cannot decide this request.' });
    const entry = { actor: u.name, action: decision, comment: String(comment ?? ''), timestamp: new Date().toISOString() };
    const r = await db.query(
      `UPDATE material_requests SET data = data || jsonb_build_object('approval', $1::text, 'stage', $2::text, 'history', (data->'history') || $3::jsonb)
       WHERE id=$4 AND data->>'approval'='pending' RETURNING *`,
      [decision, decision === 'approved' ? 'manager_approved' : 'requested', JSON.stringify([entry]), row.id]);
    if (!r.rows[0]) return res.status(422).json({ message: 'This request was already decided.' });
    res.json(requestApproval(toRequest(r.rows[0])));
  } catch (err) { next(err); }
});

api.post('/approvals/:id/decision', signedIn, can('approvals.decide'), can('finance.approve'), async (req, res, next) => {
  try {
    const u = res.locals.user;
    const { decision, comment } = req.body ?? {};
    if (!['approved', 'rejected', 'changes_requested'].includes(decision))
      return res.status(422).json({ message: 'Invalid decision.' });
    const own = (await db.query("SELECT 1 FROM user_roles WHERE user_id=$1 AND role_id='ceo'", [u.id])).rowCount;
    const entry = { actor: u.name, action: decision, comment: String(comment ?? ''), timestamp: new Date().toISOString() };
    const r = await db.query(
      `UPDATE expenses SET data = data || jsonb_build_object('status', $1::text, 'history', (data->'history') || $2::jsonb)
       WHERE id::text=$3 AND company_id=$4 AND data->>'status'='submitted' AND ($5::boolean OR submitted_by<>$6) RETURNING *`,
      [decision, JSON.stringify([entry]), req.params.id, u.company_id, Boolean(own), u.id]);
    if (!r.rows[0]) return res.status(422).json({ message: 'Already decided, not found, or you submitted it yourself.' });
    res.json(toApproval(toExpense(r.rows[0])));
  } catch (err) { next(err); }
});

api.post('/finance/expenses/:id/payments', signedIn, can('finance.payments'), async (req, res, next) => {
  try {
    const r = await db.query(
      `UPDATE expenses SET data = data || '{"status":"paid","paymentRecorded":true}'::jsonb
       WHERE id::text=$1 AND company_id=$2 AND data->>'status'='approved' RETURNING *`,
      [req.params.id, res.locals.user.company_id]);
    if (!r.rows[0]) return res.status(422).json({ message: 'Only approved, unpaid expenses can be paid.' });
    res.json(toExpense(r.rows[0]));
  } catch (err) { next(err); }
});

async function rolesFor(companyId: string) {
  const r = await db.query('SELECT id, permissions, modules FROM roles WHERE company_id=$1', [companyId]);
  return BUILT_IN_ROLES.map(role => ({ ...role, ...r.rows.find(x => x.id === role.id) }));
}

const toInvoice = (row: any) => ({ ...row.data, id: row.id, invoiceNumber: row.code, projectId: row.project_id });

async function invoicesFor(u: any) {
  if (!u.permissions.includes('finance.view')) return [];
  const ids = (await visibleProjects(u)).map(p => p.id);
  const r = await db.query('SELECT * FROM invoices WHERE company_id=$1 ORDER BY created_at DESC', [u.company_id]);
  return r.rows.filter(x => ids.includes(x.project_id)).map(toInvoice);
}

api.post('/finance/invoices', signedIn, can('finance.invoices'), async (req, res, next) => {
  try {
    const u = res.locals.user;
    const b = req.body ?? {};
    const project = (await visibleProjects(u)).find(p => p.id === b.projectId);
    const amount = Number(b.amount);
    const counterparty = String(b.counterparty ?? '').trim();
    if (!project || !counterparty || !Number.isFinite(amount) || amount <= 0 || !['receivable', 'payable'].includes(b.type))
      return res.status(422).json({ message: 'Type, project, counterparty and an amount above zero are required.' });
    const data = {
      type: b.type, counterparty, projectName: project.name, amount,
      issueDate: b.issueDate ?? new Date().toISOString().slice(0, 10), dueDate: b.dueDate ?? '',
      status: 'draft', paidAmount: 0, description: b.description ?? '',
    };
    const code = 'INV-' + randomBytes(3).toString('hex').toUpperCase();
    const r = await db.query('INSERT INTO invoices (company_id, project_id, code, data) VALUES ($1,$2,$3,$4) RETURNING *',
      [u.company_id, project.id, code, data]);
    res.status(201).json(toInvoice(r.rows[0]));
  } catch (err) { next(err); }
});

function toRequest(row: any) {
  return { ...row.data, id: row.id, code: row.code, projectId: row.project_id };
}

async function requestsFor(u: any) {
  if (!u.permissions.includes('procurement.view')) return [];
  const ids = (await visibleProjects(u)).map(p => p.id);
  const r = await db.query('SELECT * FROM material_requests WHERE company_id=$1 ORDER BY created_at DESC', [u.company_id]);
  return r.rows.filter(x => ids.includes(x.project_id)).map(toRequest);
}

function requestApproval(r: any) {
  return {
    id: r.id, reference: r.code, type: 'material_request', title: `${r.materialName} (${r.quantity} ${r.unit})`,
    description: r.specification, requester: r.requestedBy, projectId: r.projectId, projectName: r.projectName,
    amount: r.estimatedTotal, supportingDocs: [], submittedAt: r.createdAt,
    requiredApproverRole: 'Project Manager or CEO', status: r.approval, history: r.history,
  };
}

async function requestApprovalsFor(u: any) {
  return u.permissions.includes('approvals.view') ? (await requestsFor(u)).map(requestApproval) : [];
}

api.post('/procurement/requests', signedIn, can('procurement.request_material'), async (req, res, next) => {
  try {
    const u = res.locals.user;
    const b = req.body ?? {};
    const project = (await visibleProjects(u)).find(p => p.id === b.projectId);
    const quantity = Number(b.quantity);
    const estimatedTotal = Number(b.estimatedTotal ?? 0);
    const materialName = String(b.materialName ?? '').trim();
    if (!project || !materialName || !(quantity > 0) || !(estimatedTotal >= 0))
      return res.status(422).json({ message: 'Project, material name and a quantity above zero are required.' });
    const data = {
      projectName: project.name, requestedBy: u.name, materialName, specification: b.specification ?? '',
      quantity, unit: b.unit ?? 'Unit', neededBy: b.neededBy ?? '', estimatedTotal, notes: b.notes ?? '',
      stage: 'requested', createdAt: new Date().toISOString().slice(0, 10), approval: 'pending', history: [],
    };
    const code = 'MR-' + randomBytes(3).toString('hex').toUpperCase();
    const r = await db.query('INSERT INTO material_requests (company_id, project_id, submitted_by, code, data) VALUES ($1,$2,$3,$4,$5) RETURNING *',
      [u.company_id, project.id, u.id, code, data]);
    res.status(201).json(toRequest(r.rows[0]));
  } catch (err) { next(err); }
});
