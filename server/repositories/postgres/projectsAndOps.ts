/**
 * CONSTRUXA — PostgreSQL Repositories: Projects, Tasks, Site Operations, Quantity Surveying & Governance
 */

import type {
  BoqItem,
  ContractRecord,
  EquipmentItem,
  MeasurementRecord,
  Project,
  ProjectMilestone,
  RateAnalysisItem,
  RiskItem,
  SafetyIncident,
  SiteInstruction,
  SiteReport,
  TaskItem,
  ValuationRecord,
  VariationOrder,
} from '../../../src/types/construxa';
import type {
  IGovernanceRepository,
  IProjectRepository,
  IQsRepository,
  ISiteOpsRepository,
  ITaskRepository,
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

interface ProjectRow {
  id: string;
  code: string;
  name: string;
  client: string;
  location: string;
  classification: string;
  description: string;
  manager_id: string | null;
  manager_name: string;
  team_member_ids: string[] | null;
  budget: string | number;
  spent: string | number;
  committed: string | number;
  revenue: string | number;
  material_cost: string | number;
  labor_cost: string | number;
  equipment_cost: string | number;
  subcontractor_cost: string | number;
  status: Project['status'];
  progress: string | number;
  planned_progress: string | number;
  start_date: string;
  expected_completion: string;
  risk_level: Project['riskLevel'];
  updated_at: Date | string;
}

interface MilestoneRow {
  id: string;
  project_id: string;
  title: string;
  phase: string;
  start_date: string;
  due_date: string;
  progress: string | number;
  status: ProjectMilestone['status'];
  owner: string;
}

function mapMilestone(m: MilestoneRow): ProjectMilestone {
  return {
    id: m.id,
    title: m.title,
    phase: m.phase ?? '',
    startDate: m.start_date ?? '',
    dueDate: m.due_date ?? '',
    progress: num(m.progress),
    status: m.status,
    owner: m.owner ?? '',
  };
}

function mapProject(r: ProjectRow, milestones: ProjectMilestone[]): Project {
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    client: r.client ?? '',
    location: r.location ?? '',
    classification: r.classification ?? '',
    description: r.description ?? '',
    managerId: r.manager_id ?? '',
    managerName: r.manager_name ?? '',
    teamMemberIds: r.team_member_ids ?? [],
    budget: num(r.budget),
    spent: num(r.spent),
    committed: num(r.committed),
    revenue: num(r.revenue),
    status: r.status === ('archived' as Project['status']) ? 'completed' : r.status,
    progress: num(r.progress),
    plannedProgress: num(r.planned_progress),
    startDate: r.start_date ?? '',
    expectedCompletion: r.expected_completion ?? '',
    riskLevel: r.risk_level,
    milestones,
    materialCost: num(r.material_cost),
    laborCost: num(r.labor_cost),
    equipmentCost: num(r.equipment_cost),
    subcontractorCost: num(r.subcontractor_cost),
    lastUpdated: iso(r.updated_at),
  };
}

async function loadMilestonesByProject(db: DbExecutor, projectIds: string[]): Promise<Map<string, ProjectMilestone[]>> {
  const map = new Map<string, ProjectMilestone[]>();
  if (projectIds.length === 0) return map;
  const res = await exec<MilestoneRow>(
    db,
    `SELECT id, project_id, title, phase, start_date, due_date, progress, status, owner
     FROM project_milestones
     WHERE project_id = ANY($1::uuid[])
     ORDER BY due_date ASC, created_at ASC`,
    [projectIds],
    'projects.loadMilestones'
  );
  for (const row of res.rows) {
    const arr = map.get(row.project_id) ?? [];
    arr.push(mapMilestone(row));
    map.set(row.project_id, arr);
  }
  return map;
}

