/**
 * CONSTRUXA — PostgreSQL Repositories:
 * Documents, Communication, Notifications, Approvals, AI, Private Engineers & Audit Logs
 */

import type {
  AiMessage,
  AiProposedAction,
  ApprovalItem,
  AuditLogEntry,
  DocumentItem,
  EngineerInvitation,
  EngineeringEstimate,
  MessageThread,
  NotificationItem,
} from '../../../src/types/construxa';
import type {
  IAiRepository,
  IApprovalRepository,
  IAuditRepository,
  ICommunicationRepository,
  IDocumentRepository,
  INotificationRepository,
  IProfessionalRepository,
  StoredDocumentRecord,
} from '../contracts';
import { newUuid } from '../../core/crypto';
import {
  type DbExecutor,
  buildProjectScopeClause,
  exec,
  iso,
  isUuidLike,
  normalizePagination,
  num,
} from './helpers';

export function createDocumentRepository(db: DbExecutor): IDocumentRepository {
  function mapDoc(r: Record<string, unknown>): StoredDocumentRecord {
    return {
      id: String(r.id),
      title: String(r.title ?? ''),
      category: r.category as DocumentItem['category'],
      projectId: r.project_id ? String(r.project_id) : undefined,
      projectName: r.project_name ? String(r.project_name) : undefined,
      version: String(r.version ?? '1.0'),
      uploadedBy: String(r.uploaded_by ?? ''),
      updatedAt: iso(r.updated_at),
      size: String(r.size_label ?? '0 KB'),
      accessLevel: (r.access_level as DocumentItem['accessLevel']) || 'Project Team',
      approvalStatus: (r.approval_status as DocumentItem['approvalStatus']) || 'draft',
      fileType: String(r.file_type ?? 'PDF'),
      versions: (r.versions as DocumentItem['versions']) ?? [],
      storageKey: r.storage_key ? String(r.storage_key) : undefined,
      mimeType: r.mime_type ? String(r.mime_type) : undefined,
      sizeBytes: r.size_bytes != null ? num(r.size_bytes) : undefined,
    };
  }

  return {
    async list(companyId, scope) {
      if (!isUuidLike(companyId)) return [];
      const params: unknown[] = [companyId];
      const where = ['company_id = $1', 'deleted_at IS NULL'];
      if (scope.mode === 'assigned') {
        if (scope.allowedProjectIds.length === 0) return [];
        params.push(scope.allowedProjectIds);
        where.push(`(project_id IS NULL OR project_id::text = ANY($${params.length}::text[]))`);
      }
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM documents WHERE ${where.join(' AND ')} ORDER BY updated_at DESC`, params, 'documents.list');
      return res.rows.map(mapDoc);
    },

    async findById(companyId, documentId) {
      if (!isUuidLike(companyId) || !isUuidLike(documentId)) return null;
      const res = await exec<Record<string, unknown>>(
        db,
        `SELECT * FROM documents WHERE id = $1 AND company_id = $2 AND deleted_at IS NULL`,
        [documentId, companyId],
        'documents.findById'
      );
      return res.rows[0] ? mapDoc(res.rows[0]) : null;
    },

    async create(companyId, input) {
      const projId = input.projectId && isUuidLike(input.projectId) ? input.projectId : null;
      const res = await exec<Record<string, unknown>>(
        db,
        `INSERT INTO documents (
           company_id, project_id, project_name, title, category, version, uploaded_by,
           size_label, size_bytes, mime_type, file_type, storage_key, access_level, approval_status, versions
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb) RETURNING *`,
        [
          companyId, projId, input.projectName ?? null, input.title, input.category, input.version ?? '1.0',
          input.uploadedBy, input.size ?? '0 KB', input.sizeBytes ?? null, input.mimeType ?? null,
          input.fileType ?? 'PDF', input.storageKey ?? null, input.accessLevel, input.approvalStatus,
          JSON.stringify(input.versions ?? []),
        ],
        'documents.create'
      );
      const created = mapDoc(res.rows[0]);
      await exec(
        db,
        `INSERT INTO document_versions (company_id, document_id, version_label, storage_key, size_bytes, author_name, change_note)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [companyId, created.id, created.version, created.storageKey ?? null, created.sizeBytes ?? null, created.uploadedBy, 'Initial upload'],
        'documents.create.version'
      );
      return created;
    },

    async updateApprovalStatus(companyId, documentId, status) {
      if (!isUuidLike(companyId) || !isUuidLike(documentId)) return null;
      const res = await exec<Record<string, unknown>>(
        db,
        `UPDATE documents SET approval_status = $3 WHERE id = $1 AND company_id = $2 AND deleted_at IS NULL RETURNING *`,
        [documentId, companyId, status],
        'documents.updateApprovalStatus'
      );
      return res.rows[0] ? mapDoc(res.rows[0]) : null;
    },
  };
}

