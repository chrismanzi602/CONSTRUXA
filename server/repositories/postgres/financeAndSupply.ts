/**
 * CONSTRUXA — PostgreSQL Repositories: Finance, Procurement, Inventory & Workforce
 */

import type {
  BankAccountRecord,
  DamagedMaterialRecord,
  EmployeeRecord,
  ExpenseRecord,
  InvoiceRecord,
  LeaveRequest,
  MaterialItem,
  MaterialRequest,
  PayrollRecord,
  PerformanceReview,
  PurchaseOrder,
  RecruitmentCandidate,
  StockMovement,
  SupplierProfile,
  SupplierQuotation,
  TrainingRecord,
  WarehouseRecord,
} from '../../../src/types/construxa';
import type {
  BudgetRevisionRecord,
  CashFlowPoint,
  IFinanceRepository,
  IInventoryRepository,
  IProcurementRepository,
  IWorkforceRepository,
  RfqRecord,
} from '../contracts';
import {
  type DbExecutor,
  buildProjectScopeClause,
  exec,
  iso,
  isUuidLike,
  normalizePagination,
  num,
  resolveSortColumn,
} from './helpers';

export function createFinanceRepository(db: DbExecutor): IFinanceRepository {
  function mapExpense(r: Record<string, unknown>): ExpenseRecord {
    return {
      id: String(r.id),
      reference: String(r.reference ?? ''),
      projectId: String(r.project_id),
      projectName: String(r.project_name ?? ''),
      category: (r.category as ExpenseRecord['category']) || 'Site Ops',
      description: String(r.description ?? ''),
      amount: num(r.amount),
      date: String(r.expense_date ?? ''),
      submittedBy: String(r.submitted_by ?? ''),
      receiptName: r.receipt_name ? String(r.receipt_name) : undefined,
      status: (r.status as ExpenseRecord['status']) || 'submitted',
      paymentRecorded: Boolean(r.payment_recorded),
      notes: r.notes ? String(r.notes) : undefined,
    };
  }

  function mapInvoice(r: Record<string, unknown>): InvoiceRecord {
    return {
      id: String(r.id),
      invoiceNumber: String(r.invoice_number ?? ''),
      type: (r.type as InvoiceRecord['type']) || 'payable',
      counterparty: String(r.counterparty ?? ''),
      projectId: String(r.project_id),
      projectName: String(r.project_name ?? ''),
      amount: num(r.amount),
      issueDate: String(r.issue_date ?? ''),
      dueDate: String(r.due_date ?? ''),
      status: (r.status as InvoiceRecord['status']) || 'draft',
      paidAmount: num(r.paid_amount),
      description: String(r.description ?? ''),
    };
  }

  return {
    async listExpenses(companyId, scope, pagination) {
      const p = normalizePagination(pagination);
      if (!isUuidLike(companyId)) return { items: [], total: 0, page: p.page, pageSize: p.pageSize };
      const params: unknown[] = [companyId];
      const where = ['company_id = $1'];
      const sc = buildProjectScopeClause(scope, 'project_id::text', params);
      if (sc.empty) return { items: [], total: 0, page: p.page, pageSize: p.pageSize };
      if (sc.clause) where.push(sc.clause);
      if (p.search) {
        params.push(`%${p.search}%`);
        where.push(`(description ILIKE $${params.length} OR reference ILIKE $${params.length})`);
      }
      if (p.filters?.status) {
        params.push(String(p.filters.status));
        where.push(`status = $${params.length}`);
      }
      const whereSql = where.join(' AND ');
      const countRes = await exec<{ total: string }>(db, `SELECT COUNT(*)::text AS total FROM expenses WHERE ${whereSql}`, params, 'finance.countExpenses');
      const sortCol = resolveSortColumn(p.sortBy, { amount: 'amount', date: 'expense_date', status: 'status' }, 'created_at');
      const listParams = [...params, p.pageSize, (p.page - 1) * p.pageSize];
      const res = await exec<Record<string, unknown>>(
        db,
        `SELECT * FROM expenses WHERE ${whereSql} ORDER BY ${sortCol} ${p.sortOrder.toUpperCase()} LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams,
        'finance.listExpenses'
      );
      return { items: res.rows.map(mapExpense), total: num(countRes.rows[0]?.total), page: p.page, pageSize: p.pageSize };
    },

    async findExpenseById(companyId, expenseId) {
      if (!isUuidLike(companyId) || !isUuidLike(expenseId)) return null;
      const res = await exec<Record<string, unknown>>(
        db,
        `SELECT * FROM expenses WHERE id = $1 AND company_id = $2`,
        [expenseId, companyId],
        'finance.findExpenseById'
      );
      return res.rows[0] ? mapExpense(res.rows[0]) : null;
    },

    async createExpense(companyId, input) {
      const res = await exec<Record<string, unknown>>(
        db,
        `INSERT INTO expenses (
           company_id, project_id, project_name, reference, category, description,
           amount, expense_date, submitted_by, receipt_name, status, payment_recorded, notes
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
        [
          companyId, input.projectId, input.projectName, input.reference, input.category, input.description,
          input.amount, input.date, input.submittedBy, input.receiptName ?? null, input.status, Boolean(input.paymentRecorded), input.notes ?? null,
        ],
        'finance.createExpense'
      );
      return mapExpense(res.rows[0]);
    },

    async updateExpenseStatus(companyId, expenseId, status) {
      if (!isUuidLike(companyId) || !isUuidLike(expenseId)) return null;
      const res = await exec<Record<string, unknown>>(
        db,
        `UPDATE expenses SET status = $3 WHERE id = $1 AND company_id = $2 RETURNING *`,
        [expenseId, companyId, status],
        'finance.updateExpenseStatus'
      );
      return res.rows[0] ? mapExpense(res.rows[0]) : null;
    },

    async markExpensePaid(companyId, expenseId) {
      if (!isUuidLike(companyId) || !isUuidLike(expenseId)) return null;
      const res = await exec<Record<string, unknown>>(
        db,
        `UPDATE expenses SET status = 'paid', payment_recorded = true WHERE id = $1 AND company_id = $2 RETURNING *`,
        [expenseId, companyId],
        'finance.markExpensePaid'
      );
      const exp = res.rows[0];
      if (!exp) return null;
      await exec(
        db,
        `INSERT INTO payment_transactions (company_id, project_id, direction, amount, reference, metadata)
         VALUES ($1,$2,'outflow',$3,$4,$5::jsonb)`,
        [
          companyId,
          exp.project_id,
          num(exp.amount),
          `PAY-${String(exp.reference)}`,
          JSON.stringify({ expenseId }),
        ],
        'finance.markExpensePaid.ledger'
      );
      return mapExpense(exp);
    },

    async listInvoices(companyId, scope, pagination) {
      const p = normalizePagination(pagination);
      if (!isUuidLike(companyId)) return { items: [], total: 0, page: p.page, pageSize: p.pageSize };
      const params: unknown[] = [companyId];
      const where = ['company_id = $1'];
      const sc = buildProjectScopeClause(scope, 'project_id::text', params);
      if (sc.empty) return { items: [], total: 0, page: p.page, pageSize: p.pageSize };
      if (sc.clause) where.push(sc.clause);
      if (p.search) {
        params.push(`%${p.search}%`);
        where.push(`(invoice_number ILIKE $${params.length} OR counterparty ILIKE $${params.length})`);
      }
      const whereSql = where.join(' AND ');
      const countRes = await exec<{ total: string }>(db, `SELECT COUNT(*)::text AS total FROM invoices WHERE ${whereSql}`, params, 'finance.countInvoices');
      const listParams = [...params, p.pageSize, (p.page - 1) * p.pageSize];
      const res = await exec<Record<string, unknown>>(
        db,
        `SELECT * FROM invoices WHERE ${whereSql} ORDER BY created_at DESC LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams,
        'finance.listInvoices'
      );
      return { items: res.rows.map(mapInvoice), total: num(countRes.rows[0]?.total), page: p.page, pageSize: p.pageSize };
    },

    async createInvoice(companyId, input) {
      const res = await exec<Record<string, unknown>>(
        db,
        `INSERT INTO invoices (
           company_id, project_id, project_name, invoice_number, type, counterparty,
           amount, paid_amount, issue_date, due_date, status, description
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
        [
          companyId, input.projectId, input.projectName, input.invoiceNumber, input.type, input.counterparty,
          input.amount, input.paidAmount ?? 0, input.issueDate, input.dueDate, input.status, input.description,
        ],
        'finance.createInvoice'
      );
      return mapInvoice(res.rows[0]);
    },

    async listBankAccounts(companyId) {
      if (!isUuidLike(companyId)) return [];
      const res = await exec<Record<string, unknown>>(
        db,
        `SELECT * FROM financial_accounts WHERE company_id = $1 ORDER BY account_name ASC`,
        [companyId],
        'finance.listBankAccounts'
      );
      return res.rows.map((r): BankAccountRecord => ({
        id: String(r.id),
        accountName: String(r.account_name ?? ''),
        bankName: String(r.bank_name ?? ''),
        accountNumberMasked: String(r.account_number_masked ?? ''),
        currency: String(r.currency ?? 'USD').trim(),
        balance: num(r.balance),
        accountType: (r.account_type as BankAccountRecord['accountType']) || 'Operating',
        lastReconciled: String(r.last_reconciled ?? ''),
      }));
    },

    async listBudgetRevisions(companyId, scope) {
      if (!isUuidLike(companyId)) return [];
      const params: unknown[] = [companyId];
      const where = ['company_id = $1'];
      const sc = buildProjectScopeClause(scope, 'project_id::text', params);
      if (sc.empty) return [];
      if (sc.clause) where.push(sc.clause);
      const res = await exec<Record<string, unknown>>(
        db,
        `SELECT * FROM budget_revisions WHERE ${where.join(' AND ')} ORDER BY created_at DESC`,
        params,
        'finance.listBudgetRevisions'
      );
      return res.rows.map((r): BudgetRevisionRecord => ({
        id: String(r.id),
        companyId: String(r.company_id),
        projectId: String(r.project_id),
        projectName: String(r.project_name ?? ''),
        previousBudget: num(r.previous_budget),
        proposedBudget: num(r.proposed_budget),
        delta: num(r.delta),
        reason: String(r.reason ?? ''),
        requestedBy: String(r.requested_by ?? ''),
        status: (r.status as BudgetRevisionRecord['status']) || 'pending_approval',
        createdAt: iso(r.created_at),
      }));
    },

    async createBudgetRevision(companyId, input) {
      const res = await exec<Record<string, unknown>>(
        db,
        `INSERT INTO budget_revisions (
           company_id, project_id, project_name, previous_budget, proposed_budget,
           delta, reason, requested_by, status
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
        [
          companyId, input.projectId, input.projectName, input.previousBudget, input.proposedBudget,
          input.delta, input.reason, input.requestedBy, input.status,
        ],
        'finance.createBudgetRevision'
      );
      const r = res.rows[0];
      return {
        ...input,
        id: String(r.id),
        companyId,
        createdAt: iso(r.created_at),
      };
    },

    async getCashFlowSeries(companyId) {
      if (!isUuidLike(companyId)) return [];
      const res = await exec<Record<string, unknown>>(
        db,
        `SELECT period, budget, actual, inflow, outflow FROM cash_flow_records WHERE company_id = $1 ORDER BY period ASC`,
        [companyId],
        'finance.getCashFlowSeries'
      );
      return res.rows.map((r): CashFlowPoint => ({
        period: String(r.period ?? ''),
        budget: num(r.budget),
        actual: num(r.actual),
        inflow: num(r.inflow),
        outflow: num(r.outflow),
      }));
    },
  };
}

export function createProcurementRepository(db: DbExecutor): IProcurementRepository {
  function mapRequest(r: Record<string, unknown>): MaterialRequest {
    return {
      id: String(r.id),
      code: String(r.code ?? ''),
      projectId: String(r.project_id),
      projectName: String(r.project_name ?? ''),
      requestedBy: String(r.requested_by ?? ''),
      materialName: String(r.material_name ?? ''),
      specification: String(r.specification ?? ''),
      quantity: num(r.quantity),
      unit: String(r.unit ?? ''),
      neededBy: String(r.needed_by ?? ''),
      estimatedTotal: num(r.estimated_total),
      stage: (r.stage === 'submitted' ? 'requested' : r.stage) as MaterialRequest['stage'],
      notes: String(r.notes ?? ''),
      createdAt: iso(r.created_at),
    };
  }

  function mapRfq(r: Record<string, unknown>): RfqRecord {
    return {
      id: String(r.id),
      rfqNumber: String(r.rfq_number ?? ''),
      companyId: String(r.company_id),
      requestId: String(r.request_id ?? ''),
      materialName: String(r.material_name ?? ''),
      specification: String(r.specification ?? ''),
      quantity: num(r.quantity),
      unit: String(r.unit ?? ''),
      dueDate: String(r.due_date ?? ''),
      supplierIds: (r.supplier_ids as string[]) ?? [],
      status: (r.status as RfqRecord['status']) || 'open',
      createdBy: String(r.created_by ?? ''),
      createdAt: iso(r.created_at),
    };
  }

  function mapPo(r: Record<string, unknown>): PurchaseOrder {
    return {
      id: String(r.id),
      poNumber: String(r.po_number ?? ''),
      requestId: String(r.request_id ?? ''),
      projectId: String(r.project_id),
      projectName: String(r.project_name ?? ''),
      supplierId: String(r.supplier_id ?? ''),
      supplierName: String(r.supplier_name ?? ''),
      materialSummary: String(r.material_summary ?? ''),
      quantity: num(r.quantity),
      unit: String(r.unit ?? ''),
      unitPrice: num(r.unit_price),
      deliveryCost: num(r.delivery_cost),
      totalAmount: num(r.total_amount),
      deliveryLocation: String(r.delivery_location ?? ''),
      expectedDelivery: String(r.expected_delivery ?? ''),
      status: (r.status as PurchaseOrder['status']) || 'pending_approval',
      deliveryProgress: num(r.delivery_progress),
      createdAt: iso(r.created_at),
      createdBy: String(r.created_by ?? ''),
    };
  }

  function mapSupplier(r: Record<string, unknown>): SupplierProfile {
    return {
      id: String(r.id),
      businessName: String(r.business_name ?? ''),
      registrationNumber: String(r.registration_number ?? ''),
      location: String(r.location ?? ''),
      contactName: String(r.contact_name ?? ''),
      email: String(r.email ?? ''),
      phone: String(r.phone ?? ''),
      categories: (r.categories as string[]) ?? [],
      deliveryCapability: String(r.delivery_capability ?? ''),
      verificationStatus: (r.verification_status === 'verified' ? 'documents_submitted' : r.verification_status) as SupplierProfile['verificationStatus'],
      products: (r.products as SupplierProfile['products']) ?? [],
      documents: (r.documents as string[]) ?? [],
    };
  }

  return {
    async listRequests(companyId, scope) {
      if (!isUuidLike(companyId)) return [];
      const params: unknown[] = [companyId];
      const where = ['company_id = $1'];
      const sc = buildProjectScopeClause(scope, 'project_id::text', params);
      if (sc.empty) return [];
      if (sc.clause) where.push(sc.clause);
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM procurement_requests WHERE ${where.join(' AND ')} ORDER BY created_at DESC`, params, 'procurement.listRequests');
      return res.rows.map(mapRequest);
    },

    async findRequestById(companyId, requestId) {
      if (!isUuidLike(companyId) || !isUuidLike(requestId)) return null;
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM procurement_requests WHERE id = $1 AND company_id = $2`, [requestId, companyId], 'procurement.findRequestById');
      return res.rows[0] ? mapRequest(res.rows[0]) : null;
    },

    async createRequest(companyId, input) {
      const res = await exec<Record<string, unknown>>(
        db,
        `INSERT INTO procurement_requests (
           company_id, project_id, project_name, code, requested_by, material_name,
           specification, quantity, unit, needed_by, estimated_total, stage, notes
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
        [
          companyId, input.projectId, input.projectName, input.code, input.requestedBy, input.materialName,
          input.specification, input.quantity, input.unit, input.neededBy, input.estimatedTotal, input.stage, input.notes,
        ],
        'procurement.createRequest'
      );
      return mapRequest(res.rows[0]);
    },

    async updateRequestStage(companyId, requestId, stage) {
      if (!isUuidLike(companyId) || !isUuidLike(requestId)) return null;
      const res = await exec<Record<string, unknown>>(
        db,
        `UPDATE procurement_requests SET stage = $3 WHERE id = $1 AND company_id = $2 RETURNING *`,
        [requestId, companyId, stage],
        'procurement.updateRequestStage'
      );
      return res.rows[0] ? mapRequest(res.rows[0]) : null;
    },

    async listRfqs(companyId) {
      if (!isUuidLike(companyId)) return [];
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM rfq_campaigns WHERE company_id = $1 ORDER BY created_at DESC`, [companyId], 'procurement.listRfqs');
      return res.rows.map(mapRfq);
    },

    async listRfqsForSupplier(supplierId) {
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM rfq_campaigns WHERE $1 = ANY(supplier_ids) ORDER BY created_at DESC`, [supplierId], 'procurement.listRfqsForSupplier');
      return res.rows.map(mapRfq);
    },

    async createRfq(companyId, input) {
      const res = await exec<Record<string, unknown>>(
        db,
        `INSERT INTO rfq_campaigns (
           company_id, rfq_number, request_id, material_name, specification,
           quantity, unit, due_date, supplier_ids, status, created_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
        [
          companyId, input.rfqNumber, input.requestId, input.materialName, input.specification,
          input.quantity, input.unit, input.dueDate, input.supplierIds ?? [], input.status, input.createdBy,
        ],
        'procurement.createRfq'
      );
      return mapRfq(res.rows[0]);
    },

    async listQuotations(companyId) {
      if (!isUuidLike(companyId)) return [];
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM supplier_quotations WHERE company_id = $1 ORDER BY submitted_at DESC`, [companyId], 'procurement.listQuotations');
      return res.rows.map((r): SupplierQuotation => ({
        id: String(r.id),
        requestId: String(r.request_id ?? ''),
        supplierId: String(r.supplier_id ?? ''),
        supplierName: String(r.supplier_name ?? ''),
        materialName: String(r.material_name ?? ''),
        specificationMatch: (r.specification_match as SupplierQuotation['specificationMatch']) || 'exact',
        specNotes: String(r.spec_notes ?? ''),
        quantity: num(r.quantity),
        unit: String(r.unit ?? ''),
        unitPrice: num(r.unit_price),
        deliveryCost: num(r.delivery_cost),
        totalPrice: num(r.total_price),
        deliveryDays: num(r.delivery_days),
        availability: (r.availability as SupplierQuotation['availability']) || 'in_stock',
        validUntil: String(r.valid_until ?? ''),
        qualityCertification: String(r.quality_certification ?? ''),
        submittedAt: iso(r.submitted_at),
        status: (r.status as SupplierQuotation['status']) || 'submitted',
      }));
    },

    async createQuotation(companyId, input) {
      const res = await exec<Record<string, unknown>>(
        db,
        `INSERT INTO supplier_quotations (
           company_id, request_id, supplier_id, supplier_name, material_name, specification_match,
           spec_notes, quantity, unit, unit_price, delivery_cost, total_price, delivery_days,
           availability, valid_until, quality_certification, status
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING *`,
        [
          companyId, input.requestId, input.supplierId, input.supplierName, input.materialName, input.specificationMatch,
          input.specNotes, input.quantity, input.unit, input.unitPrice, input.deliveryCost, input.totalPrice, input.deliveryDays,
          input.availability, input.validUntil, input.qualityCertification, input.status,
        ],
        'procurement.createQuotation'
      );
      return { ...input, id: String(res.rows[0].id), submittedAt: iso(res.rows[0].submitted_at) };
    },

    async listPurchaseOrders(companyId, scope) {
      if (!isUuidLike(companyId)) return [];
      const params: unknown[] = [companyId];
      const where = ['company_id = $1'];
      const sc = buildProjectScopeClause(scope, 'project_id::text', params);
      if (sc.empty) return [];
      if (sc.clause) where.push(sc.clause);
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM purchase_orders WHERE ${where.join(' AND ')} ORDER BY created_at DESC`, params, 'procurement.listPurchaseOrders');
      return res.rows.map(mapPo);
    },

    async findPurchaseOrderById(companyId, poId) {
      if (!isUuidLike(companyId) || !isUuidLike(poId)) return null;
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM purchase_orders WHERE id = $1 AND company_id = $2`, [poId, companyId], 'procurement.findPurchaseOrderById');
      return res.rows[0] ? mapPo(res.rows[0]) : null;
    },

    async createPurchaseOrder(companyId, input) {
      const res = await exec<Record<string, unknown>>(
        db,
        `INSERT INTO purchase_orders (
           company_id, project_id, project_name, request_id, po_number, supplier_id, supplier_name,
           material_summary, quantity, unit, unit_price, delivery_cost, total_amount,
           delivery_location, expected_delivery, status, delivery_progress, created_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING *`,
        [
          companyId, input.projectId, input.projectName, input.requestId, input.poNumber, input.supplierId, input.supplierName,
          input.materialSummary, input.quantity, input.unit, input.unitPrice, input.deliveryCost, input.totalAmount,
          input.deliveryLocation, input.expectedDelivery, input.status, input.deliveryProgress ?? 0, input.createdBy,
        ],
        'procurement.createPurchaseOrder'
      );
      return mapPo(res.rows[0]);
    },

    async updatePurchaseOrderStatus(companyId, poId, status) {
      if (!isUuidLike(companyId) || !isUuidLike(poId)) return null;
      const res = await exec<Record<string, unknown>>(
        db,
        `UPDATE purchase_orders SET status = $3 WHERE id = $1 AND company_id = $2 RETURNING *`,
        [poId, companyId, status],
        'procurement.updatePurchaseOrderStatus'
      );
      return res.rows[0] ? mapPo(res.rows[0]) : null;
    },

    async updatePurchaseOrderDelivery(companyId, poId, status, progress) {
      if (!isUuidLike(companyId) || !isUuidLike(poId)) return null;
      const res = await exec<Record<string, unknown>>(
        db,
        `UPDATE purchase_orders SET status = $3, delivery_progress = $4 WHERE id = $1 AND company_id = $2 RETURNING *`,
        [poId, companyId, status, Math.max(0, Math.min(100, Math.round(progress)))],
        'procurement.updatePurchaseOrderDelivery'
      );
      return res.rows[0] ? mapPo(res.rows[0]) : null;
    },

    async listSuppliers() {
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM suppliers ORDER BY business_name ASC`, [], 'procurement.listSuppliers');
      return res.rows.map(mapSupplier);
    },

    async findSupplierById(supplierId) {
      if (!isUuidLike(supplierId)) return null;
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM suppliers WHERE id = $1`, [supplierId], 'procurement.findSupplierById');
      return res.rows[0] ? mapSupplier(res.rows[0]) : null;
    },

    async findSupplierByUserId(userId) {
      if (!isUuidLike(userId)) return null;
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM suppliers WHERE owner_user_id = $1`, [userId], 'procurement.findSupplierByUserId');
      return res.rows[0] ? mapSupplier(res.rows[0]) : null;
    },

    async createSupplier(userId, input) {
      const res = await exec<Record<string, unknown>>(
        db,
        `INSERT INTO suppliers (
           owner_user_id, business_name, registration_number, location, contact_name,
           email, phone, categories, delivery_capability, verification_status, products, documents
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12) RETURNING *`,
        [
          isUuidLike(userId) ? userId : null,
          input.businessName,
          input.registrationNumber,
          input.location,
          input.contactName,
          input.email,
          input.phone,
          input.categories ?? [],
          input.deliveryCapability,
          input.verificationStatus,
          JSON.stringify(input.products ?? []),
          input.documents ?? [],
        ],
        'procurement.createSupplier'
      );
      return mapSupplier(res.rows[0]);
    },

    async addSupplierProduct(supplierId, product) {
      if (!isUuidLike(supplierId)) return null;
      const existing = await this.findSupplierById(supplierId);
      if (!existing) return null;
      const products = [...existing.products, product];
      const res = await exec<Record<string, unknown>>(
        db,
        `UPDATE suppliers SET products = $2::jsonb WHERE id = $1 RETURNING *`,
        [supplierId, JSON.stringify(products)],
        'procurement.addSupplierProduct'
      );
      await exec(
        db,
        `INSERT INTO supplier_products (supplier_id, name, specification, unit, indicative_price, stock_status)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [supplierId, product.name, product.specification, product.unit, product.indicativePrice, product.stockStatus],
        'procurement.addSupplierProduct.mirror'
      );
      return res.rows[0] ? mapSupplier(res.rows[0]) : null;
    },
  };
}