export function createProjectRepository(db: DbExecutor): IProjectRepository {
  return {
    async list(companyId, scope, pagination) {
      const p = normalizePagination(pagination);
      if (!isUuidLike(companyId)) return { items: [], total: 0, page: p.page, pageSize: p.pageSize };
      const params: unknown[] = [companyId];
      const where = ['company_id = $1', 'archived_at IS NULL'];
      const scopeClause = buildProjectScopeClause(scope, 'id::text', params);
      if (scopeClause.empty) return { items: [], total: 0, page: p.page, pageSize: p.pageSize };
      if (scopeClause.clause) where.push(scopeClause.clause);
      if (p.search) {
        params.push(`%${p.search}%`);
        where.push(`(name ILIKE $${params.length} OR code ILIKE $${params.length} OR client ILIKE $${params.length})`);
      }
      if (p.filters?.status) {
        params.push(String(p.filters.status));
        where.push(`status = $${params.length}`);
      }
      const whereSql = where.join(' AND ');
      const countRes = await exec<{ total: string }>(db, `SELECT COUNT(*)::text AS total FROM projects WHERE ${whereSql}`, params, 'projects.count');
      const sortCol = resolveSortColumn(
        p.sortBy,
        { name: 'name', code: 'code', budget: 'budget', progress: 'progress', status: 'status', createdAt: 'created_at' },
        'updated_at'
      );
      const listParams = [...params, p.pageSize, (p.page - 1) * p.pageSize];
      const res = await exec<ProjectRow>(
        db,
        `SELECT * FROM projects WHERE ${whereSql} ORDER BY ${sortCol} ${p.sortOrder.toUpperCase()} LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams,
        'projects.list'
      );
      const msMap = await loadMilestonesByProject(db, res.rows.map((r) => r.id));
      return {
        items: res.rows.map((r) => mapProject(r, msMap.get(r.id) ?? [])),
        total: num(countRes.rows[0]?.total),
        page: p.page,
        pageSize: p.pageSize,
      };
    },

    async findById(companyId, projectId) {
      if (!isUuidLike(companyId) || !isUuidLike(projectId)) return null;
      const res = await exec<ProjectRow>(
        db,
        `SELECT * FROM projects WHERE id = $1 AND company_id = $2`,
        [projectId, companyId],
        'projects.findById'
      );
      if (!res.rows[0]) return null;
      const msMap = await loadMilestonesByProject(db, [projectId]);
      return mapProject(res.rows[0], msMap.get(projectId) ?? []);
    },

    async isMember(companyId, projectId, userId) {
      if (!isUuidLike(companyId) || !isUuidLike(projectId)) return false;
      const res = await exec<{ found: number }>(
        db,
        `SELECT 1 AS found FROM projects
         WHERE id = $1 AND company_id = $2
           AND ($3 = ANY(team_member_ids) OR manager_id::text = $3)
         UNION
         SELECT 1 AS found FROM project_members
         WHERE project_id = $1 AND company_id = $2 AND user_id::text = $3`,
        [projectId, companyId, userId],
        'projects.isMember'
      );
      return (res.rowCount ?? 0) > 0;
    },

    async create(companyId, input) {
      const res = await exec<ProjectRow>(
        db,
        `INSERT INTO projects (
           company_id, code, name, client, location, classification, description,
           manager_id, manager_name, team_member_ids, budget, spent, committed, revenue,
           material_cost, labor_cost, equipment_cost, subcontractor_cost,
           status, progress, planned_progress, start_date, expected_completion, risk_level
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)
         RETURNING *`,
        [
          companyId,
          input.code,
          input.name,
          input.client,
          input.location,
          input.classification,
          input.description,
          input.managerId && isUuidLike(input.managerId) ? input.managerId : null,
          input.managerName,
          input.teamMemberIds ?? [],
          input.budget ?? 0,
          input.spent ?? 0,
          input.committed ?? 0,
          input.revenue ?? 0,
          input.materialCost ?? 0,
          input.laborCost ?? 0,
          input.equipmentCost ?? 0,
          input.subcontractorCost ?? 0,
          input.status ?? 'planning',
          input.progress ?? 0,
          input.plannedProgress ?? 0,
          input.startDate ?? '',
          input.expectedCompletion ?? '',
          input.riskLevel ?? 'low',
        ],
        'projects.create'
      );
      return mapProject(res.rows[0], []);
    },

    async update(companyId, projectId, patch) {
      const existing = await this.findById(companyId, projectId);
      if (!existing) return null;
      const m: Project = { ...existing, ...patch, id: existing.id };
      const res = await exec<ProjectRow>(
        db,
        `UPDATE projects
            SET name = $3, client = $4, location = $5, classification = $6, description = $7,
                manager_id = $8, manager_name = $9, team_member_ids = $10,
                budget = $11, spent = $12, committed = $13, revenue = $14,
                material_cost = $15, labor_cost = $16, equipment_cost = $17, subcontractor_cost = $18,
                status = $19, progress = $20, planned_progress = $21,
                start_date = $22, expected_completion = $23, risk_level = $24
          WHERE id = $1 AND company_id = $2
          RETURNING *`,
        [
          projectId,
          companyId,
          m.name,
          m.client,
          m.location,
          m.classification,
          m.description,
          m.managerId && isUuidLike(m.managerId) ? m.managerId : null,
          m.managerName,
          m.teamMemberIds,
          m.budget,
          m.spent,
          m.committed,
          m.revenue,
          m.materialCost,
          m.laborCost,
          m.equipmentCost,
          m.subcontractorCost,
          m.status,
          m.progress,
          m.plannedProgress,
          m.startDate,
          m.expectedCompletion,
          m.riskLevel,
        ],
        'projects.update'
      );
      return res.rows[0] ? mapProject(res.rows[0], existing.milestones) : null;
    },

    async archive(companyId, projectId) {
      if (!isUuidLike(companyId) || !isUuidLike(projectId)) return null;
      await exec(
        db,
        `UPDATE projects SET archived_at = now(), status = 'archived' WHERE id = $1 AND company_id = $2`,
        [projectId, companyId],
        'projects.archive'
      );
      return this.findById(companyId, projectId);
    },

    async addMilestone(companyId, projectId, milestone) {
      if (!isUuidLike(companyId) || !isUuidLike(projectId)) return null;
      await exec(
        db,
        `INSERT INTO project_milestones (company_id, project_id, title, phase, start_date, due_date, progress, status, owner)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          companyId,
          projectId,
          milestone.title,
          milestone.phase,
          milestone.startDate,
          milestone.dueDate,
          milestone.progress ?? 0,
          milestone.status ?? 'upcoming',
          milestone.owner,
        ],
        'projects.addMilestone'
      );
      return this.findById(companyId, projectId);
    },

    async addMember(companyId, projectId, userId) {
      if (!isUuidLike(companyId) || !isUuidLike(projectId)) return null;
      await exec(
        db,
        `UPDATE projects
            SET team_member_ids = CASE WHEN $3 = ANY(team_member_ids) THEN team_member_ids ELSE array_append(team_member_ids, $3) END
          WHERE id = $1 AND company_id = $2`,
        [projectId, companyId, userId],
        'projects.addMember'
      );
      if (isUuidLike(userId)) {
        await exec(
          db,
          `INSERT INTO project_members (project_id, user_id, company_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,
          [projectId, userId, companyId],
          'projects.addMember.join'
        );
      }
      return this.findById(companyId, projectId);
    },

    async removeMember(companyId, projectId, userId) {
      if (!isUuidLike(companyId) || !isUuidLike(projectId)) return null;
      await exec(
        db,
        `UPDATE projects SET team_member_ids = array_remove(team_member_ids, $3) WHERE id = $1 AND company_id = $2`,
        [projectId, companyId, userId],
        'projects.removeMember'
      );
      if (isUuidLike(userId)) {
        await exec(
          db,
          `DELETE FROM project_members WHERE project_id = $1 AND company_id = $2 AND user_id = $3`,
          [projectId, companyId, userId],
          'projects.removeMember.join'
        );
      }
      return this.findById(companyId, projectId);
    },
  };
}

interface TaskRow {
  id: string;
  code: string;
  project_id: string;
  project_name: string;
  title: string;
  description: string;
  assignee_id: string | null;
  assignee_name: string;
  priority: TaskItem['priority'];
  status: TaskItem['status'];
  start_date: string;
  due_date: string;
  progress: string | number;
  attachments: string[] | null;
}

interface TaskCommentRow {
  id: string;
  task_id: string;
  author: string;
  role: string;
  text: string;
  created_at: Date | string;
}

function mapTask(r: TaskRow, comments: TaskItem['comments']): TaskItem {
  return {
    id: r.id,
    code: r.code,
    projectId: r.project_id,
    projectName: r.project_name ?? '',
    title: r.title,
    description: r.description ?? '',
    assigneeId: r.assignee_id ?? '',
    assigneeName: r.assignee_name ?? '',
    priority: r.priority,
    status: r.status,
    startDate: r.start_date ?? '',
    dueDate: r.due_date ?? '',
    progress: num(r.progress),
    attachments: r.attachments ?? [],
    comments,
  };
}

async function loadComments(db: DbExecutor, taskIds: string[]): Promise<Map<string, TaskItem['comments']>> {
  const map = new Map<string, TaskItem['comments']>();
  if (taskIds.length === 0) return map;
  const res = await exec<TaskCommentRow>(
    db,
    `SELECT id, task_id, author, role, text, created_at
     FROM task_comments WHERE task_id = ANY($1::uuid[]) ORDER BY created_at ASC`,
    [taskIds],
    'tasks.loadComments'
  );
  for (const r of res.rows) {
    const arr = map.get(r.task_id) ?? [];
    arr.push({ id: r.id, author: r.author, role: r.role ?? '', text: r.text, timestamp: iso(r.created_at) });
    map.set(r.task_id, arr);
  }
  return map;
}

export function createTaskRepository(db: DbExecutor): ITaskRepository {
  return {
    async list(companyId, scope, pagination) {
      const p = normalizePagination(pagination);
      if (!isUuidLike(companyId)) return { items: [], total: 0, page: p.page, pageSize: p.pageSize };
      const params: unknown[] = [companyId];
      const where = ['company_id = $1'];
      const scopeClause = buildProjectScopeClause(scope, 'project_id::text', params);
      if (scopeClause.empty) return { items: [], total: 0, page: p.page, pageSize: p.pageSize };
      if (scopeClause.clause) where.push(scopeClause.clause);
      if (p.search) {
        params.push(`%${p.search}%`);
        where.push(`(title ILIKE $${params.length} OR code ILIKE $${params.length})`);
      }
      if (p.filters?.status) {
        params.push(String(p.filters.status));
        where.push(`status = $${params.length}`);
      }
      if (p.filters?.projectId) {
        params.push(String(p.filters.projectId));
        where.push(`project_id::text = $${params.length}`);
      }
      const whereSql = where.join(' AND ');
      const countRes = await exec<{ total: string }>(db, `SELECT COUNT(*)::text AS total FROM project_tasks WHERE ${whereSql}`, params, 'tasks.count');
      const sortCol = resolveSortColumn(p.sortBy, { dueDate: 'due_date', priority: 'priority', status: 'status', title: 'title' }, 'created_at');
      const listParams = [...params, p.pageSize, (p.page - 1) * p.pageSize];
      const res = await exec<TaskRow>(
        db,
        `SELECT * FROM project_tasks WHERE ${whereSql} ORDER BY ${sortCol} ${p.sortOrder.toUpperCase()} LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams,
        'tasks.list'
      );
      const cmMap = await loadComments(db, res.rows.map((r) => r.id));
      return {
        items: res.rows.map((r) => mapTask(r, cmMap.get(r.id) ?? [])),
        total: num(countRes.rows[0]?.total),
        page: p.page,
        pageSize: p.pageSize,
      };
    },

    async findById(companyId, taskId) {
      if (!isUuidLike(companyId) || !isUuidLike(taskId)) return null;
      const res = await exec<TaskRow>(
        db,
        `SELECT * FROM project_tasks WHERE id = $1 AND company_id = $2`,
        [taskId, companyId],
        'tasks.findById'
      );
      if (!res.rows[0]) return null;
      const cmMap = await loadComments(db, [taskId]);
      return mapTask(res.rows[0], cmMap.get(taskId) ?? []);
    },

    async create(companyId, input) {
      const res = await exec<TaskRow>(
        db,
        `INSERT INTO project_tasks (
           company_id, project_id, project_name, code, title, description,
           assignee_id, assignee_name, priority, status, start_date, due_date, progress, attachments
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
         RETURNING *`,
        [
          companyId,
          input.projectId,
          input.projectName,
          input.code,
          input.title,
          input.description,
          input.assigneeId && isUuidLike(input.assigneeId) ? input.assigneeId : null,
          input.assigneeName,
          input.priority,
          input.status,
          input.startDate,
          input.dueDate,
          input.progress ?? 0,
          input.attachments ?? [],
        ],
        'tasks.create'
      );
      return mapTask(res.rows[0], []);
    },

    async updateStatus(companyId, taskId, status) {
      if (!isUuidLike(companyId) || !isUuidLike(taskId)) return null;
      const res = await exec<TaskRow>(
        db,
        `UPDATE project_tasks
            SET status = $3,
                progress = CASE WHEN $3 = 'completed' THEN 100 ELSE progress END
          WHERE id = $1 AND company_id = $2
          RETURNING *`,
        [taskId, companyId, status],
        'tasks.updateStatus'
      );
      if (!res.rows[0]) return null;
      const cmMap = await loadComments(db, [taskId]);
      return mapTask(res.rows[0], cmMap.get(taskId) ?? []);
    },

    async addComment(companyId, taskId, comment) {
      if (!isUuidLike(companyId) || !isUuidLike(taskId)) return null;
      await exec(
        db,
        `INSERT INTO task_comments (company_id, task_id, author, role, text) VALUES ($1,$2,$3,$4,$5)`,
        [companyId, taskId, comment.author, comment.role ?? '', comment.text],
        'tasks.addComment'
      );
      return this.findById(companyId, taskId);
    },
  };
}