export function createCommunicationRepository(db: DbExecutor): ICommunicationRepository {
  async function loadMessagesForConversations(ids: string[]): Promise<Map<string, MessageThread['messages']>> {
    const map = new Map<string, MessageThread['messages']>();
    if (ids.length === 0) return map;
    const res = await exec<Record<string, unknown>>(
      db,
      `SELECT id, conversation_id, sender, role, body, created_at
       FROM messages WHERE conversation_id = ANY($1::uuid[]) ORDER BY created_at ASC`,
      [ids],
      'communication.loadMessages'
    );
    for (const r of res.rows) {
      const cid = String(r.conversation_id);
      const arr = map.get(cid) ?? [];
      arr.push({
        id: String(r.id),
        sender: String(r.sender ?? ''),
        role: String(r.role ?? ''),
        text: String(r.body ?? ''),
        timestamp: iso(r.created_at),
      });
      map.set(cid, arr);
    }
    return map;
  }

  return {
    async listThreads(companyId) {
      if (!isUuidLike(companyId)) return [];
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM conversations WHERE company_id = $1 ORDER BY updated_at DESC`, [companyId], 'communication.listThreads');
      const msgMap = await loadMessagesForConversations(res.rows.map((r) => String(r.id)));
      return res.rows.map((r): MessageThread => ({
        id: String(r.id),
        title: String(r.title ?? ''),
        channel: (r.channel as MessageThread['channel']) || 'project',
        projectName: r.project_name ? String(r.project_name) : undefined,
        participants: (r.participants as string[]) ?? [],
        messages: msgMap.get(String(r.id)) ?? [],
        unreadCount: num(r.unread_count),
      }));
    },

    async findThreadById(companyId, threadId) {
      if (!isUuidLike(companyId) || !isUuidLike(threadId)) return null;
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM conversations WHERE id = $1 AND company_id = $2`, [threadId, companyId], 'communication.findThreadById');
      const r = res.rows[0];
      if (!r) return null;
      const msgMap = await loadMessagesForConversations([threadId]);
      return {
        id: String(r.id),
        title: String(r.title ?? ''),
        channel: (r.channel as MessageThread['channel']) || 'project',
        projectName: r.project_name ? String(r.project_name) : undefined,
        participants: (r.participants as string[]) ?? [],
        messages: msgMap.get(threadId) ?? [],
        unreadCount: num(r.unread_count),
      };
    },

    async appendMessage(companyId, threadId, message) {
      if (!isUuidLike(companyId) || !isUuidLike(threadId)) return null;
      const exists = await exec<{ id: string }>(db, `SELECT id FROM conversations WHERE id = $1 AND company_id = $2`, [threadId, companyId], 'communication.checkThread');
      if (!exists.rows[0]) return null;
      await exec(
        db,
        `INSERT INTO messages (company_id, conversation_id, sender, role, body) VALUES ($1,$2,$3,$4,$5)`,
        [companyId, threadId, message.sender, message.role, message.text],
        'communication.appendMessage'
      );
      await exec(db, `UPDATE conversations SET updated_at = now() WHERE id = $1`, [threadId], 'communication.touchThread');
      return this.findThreadById(companyId, threadId);
    },
  };
}