export function createInventoryRepository(db: DbExecutor): IInventoryRepository {
  function mapMaterial(r: Record<string, unknown>): MaterialItem {
    return {
      id: String(r.id),
      sku: String(r.sku ?? ''),
      name: String(r.name ?? ''),
      category: String(r.category ?? 'General'),
      specification: String(r.specification ?? ''),
      unit: String(r.unit ?? ''),
      availableQty: num(r.available_qty),
      requiredQty: num(r.required_qty),
      reorderLevel: num(r.reorder_level),
      unitEstimate: num(r.unit_estimate),
      location: String(r.location ?? ''),
      lastMovement: String(r.last_movement ?? ''),
    };
  }

  return {
    async listMaterials(companyId) {
      if (!isUuidLike(companyId)) return [];
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM materials WHERE company_id = $1 ORDER BY name ASC`, [companyId], 'inventory.listMaterials');
      return res.rows.map(mapMaterial);
    },

    async findMaterialById(companyId, materialId) {
      if (!isUuidLike(companyId) || !isUuidLike(materialId)) return null;
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM materials WHERE id = $1 AND company_id = $2`, [materialId, companyId], 'inventory.findMaterialById');
      return res.rows[0] ? mapMaterial(res.rows[0]) : null;
    },

    async createMaterial(companyId, input) {
      const res = await exec<Record<string, unknown>>(
        db,
        `INSERT INTO materials (
           company_id, sku, name, category, specification, unit,
           available_qty, required_qty, reorder_level, unit_estimate, location
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
        [
          companyId, input.sku, input.name, input.category, input.specification, input.unit,
          input.availableQty, input.requiredQty, input.reorderLevel, input.unitEstimate, input.location,
        ],
        'inventory.createMaterial'
      );
      return mapMaterial(res.rows[0]);
    },

    async adjustMaterialQty(companyId, materialId, newQty, lastMovement) {
      if (!isUuidLike(companyId) || !isUuidLike(materialId)) return null;
      const res = await exec<Record<string, unknown>>(
        db,
        `UPDATE materials SET available_qty = $3, last_movement = $4 WHERE id = $1 AND company_id = $2 RETURNING *`,
        [materialId, companyId, Math.max(0, newQty), lastMovement],
        'inventory.adjustMaterialQty'
      );
      return res.rows[0] ? mapMaterial(res.rows[0]) : null;
    },

    async listWarehouses(companyId) {
      if (!isUuidLike(companyId)) return [];
      const res = await exec<Record<string, unknown>>(
        db,
        `SELECT l.*,
                (SELECT COUNT(*)::int FROM inventory_items ii WHERE ii.location_id = l.id) AS sku_count
         FROM inventory_locations l
         WHERE l.company_id = $1
         ORDER BY l.name ASC`,
        [companyId],
        'inventory.listWarehouses'
      );
      return res.rows.map((r): WarehouseRecord => ({
        id: String(r.id),
        name: String(r.name ?? ''),
        location: String(r.location ?? ''),
        managerName: String(r.manager ?? ''),
        capacityPercent: num(r.capacity_percent),
        skuCount: num(r.sku_count),
        status: r.status === 'maintenance' ? 'maintenance' : 'active',
      }));
    },

    async listMovements(companyId) {
      if (!isUuidLike(companyId)) return [];
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM inventory_transactions WHERE company_id = $1 ORDER BY created_at DESC`, [companyId], 'inventory.listMovements');
      return res.rows.map((r): StockMovement => ({
        id: String(r.id),
        materialId: String(r.material_id),
        materialName: String(r.material_name ?? ''),
        type: (r.type as StockMovement['type']) || 'receipt',
        quantity: num(r.quantity),
        unit: String(r.unit ?? ''),
        projectName: String(r.reference ?? ''),
        fromLocation: r.from_location ? String(r.from_location) : undefined,
        toLocation: r.to_location ? String(r.to_location) : undefined,
        date: String(r.tx_date || iso(r.created_at).slice(0, 10)),
        recordedBy: String(r.recorded_by ?? ''),
        reference: String(r.reference ?? ''),
      }));
    },

    async createMovement(companyId, input) {
      const res = await exec<{ id: string }>(
        db,
        `INSERT INTO inventory_transactions (
           company_id, material_id, material_name, type, quantity, unit,
           from_location, to_location, recorded_by, reference, tx_date
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
        [
          companyId, input.materialId, input.materialName, input.type, input.quantity, input.unit,
          input.fromLocation ?? '', input.toLocation ?? '', input.recordedBy, input.reference, input.date,
        ],
        'inventory.createMovement'
      );
      return { ...input, id: res.rows[0].id };
    },

    async listDamaged(companyId) {
      if (!isUuidLike(companyId)) return [];
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM damaged_materials WHERE company_id = $1 ORDER BY created_at DESC`, [companyId], 'inventory.listDamaged');
      return res.rows.map((r): DamagedMaterialRecord => ({
        id: String(r.id),
        materialName: String(r.material_name ?? ''),
        sku: String(r.sku ?? ''),
        quantity: num(r.quantity),
        unit: String(r.unit ?? ''),
        warehouseName: String(r.warehouse ?? ''),
        cause: String(r.cause ?? ''),
        reportedDate: String(r.reported_date ?? ''),
        reportedBy: String(r.reported_by ?? ''),
        status: (r.status === 'pending_review' ? 'quarantined' : r.status) as DamagedMaterialRecord['status'],
      }));
    },

    async createDamaged(companyId, input) {
      const res = await exec<{ id: string }>(
        db,
        `INSERT INTO damaged_materials (
           company_id, material_name, sku, quantity, unit, warehouse, cause, reported_by, reported_date, status
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [
          companyId, input.materialName, input.sku, input.quantity, input.unit,
          input.warehouseName, input.cause, input.reportedBy, input.reportedDate, input.status,
        ],
        'inventory.createDamaged'
      );
      return { ...input, id: res.rows[0].id };
    },
  };
}

export function createWorkforceRepository(db: DbExecutor): IWorkforceRepository {
  function mapEmployee(r: Record<string, unknown>): EmployeeRecord {
    return {
      id: String(r.id),
      employeeCode: String(r.code ?? ''),
      name: String(r.name ?? ''),
      email: String(r.email ?? ''),
      phone: String(r.phone ?? ''),
      position: String(r.title ?? ''),
      department: String(r.department ?? ''),
      roleIds: (r.role_ids as string[]) ?? [],
      assignedProjectIds: (r.assigned_projects as string[]) ?? [],
      status: (r.status === 'suspended' ? 'inactive' : r.status) as EmployeeRecord['status'],
      attendanceRate: num(r.attendance_rate, 100),
      shift: String(r.shift ?? 'Day'),
      joinDate: String(r.joined_date ?? ''),
      documents: (r.documents as string[]) ?? [],
      monthlySalary: r.monthly_salary != null ? num(r.monthly_salary) : undefined,
    };
  }

  return {
    async listEmployees(companyId) {
      if (!isUuidLike(companyId)) return [];
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM employees WHERE company_id = $1 ORDER BY name ASC`, [companyId], 'workforce.listEmployees');
      return res.rows.map(mapEmployee);
    },

    async findEmployeeById(companyId, employeeId) {
      if (!isUuidLike(companyId) || !isUuidLike(employeeId)) return null;
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM employees WHERE id = $1 AND company_id = $2`, [employeeId, companyId], 'workforce.findEmployeeById');
      return res.rows[0] ? mapEmployee(res.rows[0]) : null;
    },

    async createEmployee(companyId, input) {
      const dbStatus = input.status === 'inactive' ? 'suspended' : input.status;
      const res = await exec<Record<string, unknown>>(
        db,
        `INSERT INTO employees (
           company_id, code, name, email, phone, title, department, role_ids,
           assigned_projects, status, joined_date, attendance_rate, shift, documents, monthly_salary
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
        [
          companyId, input.employeeCode, input.name, input.email, input.phone, input.position, input.department,
          input.roleIds ?? [], input.assignedProjectIds ?? [], dbStatus, input.joinDate,
          input.attendanceRate ?? 100, input.shift ?? 'Day', input.documents ?? [], input.monthlySalary ?? null,
        ],
        'workforce.createEmployee'
      );
      return mapEmployee(res.rows[0]);
    },

    async updateEmployeeStatus(companyId, employeeId, status) {
      if (!isUuidLike(companyId) || !isUuidLike(employeeId)) return null;
      const dbStatus = status === 'inactive' ? 'suspended' : status;
      const res = await exec<Record<string, unknown>>(
        db,
        `UPDATE employees SET status = $3 WHERE id = $1 AND company_id = $2 RETURNING *`,
        [employeeId, companyId, dbStatus],
        'workforce.updateEmployeeStatus'
      );
      return res.rows[0] ? mapEmployee(res.rows[0]) : null;
    },

    async listLeaveRequests(companyId) {
      if (!isUuidLike(companyId)) return [];
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM employee_leave_requests WHERE company_id = $1 ORDER BY created_at DESC`, [companyId], 'workforce.listLeaveRequests');
      return res.rows.map((r): LeaveRequest => ({
        id: String(r.id),
        employeeId: String(r.employee_id ?? ''),
        employeeName: String(r.employee_name ?? ''),
        department: String(r.department ?? ''),
        type: (r.type as LeaveRequest['type']) || 'Annual',
        startDate: String(r.start_date ?? ''),
        endDate: String(r.end_date ?? ''),
        days: num(r.days, 1),
        reason: String(r.reason ?? ''),
        status: (r.status as LeaveRequest['status']) || 'pending',
      }));
    },

    async findLeaveRequestById(companyId, leaveId) {
      if (!isUuidLike(companyId) || !isUuidLike(leaveId)) return null;
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM employee_leave_requests WHERE id = $1 AND company_id = $2`, [leaveId, companyId], 'workforce.findLeaveRequestById');
      const r = res.rows[0];
      if (!r) return null;
      return {
        id: String(r.id),
        employeeId: String(r.employee_id ?? ''),
        employeeName: String(r.employee_name ?? ''),
        department: String(r.department ?? ''),
        type: (r.type as LeaveRequest['type']) || 'Annual',
        startDate: String(r.start_date ?? ''),
        endDate: String(r.end_date ?? ''),
        days: num(r.days, 1),
        reason: String(r.reason ?? ''),
        status: (r.status as LeaveRequest['status']) || 'pending',
      };
    },

    async createLeaveRequest(companyId, input) {
      const empId = input.employeeId && isUuidLike(input.employeeId) ? input.employeeId : null;
      const res = await exec<{ id: string }>(
        db,
        `INSERT INTO employee_leave_requests (
           company_id, employee_id, employee_name, department, type, start_date, end_date, days, reason, status
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [companyId, empId, input.employeeName, input.department, input.type, input.startDate, input.endDate, input.days, input.reason, input.status],
        'workforce.createLeaveRequest'
      );
      return { ...input, id: res.rows[0].id };
    },

    async updateLeaveStatus(companyId, leaveId, status) {
      if (!isUuidLike(companyId) || !isUuidLike(leaveId)) return null;
      await exec(
        db,
        `UPDATE employee_leave_requests SET status = $3 WHERE id = $1 AND company_id = $2`,
        [leaveId, companyId, status],
        'workforce.updateLeaveStatus'
      );
      return this.findLeaveRequestById(companyId, leaveId);
    },

    async listCandidates(companyId) {
      if (!isUuidLike(companyId)) return [];
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM recruitment_candidates WHERE company_id = $1 ORDER BY created_at DESC`, [companyId], 'workforce.listCandidates');
      return res.rows.map((r): RecruitmentCandidate => ({
        id: String(r.id),
        name: String(r.name ?? ''),
        roleApplied: String(r.position ?? ''),
        department: String(r.department ?? ''),
        stage: (r.stage as RecruitmentCandidate['stage']) || 'applied',
        experienceYears: num(r.experience),
        email: String(r.email ?? ''),
        submittedDate: String(r.applied_date ?? ''),
      }));
    },

    async createCandidate(companyId, input) {
      const res = await exec<{ id: string }>(
        db,
        `INSERT INTO recruitment_candidates (
           company_id, name, position, department, experience, email, stage, applied_date
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [companyId, input.name, input.roleApplied, input.department, String(input.experienceYears), input.email, input.stage, input.submittedDate],
        'workforce.createCandidate'
      );
      return { ...input, id: res.rows[0].id };
    },

    async updateCandidateStage(companyId, candidateId, stage) {
      if (!isUuidLike(companyId) || !isUuidLike(candidateId)) return null;
      const res = await exec<Record<string, unknown>>(
        db,
        `UPDATE recruitment_candidates SET stage = $3 WHERE id = $1 AND company_id = $2 RETURNING *`,
        [candidateId, companyId, stage],
        'workforce.updateCandidateStage'
      );
      const r = res.rows[0];
      if (!r) return null;
      return {
        id: String(r.id),
        name: String(r.name ?? ''),
        roleApplied: String(r.position ?? ''),
        department: String(r.department ?? ''),
        stage: (r.stage as RecruitmentCandidate['stage']) || 'applied',
        experienceYears: num(r.experience),
        email: String(r.email ?? ''),
        submittedDate: String(r.applied_date ?? ''),
      };
    },

    async listPerformanceReviews(companyId) {
      if (!isUuidLike(companyId)) return [];
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM employee_performance_records WHERE company_id = $1 ORDER BY created_at DESC`, [companyId], 'workforce.listPerformanceReviews');
      return res.rows.map((r): PerformanceReview => ({
        id: String(r.id),
        employeeId: String(r.employee_id ?? ''),
        employeeName: String(r.employee_name ?? ''),
        department: String(r.role ?? ''),
        period: String(r.period ?? ''),
        reviewer: String(r.reviewer ?? ''),
        rating: (r.rating_label as PerformanceReview['rating']) || 'Meets Expectations',
        notes: String(r.summary ?? ''),
        status: (r.status as PerformanceReview['status']) || 'completed',
      }));
    },

    async listTrainingRecords(companyId) {
      if (!isUuidLike(companyId)) return [];
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM training_records WHERE company_id = $1 ORDER BY created_at DESC`, [companyId], 'workforce.listTrainingRecords');
      return res.rows.map((r): TrainingRecord => ({
        id: String(r.id),
        title: String(r.title ?? ''),
        category: (r.category as TrainingRecord['category']) || 'Technical',
        participants: num(r.attendees),
        scheduledDate: String(r.scheduled_date || r.completed_date || ''),
        provider: String(r.provider ?? ''),
        status: (r.status === 'scheduled' ? 'upcoming' : r.status) as TrainingRecord['status'],
      }));
    },

    async listPayrollRecords(companyId) {
      if (!isUuidLike(companyId)) return [];
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM payroll_records WHERE company_id = $1 ORDER BY created_at DESC`, [companyId], 'workforce.listPayrollRecords');
      return res.rows.map((r): PayrollRecord => ({
        id: String(r.id),
        period: String(r.period ?? ''),
        department: String(r.department ?? ''),
        headcount: num(r.headcount),
        grossAmount: num(r.gross_total),
        deductions: num(r.deductions),
        netPayable: num(r.net_total),
        status: (r.status as PayrollRecord['status']) || 'draft',
      }));
    },

    async findPayrollById(companyId, payrollId) {
      if (!isUuidLike(companyId) || !isUuidLike(payrollId)) return null;
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM payroll_records WHERE id = $1 AND company_id = $2`, [payrollId, companyId], 'workforce.findPayrollById');
      const r = res.rows[0];
      if (!r) return null;
      return {
        id: String(r.id),
        period: String(r.period ?? ''),
        department: String(r.department ?? ''),
        headcount: num(r.headcount),
        grossAmount: num(r.gross_total),
        deductions: num(r.deductions),
        netPayable: num(r.net_total),
        status: (r.status as PayrollRecord['status']) || 'draft',
      };
    },

    async updatePayrollStatus(companyId, payrollId, status) {
      if (!isUuidLike(companyId) || !isUuidLike(payrollId)) return null;
      await exec(db, `UPDATE payroll_records SET status = $3 WHERE id = $1 AND company_id = $2`, [payrollId, companyId, status], 'workforce.updatePayrollStatus');
      return this.findPayrollById(companyId, payrollId);
    },
  };
}