export function createSiteOpsRepository(db: DbExecutor): ISiteOpsRepository {
  return {
    async listSiteReports(companyId, scope) {
      if (!isUuidLike(companyId)) return [];
      const params: unknown[] = [companyId];
      const where = ['company_id = $1'];
      const sc = buildProjectScopeClause(scope, 'project_id::text', params);
      if (sc.empty) return [];
      if (sc.clause) where.push(sc.clause);
      const res = await exec<Record<string, unknown>>(
        db,
        `SELECT * FROM site_reports WHERE ${where.join(' AND ')} ORDER BY report_date DESC, created_at DESC`,
        params,
        'siteOps.listSiteReports'
      );
      return res.rows.map((r): SiteReport => ({
        id: String(r.id),
        code: String(r.code ?? ''),
        projectId: String(r.project_id),
        projectName: String(r.project_name ?? ''),
        reportType: (r.report_type as SiteReport['reportType']) ?? 'Daily',
        date: String(r.report_date ?? ''),
        submittedBy: String(r.author ?? ''),
        weather: String(r.weather ?? ''),
        workersPresent: num(r.workers_present),
        workCompleted: String(r.progress_summary ?? ''),
        workRemaining: String(r.work_remaining ?? ''),
        materialsUsed: String(r.materials_used ?? ''),
        safetyObservations: String(r.safety_notes ?? ''),
        delaysOrIssues: String(r.delays ?? ''),
        inspectionStatus: (r.inspection_status as SiteReport['inspectionStatus']) ?? 'pending',
        photoLabels: (r.photo_labels as string[]) ?? [],
        managerFeedback: r.manager_feedback ? String(r.manager_feedback) : undefined,
      }));
    },

    async createSiteReport(companyId, input) {
      const res = await exec<Record<string, unknown>>(
        db,
        `INSERT INTO site_reports (
           company_id, project_id, project_name, code, report_type, report_date, author,
           weather, workers_present, progress_summary, work_remaining, delays, safety_notes,
           materials_used, inspection_status, photo_labels, manager_feedback
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
         RETURNING *`,
        [
          companyId,
          input.projectId,
          input.projectName,
          input.code,
          input.reportType,
          input.date,
          input.submittedBy,
          input.weather,
          input.workersPresent,
          input.workCompleted,
          input.workRemaining,
          input.delaysOrIssues,
          input.safetyObservations,
          input.materialsUsed,
          input.inspectionStatus,
          input.photoLabels ?? [],
          input.managerFeedback ?? null,
        ],
        'siteOps.createSiteReport'
      );
      const r = res.rows[0];
      return {
        ...input,
        id: String(r.id),
      };
    },

    async listSafetyIncidents(companyId, scope) {
      if (!isUuidLike(companyId)) return [];
      const params: unknown[] = [companyId];
      const where = ['company_id = $1'];
      const sc = buildProjectScopeClause(scope, 'project_id::text', params);
      if (sc.empty) return [];
      if (sc.clause) where.push(sc.clause);
      const res = await exec<Record<string, unknown>>(
        db,
        `SELECT * FROM safety_incidents WHERE ${where.join(' AND ')} ORDER BY incident_date DESC, created_at DESC`,
        params,
        'siteOps.listSafetyIncidents'
      );
      return res.rows.map((r): SafetyIncident => ({
        id: String(r.id),
        reference: String(r.code ?? ''),
        projectId: String(r.project_id),
        projectName: String(r.project_name ?? ''),
        type: (r.type as SafetyIncident['type']) ?? 'Inspection Finding',
        severity: (r.severity === 'medium' ? 'moderate' : r.severity === 'critical' ? 'high' : r.severity) as SafetyIncident['severity'],
        description: String(r.description ?? ''),
        reportedBy: String(r.reported_by ?? ''),
        date: String(r.incident_date ?? ''),
        correctiveAction: String(r.corrective_action ?? ''),
        status: (r.status as SafetyIncident['status']) ?? 'open',
      }));
    },

    async createSafetyIncident(companyId, input) {
      const res = await exec<{ id: string }>(
        db,
        `INSERT INTO safety_incidents (
           company_id, project_id, project_name, code, type, title, severity,
           incident_date, reported_by, description, corrective_action, status
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         RETURNING id`,
        [
          companyId,
          input.projectId,
          input.projectName,
          input.reference,
          input.type,
          input.type,
          input.severity,
          input.date,
          input.reportedBy,
          input.description,
          input.correctiveAction,
          input.status,
        ],
        'siteOps.createSafetyIncident'
      );
      return { ...input, id: res.rows[0].id };
    },

    async listSiteInstructions(companyId, scope) {
      if (!isUuidLike(companyId)) return [];
      const params: unknown[] = [companyId];
      const where = ['company_id = $1'];
      const sc = buildProjectScopeClause(scope, 'project_id::text', params);
      if (sc.empty) return [];
      if (sc.clause) where.push(sc.clause);
      const res = await exec<Record<string, unknown>>(
        db,
        `SELECT * FROM site_instructions WHERE ${where.join(' AND ')} ORDER BY issued_date DESC, created_at DESC`,
        params,
        'siteOps.listSiteInstructions'
      );
      return res.rows.map((r): SiteInstruction => ({
        id: String(r.id),
        reference: String(r.reference ?? ''),
        projectId: String(r.project_id),
        projectName: String(r.project_name ?? ''),
        title: String(r.title ?? ''),
        issuedBy: String(r.issued_by ?? ''),
        assignedTo: String(r.assigned_to ?? ''),
        dateIssued: String(r.issued_date ?? ''),
        dueDate: String(r.due_date ?? ''),
        details: String(r.details ?? ''),
        status: (r.status === 'issued' ? 'open' : r.status) as SiteInstruction['status'],
      }));
    },

    async findSiteInstructionById(companyId, instructionId) {
      if (!isUuidLike(companyId) || !isUuidLike(instructionId)) return null;
      const res = await exec<Record<string, unknown>>(
        db,
        `SELECT * FROM site_instructions WHERE id = $1 AND company_id = $2`,
        [instructionId, companyId],
        'siteOps.findSiteInstructionById'
      );
      const r = res.rows[0];
      if (!r) return null;
      return {
        id: String(r.id),
        reference: String(r.reference ?? ''),
        projectId: String(r.project_id),
        projectName: String(r.project_name ?? ''),
        title: String(r.title ?? ''),
        issuedBy: String(r.issued_by ?? ''),
        assignedTo: String(r.assigned_to ?? ''),
        dateIssued: String(r.issued_date ?? ''),
        dueDate: String(r.due_date ?? ''),
        details: String(r.details ?? ''),
        status: (r.status === 'issued' ? 'open' : r.status) as SiteInstruction['status'],
      };
    },

    async createSiteInstruction(companyId, input) {
      const res = await exec<{ id: string }>(
        db,
        `INSERT INTO site_instructions (
           company_id, project_id, project_name, reference, title, issued_by,
           assigned_to, issued_date, due_date, status, details
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         RETURNING id`,
        [
          companyId,
          input.projectId,
          input.projectName,
          input.reference,
          input.title,
          input.issuedBy,
          input.assignedTo,
          input.dateIssued,
          input.dueDate,
          input.status,
          input.details,
        ],
        'siteOps.createSiteInstruction'
      );
      return { ...input, id: res.rows[0].id };
    },

    async updateSiteInstructionStatus(companyId, instructionId, status) {
      if (!isUuidLike(companyId) || !isUuidLike(instructionId)) return null;
      await exec(
        db,
        `UPDATE site_instructions SET status = $3 WHERE id = $1 AND company_id = $2`,
        [instructionId, companyId, status],
        'siteOps.updateSiteInstructionStatus'
      );
      return this.findSiteInstructionById(companyId, instructionId);
    },

    async listEquipment(companyId) {
      if (!isUuidLike(companyId)) return [];
      const res = await exec<Record<string, unknown>>(
        db,
        `SELECT * FROM equipment WHERE company_id = $1 ORDER BY created_at DESC`,
        [companyId],
        'siteOps.listEquipment'
      );
      return res.rows.map((r): EquipmentItem => ({
        id: String(r.id),
        code: String(r.code ?? ''),
        name: String(r.name ?? ''),
        category: (r.category as EquipmentItem['category']) || 'Heavy Plant',
        assignedProject: String(r.assigned_project ?? ''),
        operator: String(r.operator ?? ''),
        utilizationPercent: num(r.utilization_percent),
        nextMaintenance: String(r.next_maintenance ?? ''),
        status: (r.status === 'operational' ? 'active' : r.status) as EquipmentItem['status'],
      }));
    },

    async createEquipment(companyId, input) {
      const res = await exec<{ id: string }>(
        db,
        `INSERT INTO equipment (
           company_id, code, name, category, assigned_project, operator,
           status, utilization_percent, next_maintenance
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         RETURNING id`,
        [
          companyId,
          input.code,
          input.name,
          input.category,
          input.assignedProject,
          input.operator,
          input.status,
          input.utilizationPercent,
          input.nextMaintenance,
        ],
        'siteOps.createEquipment'
      );
      return { ...input, id: res.rows[0].id };
    },
  };
}