export function createNotificationRepository(db: DbExecutor): INotificationRepository {
  function mapNotif(r: Record<string, unknown>): NotificationItem {
    return {
      id: String(r.id),
      title: String(r.title ?? ''),
      message: String(r.message ?? ''),
      category: (r.category as NotificationItem['category']) || 'system',
      timestamp: iso(r.created_at),
      read: Boolean(r.is_read),
      targetRoute: String(r.target_route ?? '/app/overview'),
    };
  }

  return {
    async list(companyId, userId) {
      if (!isUuidLike(userId)) return [];
      if (companyId && isUuidLike(companyId)) {
        const res = await exec<Record<string, unknown>>(
          db,
          `SELECT * FROM notifications
           WHERE (user_id = $1 OR (user_id IS NULL AND company_id = $2))
           ORDER BY created_at DESC LIMIT 100`,
          [userId, companyId],
          'notifications.list'
        );
        return res.rows.map(mapNotif);
      }
      const res = await exec<Record<string, unknown>>(
        db,
        `SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
        [userId],
        'notifications.list'
      );
      return res.rows.map(mapNotif);
    },

    async create(companyId, userId, input) {
      const cId = companyId && isUuidLike(companyId) ? companyId : null;
      const uId = userId && isUuidLike(userId) ? userId : null;
      const res = await exec<Record<string, unknown>>(
        db,
        `INSERT INTO notifications (company_id, user_id, title, message, category, target_route)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [cId, uId, input.title, input.message, input.category, input.targetRoute],
        'notifications.create'
      );
      return mapNotif(res.rows[0]);
    },

    async markRead(companyId, userId, notificationId) {
      if (!isUuidLike(userId) || !isUuidLike(notificationId)) return null;
      const cId = companyId && isUuidLike(companyId) ? companyId : null;
      const res = cId
        ? await exec<Record<string, unknown>>(
            db,
            `UPDATE notifications SET is_read = true, read_at = now()
             WHERE id = $1 AND (user_id = $2 OR (user_id IS NULL AND company_id = $3)) RETURNING *`,
            [notificationId, userId, cId],
            'notifications.markRead'
          )
        : await exec<Record<string, unknown>>(
            db,
            `UPDATE notifications SET is_read = true, read_at = now()
             WHERE id = $1 AND user_id = $2 RETURNING *`,
            [notificationId, userId],
            'notifications.markRead'
          );
      return res.rows[0] ? mapNotif(res.rows[0]) : null;
    },

    async markAllRead(companyId, userId) {
      if (!isUuidLike(userId)) return 0;
      const cId = companyId && isUuidLike(companyId) ? companyId : null;
      const res = cId
        ? await exec(
            db,
            `UPDATE notifications SET is_read = true, read_at = now()
             WHERE is_read = false AND (user_id = $1 OR (user_id IS NULL AND company_id = $2))`,
            [userId, cId],
            'notifications.markAllRead'
          )
        : await exec(
            db,
            `UPDATE notifications SET is_read = true, read_at = now() WHERE is_read = false AND user_id = $1`,
            [userId],
            'notifications.markAllRead'
          );
      return res.rowCount ?? 0;
    },
  };
}

