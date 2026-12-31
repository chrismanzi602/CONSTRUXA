import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../core/errors';
import { assertProjectInScope, clientAuditContext, getProjectScope, roundMoney, shortCode, todayIsoDate } from '../../core/helpers';
import { parsePaginationQuery } from '../../core/pagination';
import { sendSuccess } from '../../core/response';
import { authenticate } from '../../middleware/authenticate';
import { requireAccountTypes, requireAnyPermission } from '../../middleware/authorize';
import { requireCompanyTenant } from '../../middleware/tenantScope';
import { validateRequest } from '../../middleware/validate';
import { getRepositories, getUnitOfWork } from '../../repositories/registry';
import { recordAuditEvent } from '../audit/audit.service';

export const financeRouter = Router();

financeRouter.use(authenticate, requireAccountTypes('company'), requireCompanyTenant);

const createExpenseSchema = z.object({
  projectId: z.string().trim().min(1).max(120),
  category: z.enum(['Materials', 'Labor', 'Equipment', 'Subcontractor', 'Permits', 'Transport', 'Site Ops']),
  description: z.string().trim().min(2).max(500),
  amount: z.number().positive().max(1e11),
  date: z.string().trim().min(4).max(30).optional(),
  receiptName: z.string().trim().max(200).optional(),
  notes: z.string().trim().max(1000).optional(),
});

const createInvoiceSchema = z.object({
  type: z.enum(['receivable', 'payable']),
  counterparty: z.string().trim().min(2).max(160),
  projectId: z.string().trim().min(1).max(120),
  amount: z.number().positive().max(1e11),
  issueDate: z.string().trim().min(4).max(30).optional(),
  dueDate: z.string().trim().min(4).max(30),
  description: z.string().trim().min(2).max(500),
});

const budgetRevisionSchema = z.object({
  projectId: z.string().trim().min(1).max(120),
  proposedBudget: z.number().positive().max(1e12),
  reason: z.string().trim().min(5).max(1000),
});