export function createQsRepository(db: DbExecutor): IQsRepository {
  return {
    async listBoqItems(companyId, scope) {
      if (!isUuidLike(companyId)) return [];
      const params: unknown[] = [companyId];
      const where = ['company_id = $1'];
      const sc = buildProjectScopeClause(scope, 'project_id::text', params);
      if (sc.empty) return [];
      if (sc.clause) where.push(sc.clause);
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM boq_items WHERE ${where.join(' AND ')} ORDER BY code ASC`, params, 'qs.listBoqItems');
      return res.rows.map((r): BoqItem => ({
        id: String(r.id),
        itemCode: String(r.code ?? ''),
        projectId: String(r.project_id),
        projectName: String(r.project_name ?? ''),
        section: String(r.section ?? ''),
        description: String(r.description ?? ''),
        unit: String(r.unit ?? ''),
        plannedQty: num(r.planned_qty),
        measuredQty: num(r.executed_qty),
        unitRate: num(r.unit_rate),
        plannedTotal: num(r.planned_total),
        actualCost: num(r.actual_total),
        status: (r.status as BoqItem['status']) ?? 'on_track',
      }));
    },

    async createBoqItem(companyId, input) {
      const res = await exec<{ id: string }>(
        db,
        `INSERT INTO boq_items (
           company_id, project_id, project_name, code, section, description, unit,
           planned_qty, executed_qty, unit_rate, planned_total, actual_total, status
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
        [
          companyId, input.projectId, input.projectName, input.itemCode, input.section, input.description,
          input.unit, input.plannedQty, input.measuredQty, input.unitRate, input.plannedTotal, input.actualCost, input.status,
        ],
        'qs.createBoqItem'
      );
      return { ...input, id: res.rows[0].id };
    },

    async listMeasurements(companyId, scope) {
      if (!isUuidLike(companyId)) return [];
      const params: unknown[] = [companyId];
      const where = ['company_id = $1'];
      const sc = buildProjectScopeClause(scope, 'project_id::text', params);
      if (sc.empty) return [];
      if (sc.clause) where.push(sc.clause);
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM measurements WHERE ${where.join(' AND ')} ORDER BY measured_date DESC`, params, 'qs.listMeasurements');
      return res.rows.map((r): MeasurementRecord => ({
        id: String(r.id),
        reference: String(r.boq_code ?? ''),
        projectId: String(r.project_id),
        projectName: String(r.project_name ?? ''),
        boqCode: String(r.boq_code ?? ''),
        description: String(r.description ?? ''),
        dimensionSpec: String(r.dimension_spec ?? ''),
        quantity: num(r.measured_qty),
        unit: String(r.unit ?? ''),
        measuredBy: String(r.measured_by ?? ''),
        date: String(r.measured_date ?? ''),
        status: (r.status as MeasurementRecord['status']) ?? (r.verified ? 'verified' : 'draft'),
      }));
    },

    async createMeasurement(companyId, input) {
      const res = await exec<{ id: string }>(
        db,
        `INSERT INTO measurements (
           company_id, project_id, project_name, boq_code, description, dimension_spec,
           measured_qty, unit, measured_by, measured_date, verified, status
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
        [
          companyId, input.projectId, input.projectName, input.boqCode, input.description, input.dimensionSpec,
          input.quantity, input.unit, input.measuredBy, input.date, input.status === 'verified', input.status,
        ],
        'qs.createMeasurement'
      );
      return { ...input, id: res.rows[0].id };
    },

    async listRateAnalysis(companyId) {
      if (!isUuidLike(companyId)) return [];
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM rate_analysis WHERE company_id = $1 ORDER BY item_code ASC`, [companyId], 'qs.listRateAnalysis');
      return res.rows.map((r): RateAnalysisItem => ({
        id: String(r.id),
        code: String(r.item_code ?? ''),
        trade: String(r.trade ?? ''),
        description: String(r.description ?? ''),
        unit: String(r.unit ?? ''),
        materialCost: num(r.material_cost),
        laborCost: num(r.labor_cost),
        equipmentCost: num(r.equipment_cost),
        overheadPct: num(r.overhead_percent),
        totalRate: num(r.total_rate),
        lastUpdated: String(r.last_updated ?? iso(r.created_at)),
      }));
    },

    async listValuations(companyId, scope) {
      if (!isUuidLike(companyId)) return [];
      const params: unknown[] = [companyId];
      const where = ['company_id = $1'];
      const sc = buildProjectScopeClause(scope, 'project_id::text', params);
      if (sc.empty) return [];
      if (sc.clause) where.push(sc.clause);
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM valuations WHERE ${where.join(' AND ')} ORDER BY created_at DESC`, params, 'qs.listValuations');
      return res.rows.map((r): ValuationRecord => ({
        id: String(r.id),
        certificateNo: String(r.certificate_no ?? ''),
        projectId: String(r.project_id),
        projectName: String(r.project_name ?? ''),
        period: String(r.period ?? ''),
        grossWorkDone: num(r.gross_work_done),
        retentionAmount: num(r.retention_amount),
        previousCertified: num(r.previous_certified),
        netCertified: num(r.net_certified),
        status: (r.status as ValuationRecord['status']) ?? 'submitted',
        date: String(r.submitted_date ?? ''),
      }));
    },

    async createValuation(companyId, input) {
      const res = await exec<{ id: string }>(
        db,
        `INSERT INTO valuations (
           company_id, project_id, project_name, certificate_no, period,
           gross_work_done, retention_amount, previous_certified, net_certified, status, submitted_date
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
        [
          companyId, input.projectId, input.projectName, input.certificateNo, input.period,
          input.grossWorkDone, input.retentionAmount, input.previousCertified, input.netCertified, input.status, input.date,
        ],
        'qs.createValuation'
      );
      return { ...input, id: res.rows[0].id };
    },

    async listVariations(companyId, scope) {
      if (!isUuidLike(companyId)) return [];
      const params: unknown[] = [companyId];
      const where = ['company_id = $1'];
      const sc = buildProjectScopeClause(scope, 'project_id::text', params);
      if (sc.empty) return [];
      if (sc.clause) where.push(sc.clause);
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM variation_orders WHERE ${where.join(' AND ')} ORDER BY created_at DESC`, params, 'qs.listVariations');
      return res.rows.map((r): VariationOrder => ({
        id: String(r.id),
        voNumber: String(r.reference ?? ''),
        projectId: String(r.project_id),
        projectName: String(r.project_name ?? ''),
        title: String(r.title ?? ''),
        reason: String(r.reason ?? ''),
        costImpact: num(r.cost_impact),
        scheduleImpactDays: num(r.schedule_impact_days),
        submittedBy: String(r.requested_by ?? ''),
        date: iso(r.created_at).slice(0, 10),
        status: (r.status as VariationOrder['status']) ?? 'pending_review',
      }));
    },

    async findVariationById(companyId, variationId) {
      if (!isUuidLike(companyId) || !isUuidLike(variationId)) return null;
      const res = await exec<Record<string, unknown>>(
        db,
        `SELECT * FROM variation_orders WHERE id = $1 AND company_id = $2`,
        [variationId, companyId],
        'qs.findVariationById'
      );
      const r = res.rows[0];
      if (!r) return null;
      return {
        id: String(r.id),
        voNumber: String(r.reference ?? ''),
        projectId: String(r.project_id),
        projectName: String(r.project_name ?? ''),
        title: String(r.title ?? ''),
        reason: String(r.reason ?? ''),
        costImpact: num(r.cost_impact),
        scheduleImpactDays: num(r.schedule_impact_days),
        submittedBy: String(r.requested_by ?? ''),
        date: iso(r.created_at).slice(0, 10),
        status: (r.status as VariationOrder['status']) ?? 'pending_review',
      };
    },

    async createVariation(companyId, input) {
      const res = await exec<{ id: string }>(
        db,
        `INSERT INTO variation_orders (
           company_id, project_id, project_name, reference, title, reason,
           cost_impact, schedule_impact_days, requested_by, status
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [
          companyId, input.projectId, input.projectName, input.voNumber, input.title, input.reason,
          input.costImpact, input.scheduleImpactDays, input.submittedBy, input.status,
        ],
        'qs.createVariation'
      );
      return { ...input, id: res.rows[0].id };
    },

    async updateVariationStatus(companyId, variationId, status) {
      if (!isUuidLike(companyId) || !isUuidLike(variationId)) return null;
      await exec(
        db,
        `UPDATE variation_orders SET status = $3 WHERE id = $1 AND company_id = $2`,
        [variationId, companyId, status],
        'qs.updateVariationStatus'
      );
      return this.findVariationById(companyId, variationId);
    },
  };
}

export function createGovernanceRepository(db: DbExecutor): IGovernanceRepository {
  return {
    async listRisks(companyId, scope) {
      if (!isUuidLike(companyId)) return [];
      const params: unknown[] = [companyId];
      const where = ['company_id = $1'];
      if (scope.mode === 'assigned') {
        if (scope.allowedProjectIds.length === 0) return [];
        params.push(scope.allowedProjectIds);
        where.push(`(project_id IS NULL OR project_id::text = ANY($${params.length}::text[]))`);
      }
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM project_risks WHERE ${where.join(' AND ')} ORDER BY created_at DESC`, params, 'governance.listRisks');
      return res.rows.map((r): RiskItem => ({
        id: String(r.id),
        code: String(r.code ?? ''),
        projectId: r.project_id ? String(r.project_id) : undefined,
        projectName: String(r.project_name ?? ''),
        category: (r.category as RiskItem['category']) || 'Technical',
        title: String(r.title ?? ''),
        probability: (r.probability as RiskItem['probability']) || 'moderate',
        impact: (r.impact as RiskItem['impact']) || 'moderate',
        owner: String(r.owner ?? ''),
        mitigationPlan: String(r.mitigation_plan || r.mitigation || ''),
        status: (r.status === 'monitoring' ? 'mitigating' : r.status) as RiskItem['status'],
      }));
    },

    async findRiskById(companyId, riskId) {
      if (!isUuidLike(companyId) || !isUuidLike(riskId)) return null;
      const res = await exec<Record<string, unknown>>(
        db,
        `SELECT * FROM project_risks WHERE id = $1 AND company_id = $2`,
        [riskId, companyId],
        'governance.findRiskById'
      );
      const r = res.rows[0];
      if (!r) return null;
      return {
        id: String(r.id),
        code: String(r.code ?? ''),
        projectId: r.project_id ? String(r.project_id) : undefined,
        projectName: String(r.project_name ?? ''),
        category: (r.category as RiskItem['category']) || 'Technical',
        title: String(r.title ?? ''),
        probability: (r.probability as RiskItem['probability']) || 'moderate',
        impact: (r.impact as RiskItem['impact']) || 'moderate',
        owner: String(r.owner ?? ''),
        mitigationPlan: String(r.mitigation_plan || r.mitigation || ''),
        status: (r.status === 'monitoring' ? 'mitigating' : r.status) as RiskItem['status'],
      };
    },

    async createRisk(companyId, input) {
      const projId = input.projectId && isUuidLike(input.projectId) ? input.projectId : null;
      const res = await exec<{ id: string }>(
        db,
        `INSERT INTO project_risks (
           company_id, project_id, project_name, code, title, category,
           probability, severity, likelihood, impact, mitigation, mitigation_plan, owner, status
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
        [
          companyId, projId, input.projectName, input.code, input.title, input.category,
          input.probability, input.impact === 'moderate' ? 'medium' : input.impact,
          input.probability, input.impact, input.mitigationPlan, input.mitigationPlan, input.owner, input.status,
        ],
        'governance.createRisk'
      );
      return { ...input, id: res.rows[0].id };
    },

    async updateRiskStatus(companyId, riskId, status) {
      if (!isUuidLike(companyId) || !isUuidLike(riskId)) return null;
      await exec(
        db,
        `UPDATE project_risks SET status = $3 WHERE id = $1 AND company_id = $2`,
        [riskId, companyId, status],
        'governance.updateRiskStatus'
      );
      return this.findRiskById(companyId, riskId);
    },

    async listContracts(companyId) {
      if (!isUuidLike(companyId)) return [];
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM contracts WHERE company_id = $1 ORDER BY created_at DESC`, [companyId], 'governance.listContracts');
      return res.rows.map((r): ContractRecord => ({
        id: String(r.id),
        contractNumber: String(r.reference ?? ''),
        title: String(r.title ?? ''),
        type: (r.type as ContractRecord['type']) || 'Client Main Contract',
        counterparty: String(r.counterparty ?? ''),
        projectName: String(r.project_name ?? ''),
        value: num(r.value),
        startDate: String(r.start_date ?? ''),
        endDate: String(r.end_date ?? ''),
        status: (r.status as ContractRecord['status']) || 'active',
      }));
    },

    async createContract(companyId, input) {
      const res = await exec<{ id: string }>(
        db,
        `INSERT INTO contracts (
           company_id, reference, title, counterparty, project_name, type, value, start_date, end_date, status
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [
          companyId, input.contractNumber, input.title, input.counterparty, input.projectName,
          input.type, input.value, input.startDate, input.endDate, input.status,
        ],
        'governance.createContract'
      );
      return { ...input, id: res.rows[0].id };
    },
  };
}