export function createApprovalRepository(db: DbExecutor): IApprovalRepository {
  function mapApproval(r: Record<string, unknown>): ApprovalItem {
    return {
      id: String(r.id),
      reference: String(r.reference ?? ''),
      type: r.type as ApprovalItem['type'],
      title: String(r.title ?? ''),
      description: String(r.description ?? ''),
      requester: String(r.requester ?? ''),
      projectId: r.project_id ? String(r.project_id) : undefined,
      projectName: r.project_name ? String(r.project_name) : undefined,
      amount: r.amount != null ? num(r.amount) : undefined,
      supportingDocs: (r.supporting_docs as string[]) ?? [],
      submittedAt: iso(r.submitted_at),
      requiredApproverRole: String(r.required_approver_role ?? ''),
      status: (r.status as ApprovalItem['status']) || 'pending',
      linkedEntityId: r.linked_entity_id ? String(r.linked_entity_id) : undefined,
      history: (r.history as ApprovalItem['history']) ?? [],
    };
  }

  return {
    async list(companyId, scope) {
      if (!isUuidLike(companyId)) return [];
      const params: unknown[] = [companyId];
      const where = ['company_id = $1'];
      if (scope.mode === 'assigned') {
        const sc = buildProjectScopeClause(scope, 'project_id::text', params);
        if (sc.empty) return [];
        if (sc.clause) where.push(`(project_id IS NULL OR ${sc.clause})`);
      }
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM approval_requests WHERE ${where.join(' AND ')} ORDER BY submitted_at DESC`, params, 'approvals.list');
      return res.rows.map(mapApproval);
    },

    async findById(companyId, approvalId) {
      if (!isUuidLike(companyId) || !isUuidLike(approvalId)) return null;
      const res = await exec<Record<string, unknown>>(db, `SELECT * FROM approval_requests WHERE id = $1 AND company_id = $2`, [approvalId, companyId], 'approvals.findById');
      return res.rows[0] ? mapApproval(res.rows[0]) : null;
    },

    async create(companyId, input) {
      const projId = input.projectId && isUuidLike(input.projectId) ? input.projectId : null;
      const res = await exec<Record<string, unknown>>(
        db,
        `INSERT INTO approval_requests (
           company_id, reference, type, title, description, requester, project_id, project_name,
           amount, supporting_docs, required_approver_role, status, linked_entity_id, history
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb) RETURNING *`,
        [
          companyId, input.reference, input.type, input.title, input.description, input.requester,
          projId, input.projectName ?? null, input.amount ?? null, input.supportingDocs ?? [],
          input.requiredApproverRole, input.status, input.linkedEntityId ?? null, JSON.stringify(input.history ?? []),
        ],
        'approvals.create'
      );
      return mapApproval(res.rows[0]);
    },

    async decide(companyId, approvalId, status, historyEntry) {
      if (!isUuidLike(companyId) || !isUuidLike(approvalId)) return null;
      const existing = await this.findById(companyId, approvalId);
      if (!existing) return null;
      const nextHistory = [...existing.history, historyEntry];
      const res = await exec<Record<string, unknown>>(
        db,
        `UPDATE approval_requests
            SET status = $3, history = $4::jsonb, decided_at = now()
          WHERE id = $1 AND company_id = $2
          RETURNING *`,
        [approvalId, companyId, status, JSON.stringify(nextHistory)],
        'approvals.decide'
      );
      await exec(
        db,
        `INSERT INTO approval_actions (company_id, approval_request_id, actor_name, action, comment)
         VALUES ($1,$2,$3,$4,$5)`,
        [companyId, approvalId, historyEntry.actor, status, historyEntry.comment],
        'approvals.decide.ledger'
      );
      return res.rows[0] ? mapApproval(res.rows[0]) : null;
    },
  };
}

export function createAiRepository(db: DbExecutor): IAiRepository {
  function mapMsg(r: Record<string, unknown>): AiMessage {
    return {
      id: String(r.id),
      role: r.role as AiMessage['role'],
      content: String(r.content ?? ''),
      timestamp: iso(r.created_at),
      contextLabel: r.context_label ? String(r.context_label) : undefined,
      findings: (r.findings as string[]) ?? undefined,
      claims: (r.claims as AiMessage['claims']) ?? undefined,
      proposedAction: (r.proposed_action as AiProposedAction) ?? undefined,
    };
  }

  return {
    async listMessages(companyId, userId) {
      if (!isUuidLike(userId)) return [];
      if (companyId && isUuidLike(companyId)) {
        const res = await exec<Record<string, unknown>>(
          db,
          `SELECT * FROM ai_messages WHERE user_id = $1 AND company_id = $2 ORDER BY created_at ASC LIMIT 200`,
          [userId, companyId],
          'ai.listMessages'
        );
        return res.rows.map(mapMsg);
      }
      const res = await exec<Record<string, unknown>>(
        db,
        `SELECT * FROM ai_messages WHERE user_id = $1 AND company_id IS NULL ORDER BY created_at ASC LIMIT 200`,
        [userId],
        'ai.listMessages'
      );
      return res.rows.map(mapMsg);
    },

    async findMessageById(companyId, userId, messageId) {
      if (!isUuidLike(userId) || !isUuidLike(messageId)) return null;
      const cId = companyId && isUuidLike(companyId) ? companyId : null;
      const res = cId
        ? await exec<Record<string, unknown>>(
            db,
            `SELECT * FROM ai_messages WHERE id = $1 AND user_id = $2 AND company_id = $3`,
            [messageId, userId, cId],
            'ai.findMessageById'
          )
        : await exec<Record<string, unknown>>(
            db,
            `SELECT * FROM ai_messages WHERE id = $1 AND user_id = $2 AND company_id IS NULL`,
            [messageId, userId],
            'ai.findMessageById'
          );
      return res.rows[0] ? mapMsg(res.rows[0]) : null;
    },

    async createMessage(companyId, userId, input) {
      const cId = companyId && isUuidLike(companyId) ? companyId : null;
      const res = await exec<Record<string, unknown>>(
        db,
        `INSERT INTO ai_messages (
           company_id, user_id, role, content, context_label, findings, claims, proposed_action
         ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb) RETURNING *`,
        [
          cId,
          userId,
          input.role,
          input.content,
          input.contextLabel ?? null,
          input.findings ? JSON.stringify(input.findings) : null,
          input.claims ? JSON.stringify(input.claims) : null,
          input.proposedAction ? JSON.stringify(input.proposedAction) : null,
        ],
        'ai.createMessage'
      );
      return mapMsg(res.rows[0]);
    },

    async updateProposedActionStatus(companyId, userId, messageId, status) {
      const existing = await this.findMessageById(companyId, userId, messageId);
      if (!existing || !existing.proposedAction) return null;
      const cId = companyId && isUuidLike(companyId) ? companyId : null;
      const updatedAction: AiProposedAction = { ...existing.proposedAction, status };
      const res = cId
        ? await exec<Record<string, unknown>>(
            db,
            `UPDATE ai_messages SET proposed_action = $2::jsonb
             WHERE id = $1 AND user_id = $3 AND company_id = $4 RETURNING *`,
            [messageId, JSON.stringify(updatedAction), userId, cId],
            'ai.updateProposedActionStatus'
          )
        : await exec<Record<string, unknown>>(
            db,
            `UPDATE ai_messages SET proposed_action = $2::jsonb
             WHERE id = $1 AND user_id = $3 AND company_id IS NULL RETURNING *`,
            [messageId, JSON.stringify(updatedAction), userId],
            'ai.updateProposedActionStatus'
          );
      return res.rows[0] ? mapMsg(res.rows[0]) : null;
    },
  };
}

export function createProfessionalRepository(db: DbExecutor): IProfessionalRepository {
  function mapEstimate(r: Record<string, unknown>): EngineeringEstimate {
    return {
      id: String(r.id),
      projectName: String(r.project_name ?? ''),
      clientName: String(r.client_name ?? ''),
      elementType: String(r.element_type ?? ''),
      volumeOrArea: String(r.volume_or_area ?? ''),
      status: (r.status as EngineeringEstimate['status']) || 'ai_draft_needs_review',
      estimatedCost: num(r.estimated_cost),
      notes: String(r.notes ?? ''),
      updatedAt: iso(r.updated_at),
    };
  }

  function mapInvite(r: Record<string, unknown>): EngineerInvitation {
    return {
      id: String(r.id),
      companyName: String(r.company_name ?? ''),
      projectName: String(r.project_name ?? ''),
      scope: String(r.scope ?? ''),
      invitedBy: String(r.invited_by ?? ''),
      date: String(r.invite_date ?? ''),
      feeArrangement: String(r.fee_arrangement ?? ''),
      status: (r.status as EngineerInvitation['status']) || 'pending',
    };
  }

  return {
    async listEstimates(userId) {
      if (!isUuidLike(userId)) return [];
      const res = await exec<Record<string, unknown>>(
        db,
        `SELECT * FROM engineering_estimates WHERE user_id = $1 ORDER BY updated_at DESC`,
        [userId],
        'professional.listEstimates'
      );
      return res.rows.map(mapEstimate);
    },

    async findEstimateById(userId, estimateId) {
      if (!isUuidLike(userId) || !isUuidLike(estimateId)) return null;
      const res = await exec<Record<string, unknown>>(
        db,
        `SELECT * FROM engineering_estimates WHERE id = $1 AND user_id = $2`,
        [estimateId, userId],
        'professional.findEstimateById'
      );
      return res.rows[0] ? mapEstimate(res.rows[0]) : null;
    },

    async createEstimate(userId, input) {
      const res = await exec<Record<string, unknown>>(
        db,
        `INSERT INTO engineering_estimates (
           user_id, project_name, client_name, element_type, volume_or_area, status, estimated_cost, notes
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
        [
          userId, input.projectName, input.clientName, input.elementType,
          input.volumeOrArea, input.status, input.estimatedCost, input.notes,
        ],
        'professional.createEstimate'
      );
      return mapEstimate(res.rows[0]);
    },

    async verifyEstimate(userId, estimateId) {
      if (!isUuidLike(userId) || !isUuidLike(estimateId)) return null;
      const res = await exec<Record<string, unknown>>(
        db,
        `UPDATE engineering_estimates SET status = 'verified_by_engineer' WHERE id = $1 AND user_id = $2 RETURNING *`,
        [estimateId, userId],
        'professional.verifyEstimate'
      );
      return res.rows[0] ? mapEstimate(res.rows[0]) : null;
    },

    async listInvitations(userId) {
      if (!isUuidLike(userId)) return [];
      const res = await exec<Record<string, unknown>>(
        db,
        `SELECT * FROM engineer_invitations WHERE engineer_user_id = $1 ORDER BY created_at DESC`,
        [userId],
        'professional.listInvitations'
      );
      return res.rows.map(mapInvite);
    },

    async findInvitationById(userId, invitationId) {
      if (!isUuidLike(userId) || !isUuidLike(invitationId)) return null;
      const res = await exec<Record<string, unknown>>(
        db,
        `SELECT * FROM engineer_invitations WHERE id = $1 AND engineer_user_id = $2`,
        [invitationId, userId],
        'professional.findInvitationById'
      );
      return res.rows[0] ? mapInvite(res.rows[0]) : null;
    },

    async respondInvitation(userId, invitationId, status) {
      if (!isUuidLike(userId) || !isUuidLike(invitationId)) return null;
      const res = await exec<Record<string, unknown>>(
        db,
        `UPDATE engineer_invitations SET status = $3 WHERE id = $1 AND engineer_user_id = $2 RETURNING *`,
        [invitationId, userId, status],
        'professional.respondInvitation'
      );
      return res.rows[0] ? mapInvite(res.rows[0]) : null;
    },
  };
}