// GET /api/v1/finance/overview
financeRouter.get('/overview', requireAnyPermission('finance.view'), async (req, res, next) => {
  try {
    const companyId = req.auth!.companyId!;
    const scope = getProjectScope(req);
    const repos = getRepositories();
    const [cashFlowSeries, bankAccounts, expensesPage, invoicesPage, projectsPage] = await Promise.all([
      repos.finance.getCashFlowSeries(companyId),
      repos.finance.listBankAccounts(companyId),
      repos.finance.listExpenses(companyId, scope),
      repos.finance.listInvoices(companyId, scope),
      repos.projects.list(companyId, scope, { page: 1, pageSize: 100, sortBy: 'name', sortOrder: 'asc' }),
    ]);

    const totalBudget = roundMoney(projectsPage.items.reduce((sum, p) => sum + p.budget, 0));
    const totalSpent = roundMoney(projectsPage.items.reduce((sum, p) => sum + p.spent, 0));
    const totalCommitted = roundMoney(projectsPage.items.reduce((sum, p) => sum + p.committed, 0));
    const totalCash = roundMoney(bankAccounts.reduce((sum, b) => sum + b.balance, 0));
    const pendingExpensesTotal = roundMoney(
      expensesPage.items.filter((e) => e.status === 'submitted').reduce((sum, e) => sum + e.amount, 0)
    );
    const receivablesTotal = roundMoney(
      invoicesPage.items.filter((i) => i.type === 'receivable' && i.status !== 'paid').reduce((sum, i) => sum + (i.amount - i.paidAmount), 0)
    );

    sendSuccess(
      res,
      {
        summary: {
          totalBudget,
          totalSpent,
          totalCommitted,
          remainingBudget: roundMoney(totalBudget - totalSpent - totalCommitted),
          totalCash,
          pendingExpensesTotal,
          receivablesTotal,
        },
        cashFlowSeries,
        bankAccounts,
      },
      'Finance overview retrieved successfully.'
    );
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/finance/cash-flow
financeRouter.get('/cash-flow', requireAnyPermission('finance.view'), async (req, res, next) => {
  try {
    const series = await getRepositories().finance.getCashFlowSeries(req.auth!.companyId!);
    sendSuccess(res, series, 'Cash flow series retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/finance/expenses
financeRouter.get('/expenses', requireAnyPermission('finance.view'), async (req, res, next) => {
  try {
    const pagination = parsePaginationQuery(req.query as Record<string, unknown>, ['date', 'amount', 'status']);
    const result = await getRepositories().finance.listExpenses(req.auth!.companyId!, getProjectScope(req), pagination);
    sendSuccess(res, result, 'Expenses retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/finance/expenses
// Business rule: ALWAYS starts as 'submitted' with paymentRecorded: false, and creates a linked approval item.
financeRouter.post(
  '/expenses',
  requireAnyPermission('finance.record_expense'),
  validateRequest({ body: createExpenseSchema }),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof createExpenseSchema>;
      const companyId = req.auth!.companyId!;
      const project = await assertProjectInScope(companyId, body.projectId, req);
      const amount = roundMoney(body.amount);
      const reference = shortCode('EXP');

      const expense = await getUnitOfWork().withTransaction(async (tx) => {
        const created = await tx.finance.createExpense(companyId, {
          reference,
          projectId: project.id,
          projectName: project.name,
          category: body.category,
          description: body.description,
          amount,
          date: body.date || todayIsoDate(),
          submittedBy: req.auth!.user.name,
          receiptName: body.receiptName,
          status: 'submitted',
          paymentRecorded: false,
          notes: body.notes,
        });

        await tx.approvals.create(companyId, {
          reference: shortCode('APR'),
          type: 'expense',
          title: `Expense Approval: ${reference}`,
          description: body.description,
          requester: req.auth!.user.name,
          projectId: project.id,
          projectName: project.name,
          amount,
          supportingDocs: body.receiptName ? [body.receiptName] : [],
          requiredApproverRole: 'finance_manager',
          status: 'pending',
          linkedEntityId: created.id,
          history: [
            {
              actor: req.auth!.user.name,
              action: 'submitted',
              comment: 'Expense submitted for financial review.',
              timestamp: new Date().toISOString(),
            },
          ],
        });

        await tx.audit.record({
          ...clientAuditContext(req),
          module: 'finance',
          action: 'EXPENSE_SUBMITTED',
          targetType: 'expense',
          targetId: created.id,
          severity: 'info',
          metadata: { reference, amount, projectId: project.id },
        });

        return created;
      });

      sendSuccess(res, expense, 'Expense submitted for approval.', 201);
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/finance/expenses/:id/payments
// Strict separation of duties: requires finance.payments, expense MUST be approved and NOT yet paid.
financeRouter.post('/expenses/:id/payments', requireAnyPermission('finance.payments'), async (req, res, next) => {
  try {
    const companyId = req.auth!.companyId!;
    const outcome = await getUnitOfWork().withTransaction(async (tx) => {
      const expense = await tx.finance.findExpenseById(companyId, req.params.id);
      if (!expense) {
        return {
          ok: false as const,
          error: new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Expense not found.' }),
        };
      }
      if (expense.paymentRecorded || expense.status === 'paid') {
        return {
          ok: false as const,
          error: new AppError({ statusCode: 409, code: 'CONFLICT', message: 'Payment has already been recorded for this expense.' }),
        };
      }
      if (expense.status !== 'approved') {
        return {
          ok: false as const,
          error: new AppError({
            statusCode: 409,
            code: 'CONFLICT',
            message: 'Expense must be approved before payment can be recorded.',
          }),
        };
      }

      const paid = await tx.finance.markExpensePaid(companyId, expense.id);
      if (!paid) {
        return {
          ok: false as const,
          error: new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Expense not found.' }),
        };
      }

      const project = await tx.projects.findById(companyId, expense.projectId);
      if (project) {
        await tx.projects.update(companyId, project.id, {
          spent: roundMoney(project.spent + expense.amount),
        });
      }

      await tx.audit.record({
        ...clientAuditContext(req),
        module: 'finance',
        action: 'EXPENSE_PAYMENT_RECORDED',
        targetType: 'expense',
        targetId: expense.id,
        severity: 'warning',
        metadata: { amount: expense.amount, reference: expense.reference },
      });

      return { ok: true as const, data: paid };
    });

    if (!outcome.ok) throw outcome.error;
    sendSuccess(res, outcome.data, 'Expense payment recorded successfully.');
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/finance/invoices
financeRouter.get('/invoices', requireAnyPermission('finance.view', 'finance.invoices'), async (req, res, next) => {
  try {
    const pagination = parsePaginationQuery(req.query as Record<string, unknown>, ['issueDate', 'dueDate', 'amount', 'status']);
    const result = await getRepositories().finance.listInvoices(req.auth!.companyId!, getProjectScope(req), pagination);
    sendSuccess(res, result, 'Invoices retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/finance/invoices
financeRouter.post(
  '/invoices',
  requireAnyPermission('finance.invoices'),
  validateRequest({ body: createInvoiceSchema }),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof createInvoiceSchema>;
      const companyId = req.auth!.companyId!;
      const project = await assertProjectInScope(companyId, body.projectId, req);

      const created = await getRepositories().finance.createInvoice(companyId, {
        invoiceNumber: shortCode('INV'),
        type: body.type,
        counterparty: body.counterparty,
        projectId: project.id,
        projectName: project.name,
        amount: roundMoney(body.amount),
        issueDate: body.issueDate || todayIsoDate(),
        dueDate: body.dueDate,
        status: 'draft',
        paidAmount: 0,
        description: body.description,
      });

      await recordAuditEvent({
        ...clientAuditContext(req),
        module: 'finance',
        action: 'INVOICE_CREATED',
        targetType: 'invoice',
        targetId: created.id,
        severity: 'info',
        metadata: { invoiceNumber: created.invoiceNumber, amount: created.amount, type: created.type },
      });

      sendSuccess(res, created, 'Invoice created successfully.', 201);
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/v1/finance/bank-accounts
financeRouter.get('/bank-accounts', requireAnyPermission('finance.view'), async (req, res, next) => {
  try {
    const accounts = await getRepositories().finance.listBankAccounts(req.auth!.companyId!);
    sendSuccess(res, accounts, 'Bank accounts retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/finance/budget-revisions
financeRouter.post(
  '/budget-revisions',
  requireAnyPermission('finance.manage_budget'),
  validateRequest({ body: budgetRevisionSchema }),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof budgetRevisionSchema>;
      const companyId = req.auth!.companyId!;
      const project = await assertProjectInScope(companyId, body.projectId, req);
      const proposedBudget = roundMoney(body.proposedBudget);
      const delta = roundMoney(proposedBudget - project.budget);

      const revision = await getUnitOfWork().withTransaction(async (tx) => {
        const created = await tx.finance.createBudgetRevision(companyId, {
          projectId: project.id,
          projectName: project.name,
          previousBudget: project.budget,
          proposedBudget,
          delta,
          reason: body.reason,
          requestedBy: req.auth!.user.name,
          status: 'pending_approval',
        });

        await tx.approvals.create(companyId, {
          reference: shortCode('APR'),
          type: 'budget_revision',
          title: `Budget Revision: ${project.name}`,
          description: body.reason,
          requester: req.auth!.user.name,
          projectId: project.id,
          projectName: project.name,
          amount: Math.abs(delta),
          supportingDocs: [],
          requiredApproverRole: 'ceo',
          status: 'pending',
          linkedEntityId: created.id,
          history: [
            {
              actor: req.auth!.user.name,
              action: 'requested',
              comment: `Budget revision from ${project.budget} to ${proposedBudget}.`,
              timestamp: new Date().toISOString(),
            },
          ],
        });

        await tx.audit.record({
          ...clientAuditContext(req),
          module: 'finance',
          action: 'BUDGET_REVISION_REQUESTED',
          targetType: 'budget_revision',
          targetId: created.id,
          severity: 'warning',
          metadata: { projectId: project.id, previousBudget: project.budget, proposedBudget, delta },
        });

        return created;
      });

      sendSuccess(res, revision, 'Budget revision submitted for executive approval.', 201);
    } catch (err) {
      next(err);
    }
  }
);