export function createAuditRepository(db: DbExecutor): IAuditRepository {
  function mapAudit(r: Record<string, unknown>): AuditLogEntry {
    return {
      id: String(r.id),
      timestamp: iso(r.created_at),
      actor: String(r.actor_email ?? 'system'),
      role: String(r.actor_role_snapshot ?? ''),
      module: String(r.module ?? ''),
      action: String(r.action ?? ''),
      target: `${String(r.target_type ?? '')}:${String(r.target_id ?? '')}`,
      severity: (r.severity as AuditLogEntry['severity']) || 'info',
    };
  }

  return {
    async record(entry) {
      const id = newUuid();
      const timestamp = new Date().toISOString();
      const cId = entry.companyId && isUuidLike(entry.companyId) ? entry.companyId : null;
      const actorId = entry.actorUserId && isUuidLike(entry.actorUserId) ? entry.actorUserId : null;
      await exec(
        db,
        `INSERT INTO audit_logs (
           id, company_id, actor_user_id, actor_email, actor_role_snapshot, module,
           action, target_type, target_id, severity, metadata, ip_address, request_id
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13)`,
        [
          id,
          cId,
          actorId,
          entry.actorEmail,
          entry.actorRoleSnapshot,
          entry.module,
          entry.action,
          entry.targetType,
          entry.targetId,
          entry.severity,
          JSON.stringify(entry.metadata ?? {}),
          entry.ipAddress ?? null,
          entry.requestId ?? null,
        ],
        'audit.record'
      );
      return {
        id,
        timestamp,
        actor: entry.actorEmail,
        role: entry.actorRoleSnapshot,
        module: entry.module,
        action: entry.action,
        target: `${entry.targetType}:${entry.targetId}`,
        severity: entry.severity,
      };
    },

    async list(companyId, pagination) {
      const p = normalizePagination(pagination);
      if (!isUuidLike(companyId)) return { items: [], total: 0, page: p.page, pageSize: p.pageSize };
      const params: unknown[] = [companyId];
      const where = ['company_id = $1'];
      if (p.search) {
        params.push(`%${p.search}%`);
        where.push(`(action ILIKE $${params.length} OR module ILIKE $${params.length} OR actor_email ILIKE $${params.length})`);
      }
      const whereSql = where.join(' AND ');
      const countRes = await exec<{ total: string }>(db, `SELECT COUNT(*)::text AS total FROM audit_logs WHERE ${whereSql}`, params, 'audit.count');
      const listParams = [...params, p.pageSize, (p.page - 1) * p.pageSize];
      const res = await exec<Record<string, unknown>>(
        db,
        `SELECT * FROM audit_logs WHERE ${whereSql} ORDER BY created_at DESC LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams,
        'audit.list'
      );
      return { items: res.rows.map(mapAudit), total: num(countRes.rows[0]?.total), page: p.page, pageSize: p.pageSize };
    },
  };
}
