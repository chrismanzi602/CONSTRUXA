// server.ts
import express2 from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer as createViteServer } from "vite";

// server/config/env.ts
import crypto from "node:crypto";
import dotenv from "dotenv";
dotenv.config();
var isProd = process.env.NODE_ENV === "production";
var configuredJwtSecret = process.env.JWT_ACCESS_SECRET?.trim() || "";
var ephemeralDevSecret = configuredJwtSecret ? "" : crypto.randomBytes(32).toString("hex");
function parseOrigins(raw) {
  const defaults = ["http://localhost:3000", "http://127.0.0.1:3000"];
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl && /^https?:\/\//i.test(appUrl)) {
    defaults.push(appUrl.replace(/\/+$/, ""));
  }
  if (!raw?.trim()) return Array.from(new Set(defaults));
  const extra = raw.split(",").map((o) => o.trim().replace(/\/+$/, "")).filter((o) => /^https?:\/\//i.test(o));
  return Array.from(/* @__PURE__ */ new Set([...defaults, ...extra]));
}
var rawCookieSecure = process.env.COOKIE_SECURE?.trim().toLowerCase();
var cookieSecure = rawCookieSecure === "true" ? true : rawCookieSecure === "false" ? false : isProd || (process.env.APP_URL?.startsWith("https://") ?? false);
var rawSameSite = process.env.COOKIE_SAME_SITE?.trim().toLowerCase();
var cookieSameSite = rawSameSite === "strict" ? "strict" : rawSameSite === "lax" ? "lax" : cookieSecure ? "none" : "lax";
var envConfig = {
  nodeEnv: process.env.NODE_ENV || "development",
  isProduction: isProd,
  port: Number(process.env.PORT) || 3e3,
  appUrl: (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, ""),
  corsOrigins: parseOrigins(process.env.CORS_ALLOWED_ORIGINS),
  jwtAccessSecret: configuredJwtSecret || ephemeralDevSecret,
  jwtSecretFromEnv: Boolean(configuredJwtSecret),
  jwtIssuer: process.env.JWT_ISSUER?.trim() || "construxa-api",
  jwtAudience: process.env.JWT_AUDIENCE?.trim() || "construxa-clients",
  accessTokenTtlSeconds: Math.max(60, Number(process.env.ACCESS_TOKEN_TTL_SECONDS) || 900),
  // 15m default
  refreshTokenTtlDays: Math.max(1, Number(process.env.REFRESH_TOKEN_TTL_DAYS) || 7),
  refreshCookieName: process.env.REFRESH_COOKIE_NAME?.trim() || "cx_refresh_token",
  cookieSecure,
  cookieSameSite,
  geminiApiKeyConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
  databaseUrlConfigured: Boolean(process.env.DATABASE_URL?.trim())
};
if (isProd && !envConfig.jwtSecretFromEnv) {
  throw new Error("FATAL: JWT_ACCESS_SECRET must be set in production environment.");
}

// server/core/logger.ts
var REDACTED_KEYS = /* @__PURE__ */ new Set([
  "password",
  "passwordhash",
  "newpassword",
  "currentpassword",
  "token",
  "accesstoken",
  "refreshtoken",
  "authorization",
  "cookie",
  "set-cookie",
  "secret",
  "apikey",
  "gemini_api_key",
  "jwt_access_secret",
  "database_url"
]);
function redactSensitiveData(value, depth = 0) {
  if (depth > 5 || value === null || value === void 0) return value;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item, depth + 1));
  }
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (REDACTED_KEYS.has(k.toLowerCase())) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = redactSensitiveData(v, depth + 1);
      }
    }
    return out;
  }
  return "[UNSERIALIZABLE]";
}
function emit(level, message, meta) {
  const payload = {
    level,
    time: (/* @__PURE__ */ new Date()).toISOString(),
    message,
    ...meta ? redactSensitiveData(meta) : {}
  };
  const line = JSON.stringify(payload);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }
}
var logger = {
  info: (message, meta) => emit("info", message, meta),
  warn: (message, meta) => emit("warn", message, meta),
  error: (message, meta) => emit("error", message, meta)
};

// server/app.ts
import cors from "cors";
import express from "express";
import helmet from "helmet";

// server/core/errors.ts
var AppError = class _AppError extends Error {
  constructor(params) {
    super(params.message);
    this.name = "AppError";
    this.statusCode = params.statusCode;
    this.code = params.code;
    this.fieldErrors = params.fieldErrors;
    this.details = params.details;
    this.isOperational = params.isOperational ?? true;
    Object.setPrototypeOf(this, _AppError.prototype);
  }
};
function databaseNotConnectedError(operation) {
  return new AppError({
    statusCode: 503,
    code: "DATABASE_NOT_CONNECTED",
    message: operation ? `Database is not connected yet. Connect the PostgreSQL adapter before calling ${operation}.` : "Database is not connected yet. Configure and register the PostgreSQL adapter to enable persistent operations."
  });
}
function isAppError(err) {
  return err instanceof AppError;
}

// server/config/cors.ts
function buildCorsOptions() {
  const allowed = new Set(envConfig.corsOrigins);
  return {
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With", "X-Request-Id"],
    exposedHeaders: ["X-Request-Id"],
    maxAge: 600,
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/+$/, "");
      if (allowed.has(normalized)) {
        return callback(null, true);
      }
      return callback(
        new AppError({
          statusCode: 403,
          code: "FORBIDDEN",
          message: `Origin ${normalized} is not permitted by CORS policy.`
        })
      );
    }
  };
}

// server/core/response.ts
function sendSuccess(res, data, message = "OK", statusCode = 200, meta = {}) {
  const requestId = res.locals.requestId;
  return res.status(statusCode).json({
    success: true,
    message,
    data,
    meta: requestId ? { requestId, ...meta } : meta
  });
}
function sendError(res, statusCode, code, message, options) {
  const requestId = res.locals.requestId;
  const errorPayload = { code };
  if (options?.fieldErrors && Object.keys(options.fieldErrors).length > 0) {
    errorPayload.fieldErrors = options.fieldErrors;
  }
  if (options?.details !== void 0) {
    errorPayload.details = options.details;
  }
  return res.status(statusCode).json({
    success: false,
    message,
    error: errorPayload,
    ...requestId ? { meta: { requestId } } : {}
  });
}

// server/middleware/errorHandler.ts
function notFoundApiHandler(req, res) {
  sendError(res, 404, "NOT_FOUND", `API endpoint not found: ${req.method} ${req.originalUrl}`);
}
function errorHandler(err, req, res, _next) {
  if (isAppError(err)) {
    if (err.statusCode >= 500 && err.code !== "DATABASE_NOT_CONNECTED") {
      logger.error(err.message, {
        requestId: req.requestId,
        code: err.code,
        path: req.originalUrl,
        method: req.method
      });
    }
    sendError(res, err.statusCode, err.code, err.message, {
      fieldErrors: err.fieldErrors,
      details: err.details
    });
    return;
  }
  if (err && typeof err === "object" && "type" in err && err.type === "entity.parse.failed") {
    sendError(res, 400, "VALIDATION_ERROR", "Request body contains invalid JSON.");
    return;
  }
  logger.error("Unhandled server error", {
    requestId: req.requestId,
    path: req.originalUrl,
    method: req.method,
    errorName: err instanceof Error ? err.name : "UnknownError",
    errorMessage: err instanceof Error ? err.message : String(err)
  });
  sendError(res, 500, "INTERNAL_ERROR", "An unexpected server error occurred.");
}

// server/middleware/rateLimit.ts
import { rateLimit } from "express-rate-limit";
function createLimiter(windowMs, max, message) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      sendError(res, 429, "RATE_LIMITED", message);
    }
  });
}
var generalApiLimiter = createLimiter(
  15 * 60 * 1e3,
  600,
  "Too many API requests from this client. Please try again shortly."
);
var authRateLimiter = createLimiter(
  15 * 60 * 1e3,
  40,
  "Too many authentication attempts. Please wait before trying again."
);
var aiRateLimiter = createLimiter(
  15 * 60 * 1e3,
  60,
  "Too many AI requests. Please wait before submitting another query."
);

// server/middleware/requestId.ts
import crypto2 from "node:crypto";
function requestIdMiddleware(req, res, next) {
  const incoming = req.headers["x-request-id"];
  const id = typeof incoming === "string" && /^[a-zA-Z0-9._-]{8,64}$/.test(incoming) ? incoming : crypto2.randomUUID();
  req.requestId = id;
  res.locals.requestId = id;
  res.setHeader("X-Request-Id", id);
  next();
}

// server/modules/ai/ai.provider.ts
import { GoogleGenAI } from "@google/genai";
var GEMINI_MODEL = "gemini-helium";
function extractJsonText(raw) {
  const trimmed = raw.trim();
  if (trimmed.startsWith("```")) {
    return trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  }
  return trimmed;
}
var GeminiAiProvider = class {
  constructor() {
    this.name = "gemini";
  }
  get isConfigured() {
    return Boolean(process.env.GEMINI_API_KEY?.trim());
  }
  getClient() {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      throw new AppError({
        statusCode: 503,
        code: "SERVICE_UNAVAILABLE",
        message: "AI service is not configured on the server (GEMINI_API_KEY missing)."
      });
    }
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
  }
  async answerQuery(input) {
    const client = this.getClient();
    const schema = {
      type: "object",
      properties: {
        content: { type: "string" },
        findings: { type: "array", items: { type: "string" } },
        claims: {
          type: "array",
          items: {
            type: "object",
            properties: {
              label: { type: "string" },
              kind: {
                type: "string",
                enum: ["verified", "user_provided", "estimated", "recommendation", "missing"]
              }
            },
            required: ["label", "kind"]
          }
        },
        proposedAction: {
          type: "object",
          properties: {
            title: { type: "string" },
            actionType: {
              type: "string",
              enum: ["create_task", "prepare_material_request", "draft_expense", "generate_report", "project_summary"]
            },
            reason: { type: "string" },
            affectedProject: { type: "string" },
            relevantData: { type: "string" },
            expectedConsequence: { type: "string" }
          },
          required: ["title", "actionType", "reason", "affectedProject", "relevantData", "expectedConsequence"]
        }
      },
      required: ["content", "findings", "claims"]
    };
    try {
      const interaction = await client.interactions.create({
        model: GEMINI_MODEL,
        store: false,
        system_instruction: 'You are CONSTRUXA AI, an enterprise construction operations analyst. Answer STRICTLY from the authorized workspace context JSON provided. Never invent financial totals, quantities, dates, approvals, or project facts that are missing from the context; explicitly mark missing data using claims with kind="missing". Never assume authority to modify records directly; only suggest a proposedAction for human approval when clearly helpful.',
        input: `User Role Summary: ${input.userRoleSummary}
Context Scope: ${input.contextLabel}
Authorized Workspace Data (JSON):
${input.authorizedContextJson}

User Question: ${input.prompt}`,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema
        }
      });
      const text = interaction.output_text;
      if (!text) {
        throw new Error("Empty response received from Gemini Interactions API.");
      }
      const parsed = JSON.parse(extractJsonText(text));
      return {
        content: parsed.content,
        findings: Array.isArray(parsed.findings) ? parsed.findings : [],
        claims: Array.isArray(parsed.claims) ? parsed.claims : [],
        ...parsed.proposedAction ? { proposedAction: parsed.proposedAction } : {}
      };
    } catch (err) {
      if (err instanceof AppError) throw err;
      logger.error("Gemini AI query failed", {
        errorMessage: err instanceof Error ? err.message : String(err)
      });
      throw new AppError({
        statusCode: 502,
        code: "SERVICE_UNAVAILABLE",
        message: "AI provider failed to process the request. Please try again later."
      });
    }
  }
  async proposeRole(description, availablePermissions, availableModules) {
    const client = this.getClient();
    const schema = {
      type: "object",
      properties: {
        roleName: { type: "string" },
        modules: { type: "array", items: { type: "string" } },
        permissions: { type: "array", items: { type: "string" } },
        rationale: { type: "string" }
      },
      required: ["roleName", "modules", "permissions", "rationale"]
    };
    try {
      const interaction = await client.interactions.create({
        model: GEMINI_MODEL,
        store: false,
        system_instruction: "You design least-privilege RBAC roles for CONSTRUXA construction companies. ONLY choose modules from the allowed modules list and permissions from the allowed permissions list.",
        input: `Allowed Modules: ${availableModules.join(", ")}
Allowed Permissions (caller possesses these): ${availablePermissions.join(", ")}
Role Description: ${description}`,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema
        }
      });
      const text = interaction.output_text;
      if (!text) {
        throw new Error("Empty response received from Gemini Interactions API.");
      }
      const parsed = JSON.parse(extractJsonText(text));
      const permSet = new Set(availablePermissions);
      const modSet = new Set(availableModules);
      return {
        roleName: parsed.roleName,
        modules: (parsed.modules || []).filter((m) => modSet.has(m)),
        permissions: (parsed.permissions || []).filter((p) => permSet.has(p)),
        rationale: parsed.rationale
      };
    } catch (err) {
      if (err instanceof AppError) throw err;
      logger.error("Gemini role proposal failed", {
        errorMessage: err instanceof Error ? err.message : String(err)
      });
      throw new AppError({
        statusCode: 502,
        code: "SERVICE_UNAVAILABLE",
        message: "AI provider failed to generate a role proposal. Please try again later."
      });
    }
  }
};
var activeProvider = new GeminiAiProvider();
function getAiProvider() {
  return activeProvider;
}

// server/modules/ai/ai.routes.ts
import { Router } from "express";
import { z } from "zod";

// server/core/crypto.ts
import crypto3 from "node:crypto";
var SCRYPT_N = 16384;
var SCRYPT_R = 8;
var SCRYPT_P = 1;
var KEY_LEN = 64;
var SALT_LEN = 16;
function scryptAsync(password, salt, keyLen, options) {
  return new Promise((resolve, reject) => {
    crypto3.scrypt(password, salt, keyLen, options, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(derivedKey);
    });
  });
}
async function hashPassword(password) {
  const salt = crypto3.randomBytes(SALT_LEN);
  const derived = await scryptAsync(password, salt, KEY_LEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString("hex")}$${derived.toString("hex")}`;
}
async function verifyPassword(password, storedHash) {
  const parts = storedHash.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const saltHex = parts[4];
  const expectedHex = parts[5];
  if (!Number.isInteger(n) || !Number.isInteger(r) || !Number.isInteger(p) || !saltHex || !expectedHex) {
    return false;
  }
  try {
    const salt = Buffer.from(saltHex, "hex");
    const expected = Buffer.from(expectedHex, "hex");
    const derived = await scryptAsync(password, salt, expected.length, { N: n, r, p });
    if (derived.length !== expected.length) return false;
    return crypto3.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}
function generateOpaqueToken(bytes = 48) {
  return crypto3.randomBytes(bytes).toString("base64url");
}
function hashToken(rawToken) {
  return crypto3.createHash("sha256").update(rawToken).digest("hex");
}
function timingSafeEqualsString(a, b) {
  const aBuf = Buffer.from(a, "utf8");
  const bBuf = Buffer.from(b, "utf8");
  if (aBuf.length !== bBuf.length) return false;
  return crypto3.timingSafeEqual(aBuf, bBuf);
}
function newUuid() {
  return crypto3.randomUUID();
}

// server/repositories/unconfigured.ts
function fail(operation) {
  return Promise.reject(databaseNotConnectedError(operation));
}
var unconfiguredRepos = {
  users: {
    findById: () => fail("users.findById"),
    findByEmail: () => fail("users.findByEmail"),
    listByCompany: () => fail("users.listByCompany"),
    create: () => fail("users.create"),
    updatePassword: () => fail("users.updatePassword"),
    updateStatus: () => fail("users.updateStatus"),
    markEmailVerified: () => fail("users.markEmailVerified"),
    enableTwoFactor: () => fail("users.enableTwoFactor"),
    assignRoles: () => fail("users.assignRoles")
  },
  sessions: {
    create: () => fail("sessions.create"),
    findById: () => fail("sessions.findById"),
    findByRefreshTokenHash: () => fail("sessions.findByRefreshTokenHash"),
    findByPreviousTokenHash: () => fail("sessions.findByPreviousTokenHash"),
    rotateToken: () => fail("sessions.rotateToken"),
    revokeSession: () => fail("sessions.revokeSession"),
    revokeFamily: () => fail("sessions.revokeFamily"),
    revokeAllForUser: () => fail("sessions.revokeAllForUser"),
    listActiveForUser: () => fail("sessions.listActiveForUser")
  },
  actionTokens: {
    create: () => fail("actionTokens.create"),
    findValidByHash: () => fail("actionTokens.findValidByHash"),
    markConsumed: () => fail("actionTokens.markConsumed")
  },
  leads: {
    create: () => fail("leads.create")
  },
  companies: {
    findById: () => fail("companies.findById"),
    create: () => fail("companies.create"),
    update: () => fail("companies.update"),
    getSubscription: () => fail("companies.getSubscription"),
    saveSubscription: () => fail("companies.saveSubscription")
  },
  roles: {
    listForCompany: () => fail("roles.listForCompany"),
    findById: () => fail("roles.findById"),
    findByIds: () => fail("roles.findByIds"),
    createCustom: () => fail("roles.createCustom"),
    updateCustom: () => fail("roles.updateCustom"),
    deleteCustom: () => fail("roles.deleteCustom")
  },
  projects: {
    list: () => fail("projects.list"),
    findById: () => fail("projects.findById"),
    isMember: () => fail("projects.isMember"),
    create: () => fail("projects.create"),
    update: () => fail("projects.update"),
    archive: () => fail("projects.archive"),
    addMilestone: () => fail("projects.addMilestone"),
    addMember: () => fail("projects.addMember"),
    removeMember: () => fail("projects.removeMember")
  },
  tasks: {
    list: () => fail("tasks.list"),
    findById: () => fail("tasks.findById"),
    create: () => fail("tasks.create"),
    updateStatus: () => fail("tasks.updateStatus"),
    addComment: () => fail("tasks.addComment")
  },
  finance: {
    listExpenses: () => fail("finance.listExpenses"),
    findExpenseById: () => fail("finance.findExpenseById"),
    createExpense: () => fail("finance.createExpense"),
    updateExpenseStatus: () => fail("finance.updateExpenseStatus"),
    markExpensePaid: () => fail("finance.markExpensePaid"),
    listInvoices: () => fail("finance.listInvoices"),
    createInvoice: () => fail("finance.createInvoice"),
    listBankAccounts: () => fail("finance.listBankAccounts"),
    listBudgetRevisions: () => fail("finance.listBudgetRevisions"),
    createBudgetRevision: () => fail("finance.createBudgetRevision"),
    getCashFlowSeries: () => fail("finance.getCashFlowSeries")
  },
  procurement: {
    listRequests: () => fail("procurement.listRequests"),
    findRequestById: () => fail("procurement.findRequestById"),
    createRequest: () => fail("procurement.createRequest"),
    updateRequestStage: () => fail("procurement.updateRequestStage"),
    listRfqs: () => fail("procurement.listRfqs"),
    listRfqsForSupplier: () => fail("procurement.listRfqsForSupplier"),
    createRfq: () => fail("procurement.createRfq"),
    listQuotations: () => fail("procurement.listQuotations"),
    createQuotation: () => fail("procurement.createQuotation"),
    listPurchaseOrders: () => fail("procurement.listPurchaseOrders"),
    findPurchaseOrderById: () => fail("procurement.findPurchaseOrderById"),
    createPurchaseOrder: () => fail("procurement.createPurchaseOrder"),
    updatePurchaseOrderStatus: () => fail("procurement.updatePurchaseOrderStatus"),
    updatePurchaseOrderDelivery: () => fail("procurement.updatePurchaseOrderDelivery"),
    listSuppliers: () => fail("procurement.listSuppliers"),
    findSupplierById: () => fail("procurement.findSupplierById"),
    findSupplierByUserId: () => fail("procurement.findSupplierByUserId"),
    createSupplier: () => fail("procurement.createSupplier"),
    addSupplierProduct: () => fail("procurement.addSupplierProduct")
  },
  inventory: {
    listMaterials: () => fail("inventory.listMaterials"),
    findMaterialById: () => fail("inventory.findMaterialById"),
    createMaterial: () => fail("inventory.createMaterial"),
    adjustMaterialQty: () => fail("inventory.adjustMaterialQty"),
    listWarehouses: () => fail("inventory.listWarehouses"),
    listMovements: () => fail("inventory.listMovements"),
    createMovement: () => fail("inventory.createMovement"),
    listDamaged: () => fail("inventory.listDamaged"),
    createDamaged: () => fail("inventory.createDamaged")
  },
  workforce: {
    listEmployees: () => fail("workforce.listEmployees"),
    findEmployeeById: () => fail("workforce.findEmployeeById"),
    createEmployee: () => fail("workforce.createEmployee"),
    updateEmployeeStatus: () => fail("workforce.updateEmployeeStatus"),
    listLeaveRequests: () => fail("workforce.listLeaveRequests"),
    findLeaveRequestById: () => fail("workforce.findLeaveRequestById"),
    createLeaveRequest: () => fail("workforce.createLeaveRequest"),
    updateLeaveStatus: () => fail("workforce.updateLeaveStatus"),
    listCandidates: () => fail("workforce.listCandidates"),
    createCandidate: () => fail("workforce.createCandidate"),
    updateCandidateStage: () => fail("workforce.updateCandidateStage"),
    listPerformanceReviews: () => fail("workforce.listPerformanceReviews"),
    listTrainingRecords: () => fail("workforce.listTrainingRecords"),
    listPayrollRecords: () => fail("workforce.listPayrollRecords"),
    findPayrollById: () => fail("workforce.findPayrollById"),
    updatePayrollStatus: () => fail("workforce.updatePayrollStatus")
  },
  siteOps: {
    listSiteReports: () => fail("siteOps.listSiteReports"),
    createSiteReport: () => fail("siteOps.createSiteReport"),
    listSafetyIncidents: () => fail("siteOps.listSafetyIncidents"),
    createSafetyIncident: () => fail("siteOps.createSafetyIncident"),
    listSiteInstructions: () => fail("siteOps.listSiteInstructions"),
    findSiteInstructionById: () => fail("siteOps.findSiteInstructionById"),
    createSiteInstruction: () => fail("siteOps.createSiteInstruction"),
    updateSiteInstructionStatus: () => fail("siteOps.updateSiteInstructionStatus"),
    listEquipment: () => fail("siteOps.listEquipment"),
    createEquipment: () => fail("siteOps.createEquipment")
  },
  qs: {
    listBoqItems: () => fail("qs.listBoqItems"),
    createBoqItem: () => fail("qs.createBoqItem"),
    listMeasurements: () => fail("qs.listMeasurements"),
    createMeasurement: () => fail("qs.createMeasurement"),
    listRateAnalysis: () => fail("qs.listRateAnalysis"),
    listValuations: () => fail("qs.listValuations"),
    createValuation: () => fail("qs.createValuation"),
    listVariations: () => fail("qs.listVariations"),
    findVariationById: () => fail("qs.findVariationById"),
    createVariation: () => fail("qs.createVariation"),
    updateVariationStatus: () => fail("qs.updateVariationStatus")
  },
  governance: {
    listRisks: () => fail("governance.listRisks"),
    findRiskById: () => fail("governance.findRiskById"),
    createRisk: () => fail("governance.createRisk"),
    updateRiskStatus: () => fail("governance.updateRiskStatus"),
    listContracts: () => fail("governance.listContracts"),
    createContract: () => fail("governance.createContract")
  },
  documents: {
    list: () => fail("documents.list"),
    findById: () => fail("documents.findById"),
    create: () => fail("documents.create"),
    updateApprovalStatus: () => fail("documents.updateApprovalStatus")
  },
  communication: {
    listThreads: () => fail("communication.listThreads"),
    findThreadById: () => fail("communication.findThreadById"),
    appendMessage: () => fail("communication.appendMessage")
  },
  notifications: {
    list: () => fail("notifications.list"),
    create: () => fail("notifications.create"),
    markRead: () => fail("notifications.markRead"),
    markAllRead: () => fail("notifications.markAllRead")
  },
  approvals: {
    list: () => fail("approvals.list"),
    findById: () => fail("approvals.findById"),
    create: () => fail("approvals.create"),
    decide: () => fail("approvals.decide")
  },
  ai: {
    listMessages: () => fail("ai.listMessages"),
    findMessageById: () => fail("ai.findMessageById"),
    createMessage: () => fail("ai.createMessage"),
    updateProposedActionStatus: () => fail("ai.updateProposedActionStatus")
  },
  professional: {
    listEstimates: () => fail("professional.listEstimates"),
    findEstimateById: () => fail("professional.findEstimateById"),
    createEstimate: () => fail("professional.createEstimate"),
    verifyEstimate: () => fail("professional.verifyEstimate"),
    listInvitations: () => fail("professional.listInvitations"),
    findInvitationById: () => fail("professional.findInvitationById"),
    respondInvitation: () => fail("professional.respondInvitation")
  },
  audit: {
    record: () => fail("audit.record"),
    list: () => fail("audit.list")
  }
};
var unconfiguredUow = {
  withTransaction: () => fail("unitOfWork.withTransaction")
};
var unconfiguredDatabaseAdapter = {
  name: "unconfigured",
  isConnected: false,
  repositories: unconfiguredRepos,
  unitOfWork: unconfiguredUow,
  healthCheck: async () => ({
    connected: false,
    details: "No PostgreSQL DatabaseAdapter has been registered. Data-dependent endpoints will return 503 DATABASE_NOT_CONNECTED."
  })
};

// server/repositories/registry.ts
var activeAdapter = unconfiguredDatabaseAdapter;
function getDatabaseAdapter() {
  return activeAdapter;
}
function getRepositories() {
  return activeAdapter.repositories;
}
function getUnitOfWork() {
  return activeAdapter.unitOfWork;
}
function isDatabaseConnected() {
  return activeAdapter.isConnected;
}

// server/core/helpers.ts
function getProjectScope(req) {
  if (!req.auth) {
    return { mode: "assigned", allowedProjectIds: [] };
  }
  return {
    mode: req.auth.projectScope,
    allowedProjectIds: req.auth.assignedProjectIds
  };
}
async function assertProjectInScope(companyId, projectId, req) {
  const repos = getRepositories();
  const project = await repos.projects.findById(companyId, projectId);
  if (!project) {
    throw new AppError({
      statusCode: 404,
      code: "NOT_FOUND",
      message: "Project not found in your company workspace."
    });
  }
  if (req.auth && req.auth.projectScope !== "all") {
    const isListed = req.auth.assignedProjectIds.includes(projectId);
    const isDbMember = isListed || await repos.projects.isMember(companyId, projectId, req.auth.userId);
    if (!isDbMember) {
      throw new AppError({
        statusCode: 403,
        code: "FORBIDDEN",
        message: "You are not assigned to this project."
      });
    }
  }
  return project;
}
function clientAuditContext(req) {
  return {
    companyId: req.auth?.companyId ?? null,
    actorUserId: req.auth?.userId ?? null,
    actorEmail: req.auth?.user.email ?? "anonymous",
    actorRoleSnapshot: req.auth?.user.roleIds.join(",") ?? "public",
    ipAddress: req.ip || null,
    requestId: req.requestId || null
  };
}
function todayIsoDate() {
  return (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
}
function shortCode(prefix) {
  return `${prefix}-${newUuid().replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}
function roundMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
function clientMetaFromRequest(req) {
  const ua = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : null;
  return {
    device: ua ? ua.slice(0, 120) : "Web Browser",
    ipAddress: req.ip || null,
    userAgent: ua,
    requestId: req.requestId || null
  };
}

// src/config/roles.ts
var BUILT_IN_ROLES = [
  {
    id: "ceo",
    name: "CEO / Company Owner",
    description: "Executive oversight across all projects, financial controls, approvals, and governance.",
    isCustom: false,
    department: "Executive",
    projectScope: "all",
    modules: ["overview", "projects", "finance", "site_ops", "workforce", "procurement", "inventory", "qs", "equipment", "contracts", "tasks", "documents", "communication", "reports", "risk", "settings"],
    permissions: [
      "overview.view",
      "projects.view",
      "projects.create",
      "projects.edit",
      "projects.compare",
      "finance.view",
      "finance.approve",
      "finance.manage_budget",
      "finance.invoices",
      "finance.payments",
      "finance.payroll",
      "procurement.view",
      "procurement.approve_po",
      "contracts.view",
      "contracts.manage",
      "suppliers.view",
      "warehouse.manage",
      "materials.manage_stock",
      "equipment.view",
      "site_reports.view",
      "workforce.view",
      "workforce.approve_leave",
      "tasks.view",
      "tasks.manage",
      "qs.view",
      "risk.view",
      "risk.manage",
      "audit.view",
      "documents.view",
      "documents.upload",
      "documents.approve",
      "communication.view",
      "reports.view",
      "approvals.view",
      "approvals.decide",
      "ai.use",
      "settings.company",
      "settings.roles",
      "subscription.manage"
    ]
  },
  {
    id: "project_manager",
    name: "Project Manager",
    description: "Manages assigned projects, milestones, tasks, site reporting, material requests, and team coordination.",
    isCustom: false,
    department: "Operations",
    projectScope: "assigned",
    modules: ["overview", "projects", "procurement", "tasks", "documents", "communication", "reports"],
    permissions: [
      "overview.view",
      "projects.view",
      "projects.create",
      "projects.edit",
      "projects.compare",
      "finance.view",
      "procurement.view",
      "procurement.request_material",
      "suppliers.view",
      "workforce.view",
      "tasks.view",
      "tasks.manage",
      "site_reports.view",
      "documents.view",
      "documents.upload",
      "communication.view",
      "reports.view",
      "approvals.view",
      "approvals.decide",
      "ai.use"
    ]
  },
  {
    id: "finance_manager",
    name: "Finance Manager",
    description: "Controls budgets, expenses, invoices, cash flow, financial approvals, and reporting.",
    isCustom: false,
    department: "Finance",
    projectScope: "all",
    modules: ["overview", "projects", "finance", "procurement", "documents", "communication", "reports"],
    permissions: [
      "overview.view",
      "projects.view",
      "projects.compare",
      "finance.view",
      "finance.record_expense",
      "finance.manage_budget",
      "finance.approve",
      "finance.invoices",
      "finance.payments",
      "procurement.view",
      "documents.view",
      "documents.upload",
      "communication.view",
      "reports.view",
      "approvals.view",
      "approvals.decide",
      "ai.use"
    ]
  },
  {
    id: "procurement_officer",
    name: "Procurement Officer",
    description: "Handles material requests, supplier RFQs, quotation comparisons, purchase orders, and deliveries.",
    isCustom: false,
    department: "Procurement",
    projectScope: "all",
    modules: ["overview", "projects", "procurement", "contracts", "documents", "communication", "reports"],
    permissions: [
      "overview.view",
      "projects.view",
      "procurement.view",
      "procurement.request_material",
      "procurement.manage_rfq",
      "procurement.create_po",
      "contracts.view",
      "materials.manage_stock",
      "suppliers.view",
      "documents.view",
      "documents.upload",
      "communication.view",
      "reports.view",
      "approvals.view",
      "ai.use"
    ]
  },
  {
    id: "site_manager",
    name: "Site Manager",
    description: "Field execution: daily site logs, attendance, inspections, safety observations, and material usage.",
    isCustom: false,
    department: "Field Operations",
    projectScope: "assigned",
    modules: ["overview", "projects", "procurement", "tasks", "documents", "communication", "site_ops", "equipment"],
    permissions: [
      "overview.view",
      "projects.view",
      "procurement.view",
      "procurement.request_material",
      "materials.manage_stock",
      "workforce.view",
      "tasks.view",
      "tasks.manage",
      "tasks.update_own",
      "site_reports.view",
      "site_reports.submit",
      "safety.manage",
      "equipment.view",
      "equipment.manage",
      "documents.view",
      "documents.upload",
      "communication.view",
      "ai.use"
    ]
  },
  {
    id: "hr_manager",
    name: "HR Manager",
    description: "Workforce directory, employee onboarding, role invitations, attendance, leave requests, and allocation.",
    isCustom: false,
    department: "Human Resources",
    projectScope: "all",
    modules: ["overview", "workforce", "documents", "communication", "reports"],
    permissions: [
      "overview.view",
      "workforce.view",
      "workforce.manage",
      "workforce.approve_leave",
      "hr.recruitment",
      "hr.payroll",
      "hr.performance",
      "documents.view",
      "documents.upload",
      "communication.view",
      "reports.view",
      "approvals.view",
      "approvals.decide",
      "ai.use"
    ]
  },
  {
    id: "quantity_surveyor",
    name: "Quantity Surveyor",
    description: "Manages BOQs, site measurements, estimations, rate analysis, cost control, valuations, and variation orders.",
    isCustom: false,
    department: "Commercial / QS",
    projectScope: "all",
    modules: ["overview", "projects", "qs", "finance", "documents", "reports", "communication"],
    permissions: [
      "overview.view",
      "projects.view",
      "projects.compare",
      "finance.view",
      "qs.view",
      "qs.manage_boq",
      "qs.valuations",
      "qs.variations",
      "contracts.view",
      "documents.view",
      "documents.upload",
      "reports.view",
      "communication.view",
      "approvals.view",
      "ai.use"
    ]
  },
  {
    id: "storekeeper",
    name: "Storekeeper",
    description: "Operates warehouses, material receipts, issues, stock transfers, low-stock monitoring, and reconciliation reports.",
    isCustom: false,
    department: "Warehouse & Inventory",
    projectScope: "all",
    modules: ["overview", "inventory", "procurement", "documents", "reports", "communication"],
    permissions: [
      "overview.view",
      "projects.view",
      "procurement.view",
      "procurement.request_material",
      "materials.manage_stock",
      "warehouse.manage",
      "suppliers.view",
      "documents.view",
      "documents.upload",
      "reports.view",
      "communication.view",
      "ai.use"
    ]
  },
  {
    id: "employee",
    name: "Employee / Worker",
    description: "Workspace for assigned tasks, schedules, leave requests, and company announcements.",
    isCustom: false,
    department: "Field Crew",
    projectScope: "assigned",
    modules: ["overview", "tasks", "documents", "communication"],
    permissions: [
      "overview.view",
      "projects.view",
      "tasks.view",
      "tasks.update_own",
      "documents.view",
      "communication.view"
    ]
  },
  {
    id: "private_engineer",
    name: "Private Engineer",
    description: "Independent professional workspace for civil/structural engineers, architects, and consultants.",
    isCustom: false,
    department: "Independent Practice",
    projectScope: "assigned",
    modules: ["overview", "projects", "documents", "communication", "reports"],
    permissions: [
      "overview.view",
      "projects.view",
      "projects.create",
      "projects.edit",
      "qs.view",
      "qs.manage_boq",
      "documents.view",
      "documents.upload",
      "communication.view",
      "reports.view",
      "ai.use"
    ]
  },
  {
    id: "supplier",
    name: "Supplier",
    description: "External supplier portal for product catalogue, RFQs, quotation offers, purchase orders, and deliveries.",
    isCustom: false,
    department: "External Supplier",
    projectScope: "assigned",
    modules: ["overview", "procurement", "documents", "communication"],
    permissions: [
      "overview.view",
      "suppliers.manage_own",
      "documents.view",
      "documents.upload",
      "communication.view"
    ]
  }
];

// server/core/roles.ts
function getBuiltInRoles() {
  return BUILT_IN_ROLES;
}
function resolveAccessFromRoles(roles) {
  const permissions = /* @__PURE__ */ new Set();
  const modules = /* @__PURE__ */ new Set();
  let projectScope = "assigned";
  for (const role of roles) {
    for (const perm of role.permissions) {
      permissions.add(perm);
    }
    for (const mod of role.modules) {
      modules.add(mod);
    }
    if (role.projectScope === "all") {
      projectScope = "all";
    }
  }
  return { roles, permissions, modules, projectScope };
}
function sanitizeUserAccount(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    title: user.title,
    accountType: user.accountType,
    roleIds: [...user.roleIds],
    department: user.department,
    assignedProjectIds: [...user.assignedProjectIds],
    companyId: user.companyId,
    avatarInitials: user.avatarInitials,
    status: user.status,
    emailVerified: user.emailVerified
  };
}
function computeInitials(name) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "CX";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

// server/core/tokens.ts
import crypto4 from "node:crypto";
function base64UrlEncode(input) {
  return Buffer.from(input).toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function base64UrlDecode(input) {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - padded.length % 4) % 4;
  return Buffer.from(`${padded}${"=".repeat(padLen)}`, "base64").toString("utf8");
}
function signHmacSha256(signingInput, secret) {
  return base64UrlEncode(crypto4.createHmac("sha256", secret).update(signingInput).digest());
}
function signAccessToken(claims) {
  const nowSec = Math.floor(Date.now() / 1e3);
  const expSec = nowSec + envConfig.accessTokenTtlSeconds;
  const header = { alg: "HS256", typ: "JWT" };
  const payload = {
    sub: claims.userId,
    sid: claims.sessionId,
    cid: claims.companyId,
    typ: claims.accountType,
    roles: claims.roleIds,
    iss: envConfig.jwtIssuer,
    aud: envConfig.jwtAudience,
    iat: nowSec,
    exp: expSec,
    jti: crypto4.randomUUID()
  };
  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = signHmacSha256(signingInput, envConfig.jwtAccessSecret);
  return {
    token: `${signingInput}.${signature}`,
    expiresIn: envConfig.accessTokenTtlSeconds,
    expiresAt: new Date(expSec * 1e3).toISOString()
  };
}
function verifyAccessToken(token) {
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new AppError({
      statusCode: 401,
      code: "TOKEN_INVALID",
      message: "Malformed access token."
    });
  }
  const [encodedHeader, encodedPayload, providedSig] = parts;
  let header;
  let payload;
  try {
    header = JSON.parse(base64UrlDecode(encodedHeader));
    payload = JSON.parse(base64UrlDecode(encodedPayload));
  } catch {
    throw new AppError({
      statusCode: 401,
      code: "TOKEN_INVALID",
      message: "Invalid access token encoding."
    });
  }
  if (header.alg !== "HS256" || header.typ !== "JWT") {
    throw new AppError({
      statusCode: 401,
      code: "TOKEN_INVALID",
      message: "Unsupported token signing algorithm."
    });
  }
  const expectedSig = signHmacSha256(`${encodedHeader}.${encodedPayload}`, envConfig.jwtAccessSecret);
  if (!timingSafeEqualsString(providedSig, expectedSig)) {
    throw new AppError({
      statusCode: 401,
      code: "TOKEN_INVALID",
      message: "Access token signature verification failed."
    });
  }
  const nowSec = Math.floor(Date.now() / 1e3);
  if (typeof payload.exp !== "number" || payload.exp <= nowSec) {
    throw new AppError({
      statusCode: 401,
      code: "TOKEN_EXPIRED",
      message: "Access token has expired. Please refresh your session."
    });
  }
  if (payload.iss !== envConfig.jwtIssuer || payload.aud !== envConfig.jwtAudience) {
    throw new AppError({
      statusCode: 401,
      code: "TOKEN_INVALID",
      message: "Access token issuer or audience mismatch."
    });
  }
  if (!payload.sub || !payload.sid || !payload.typ) {
    throw new AppError({
      statusCode: 401,
      code: "TOKEN_INVALID",
      message: "Access token is missing required claims."
    });
  }
  return payload;
}
var REFRESH_COOKIE_PATH = "/api/v1/auth";
function setRefreshCookie(res, rawRefreshToken, expiresAtIso) {
  const expiresDate = new Date(expiresAtIso);
  const parts = [
    `${envConfig.refreshCookieName}=${encodeURIComponent(rawRefreshToken)}`,
    `Path=${REFRESH_COOKIE_PATH}`,
    `Expires=${expiresDate.toUTCString()}`,
    `Max-Age=${Math.max(0, Math.floor((expiresDate.getTime() - Date.now()) / 1e3))}`,
    "HttpOnly",
    `SameSite=${envConfig.cookieSameSite === "none" ? "None" : envConfig.cookieSameSite === "strict" ? "Strict" : "Lax"}`
  ];
  if (envConfig.cookieSecure) {
    parts.push("Secure");
    parts.push("Partitioned");
  }
  res.append("Set-Cookie", parts.join("; "));
}
function clearRefreshCookie(res) {
  const parts = [
    `${envConfig.refreshCookieName}=`,
    `Path=${REFRESH_COOKIE_PATH}`,
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
    "Max-Age=0",
    "HttpOnly",
    `SameSite=${envConfig.cookieSameSite === "none" ? "None" : envConfig.cookieSameSite === "strict" ? "Strict" : "Lax"}`
  ];
  if (envConfig.cookieSecure) {
    parts.push("Secure");
    parts.push("Partitioned");
  }
  res.append("Set-Cookie", parts.join("; "));
}
function extractRefreshCookie(req) {
  const header = req.headers.cookie;
  if (!header) return null;
  const pairs = header.split(";");
  for (const pair of pairs) {
    const eqIdx = pair.indexOf("=");
    if (eqIdx === -1) continue;
    const key = pair.slice(0, eqIdx).trim();
    if (key === envConfig.refreshCookieName) {
      const value = pair.slice(eqIdx + 1).trim();
      return value ? decodeURIComponent(value) : null;
    }
  }
  return null;
}

// server/middleware/authenticate.ts
async function authenticate(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new AppError({
        statusCode: 401,
        code: "UNAUTHORIZED",
        message: "Authentication required. Provide a valid Bearer access token."
      });
    }
    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) {
      throw new AppError({
        statusCode: 401,
        code: "UNAUTHORIZED",
        message: "Access token is missing."
      });
    }
    const claims = verifyAccessToken(token);
    const repos = getRepositories();
    const session = await repos.sessions.findById(claims.sid);
    if (!session || session.userId !== claims.sub) {
      throw new AppError({
        statusCode: 401,
        code: "SESSION_REVOKED",
        message: "Session is no longer active. Please sign in again."
      });
    }
    if (session.revokedAt) {
      throw new AppError({
        statusCode: 401,
        code: "SESSION_REVOKED",
        message: "This session has been revoked. Please sign in again."
      });
    }
    if (new Date(session.expiresAt).getTime() <= Date.now()) {
      throw new AppError({
        statusCode: 401,
        code: "TOKEN_EXPIRED",
        message: "Session has expired. Please sign in again."
      });
    }
    const storedUser = await repos.users.findById(claims.sub);
    if (!storedUser || storedUser.status === "suspended") {
      throw new AppError({
        statusCode: 401,
        code: "UNAUTHORIZED",
        message: "Account is inactive or suspended."
      });
    }
    const resolvedRoles = await repos.roles.findByIds(storedUser.companyId ?? null, storedUser.roleIds);
    const access = resolveAccessFromRoles(resolvedRoles);
    req.auth = {
      userId: storedUser.id,
      sessionId: session.id,
      companyId: storedUser.companyId ?? null,
      accountType: storedUser.accountType,
      user: sanitizeUserAccount(storedUser),
      roles: access.roles,
      permissions: access.permissions,
      modules: access.modules,
      projectScope: access.projectScope,
      assignedProjectIds: [...storedUser.assignedProjectIds]
    };
    next();
  } catch (err) {
    next(err);
  }
}

// server/middleware/authorize.ts
function requireAccountTypes(...allowed) {
  return (req, _res, next) => {
    if (!req.auth) {
      return next(new AppError({ statusCode: 401, code: "UNAUTHORIZED", message: "Authentication required." }));
    }
    if (!allowed.includes(req.auth.accountType)) {
      return next(
        new AppError({
          statusCode: 403,
          code: "FORBIDDEN",
          message: "Your account type is not authorized to access this resource."
        })
      );
    }
    next();
  };
}
function requireAnyPermission(...required) {
  return (req, _res, next) => {
    if (!req.auth) {
      return next(new AppError({ statusCode: 401, code: "UNAUTHORIZED", message: "Authentication required." }));
    }
    if (required.length === 0) return next();
    const granted = required.some((perm) => req.auth.permissions.has(perm));
    if (!granted) {
      return next(
        new AppError({
          statusCode: 403,
          code: "FORBIDDEN",
          message: "You do not have permission to perform this operation."
        })
      );
    }
    next();
  };
}

// server/middleware/validate.ts
import { ZodError } from "zod";
function formatZodIssues(err) {
  const fieldErrors = {};
  for (const issue of err.issues) {
    const path2 = issue.path.join(".") || "_root";
    if (!fieldErrors[path2]) {
      fieldErrors[path2] = issue.message;
    }
  }
  return fieldErrors;
}
function validateRequest(schemas) {
  return (req, _res, next) => {
    try {
      if (schemas.body) {
        req.body = schemas.body.parse(req.body);
      }
      if (schemas.query) {
        req.query = schemas.query.parse(req.query);
      }
      if (schemas.params) {
        req.params = schemas.params.parse(req.params);
      }
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        return next(
          new AppError({
            statusCode: 422,
            code: "VALIDATION_ERROR",
            message: "Request validation failed. Please review the highlighted fields.",
            fieldErrors: formatZodIssues(err)
          })
        );
      }
      next(err);
    }
  };
}

// server/modules/audit/audit.service.ts
async function recordAuditEvent(entry) {
  if (!isDatabaseConnected()) return;
  try {
    await getRepositories().audit.record(entry);
  } catch (err) {
    logger.error("Failed to persist audit event", {
      module: entry.module,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId,
      errorMessage: err instanceof Error ? err.message : String(err)
    });
  }
}

// server/modules/ai/ai.routes.ts
var aiRouter = Router();
aiRouter.use(authenticate);
var querySchema = z.object({
  prompt: z.string().trim().min(2).max(2e3),
  projectId: z.string().trim().max(120).nullable().optional()
});
var approveActionSchema = z.object({
  status: z.enum(["approved_queued", "dismissed"])
});
var proposeRoleSchema = z.object({
  description: z.string().trim().min(5).max(1e3)
});
async function buildAuthorizedContext(req, requestedProjectId) {
  const auth = req.auth;
  const repos = getRepositories();
  const context = {
    accountType: auth.accountType,
    department: auth.user.department
  };
  let contextLabel = auth.accountType === "company" ? "Company Workspace" : `${auth.accountType} Portal`;
  if (auth.accountType === "company" && auth.companyId) {
    const scope = {
      mode: auth.projectScope,
      allowedProjectIds: auth.assignedProjectIds
    };
    const perms = auth.permissions;
    if (perms.has("projects.view")) {
      const projects = await repos.projects.list(auth.companyId, scope, { page: 1, pageSize: 50, sortBy: "name", sortOrder: "asc" });
      const filtered = requestedProjectId ? projects.items.filter((p) => p.id === requestedProjectId) : projects.items;
      context.projects = filtered.map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        status: p.status,
        progress: p.progress,
        plannedProgress: p.plannedProgress,
        riskLevel: p.riskLevel,
        ...perms.has("finance.view") ? { budget: p.budget, spent: p.spent, committed: p.committed } : {}
      }));
      if (requestedProjectId && filtered[0]) {
        contextLabel = `Project: ${filtered[0].name}`;
      }
    }
    if (perms.has("tasks.view") || perms.has("tasks.manage")) {
      const tasks = await repos.tasks.list(auth.companyId, scope, { page: 1, pageSize: 50, sortBy: "dueDate", sortOrder: "asc" });
      context.tasks = tasks.items.slice(0, 30).map((t) => ({
        code: t.code,
        title: t.title,
        projectName: t.projectName,
        status: t.status,
        priority: t.priority,
        dueDate: t.dueDate
      }));
    }
    if (perms.has("finance.view")) {
      const expenses = await repos.finance.listExpenses(auth.companyId, scope);
      context.expensesSummary = {
        totalCount: expenses.total,
        pendingApprovalCount: expenses.items.filter((e) => e.status === "submitted").length,
        totalPendingAmount: expenses.items.filter((e) => e.status === "submitted").reduce((s, e) => s + e.amount, 0)
      };
    }
    if (perms.has("approvals.view") || perms.has("approvals.decide")) {
      const approvals = await repos.approvals.list(auth.companyId, scope);
      context.pendingApprovals = approvals.filter((a) => a.status === "pending").slice(0, 20).map((a) => ({ reference: a.reference, type: a.type, title: a.title, amount: a.amount }));
    }
    if (perms.has("materials.manage_stock") || perms.has("warehouse.manage")) {
      const materials = await repos.inventory.listMaterials(auth.companyId);
      context.lowStockMaterials = materials.filter((m) => m.availableQty <= m.reorderLevel).map((m) => ({ name: m.name, sku: m.sku, availableQty: m.availableQty, reorderLevel: m.reorderLevel, unit: m.unit }));
    }
  } else if (auth.accountType === "professional") {
    const estimates = await repos.professional.listEstimates(auth.userId);
    context.estimates = estimates.slice(0, 20);
  } else if (auth.accountType === "supplier") {
    const supplier = await repos.procurement.findSupplierByUserId(auth.userId);
    if (supplier) {
      context.supplierProfile = {
        businessName: supplier.businessName,
        categories: supplier.categories,
        productCount: supplier.products.length
      };
    }
  }
  return { contextLabel, authorizedContextJson: JSON.stringify(context) };
}
aiRouter.get("/messages", requireAnyPermission("ai.use"), async (req, res, next) => {
  try {
    const messages = await getRepositories().ai.listMessages(req.auth.companyId, req.auth.userId);
    sendSuccess(res, messages, "AI conversation history retrieved.");
  } catch (err) {
    next(err);
  }
});
aiRouter.post("/query", requireAnyPermission("ai.use"), validateRequest({ body: querySchema }), async (req, res, next) => {
  try {
    const body = req.body;
    const provider = getAiProvider();
    if (!provider.isConfigured) {
      throw new AppError({
        statusCode: 503,
        code: "SERVICE_UNAVAILABLE",
        message: "AI assistant is not configured on this server (missing GEMINI_API_KEY)."
      });
    }
    const auth = req.auth;
    if (body.projectId && auth.accountType === "company" && auth.companyId) {
      const scope = getProjectScope(req);
      if (scope.mode !== "all" && !scope.allowedProjectIds.includes(body.projectId)) {
        throw new AppError({
          statusCode: 403,
          code: "FORBIDDEN",
          message: "You cannot query AI context for a project you are not assigned to."
        });
      }
    }
    const { contextLabel, authorizedContextJson } = await buildAuthorizedContext(req, body.projectId);
    const repos = getRepositories();
    await repos.ai.createMessage(auth.companyId, auth.userId, {
      role: "user",
      content: body.prompt,
      contextLabel
    });
    const answer = await provider.answerQuery({
      prompt: body.prompt,
      contextLabel,
      authorizedContextJson,
      userRoleSummary: auth.roles.map((r) => r.name).join(", ") || auth.accountType
    });
    const assistantMessage = await repos.ai.createMessage(auth.companyId, auth.userId, {
      role: "assistant",
      content: answer.content,
      contextLabel,
      findings: answer.findings,
      claims: answer.claims,
      ...answer.proposedAction ? {
        proposedAction: {
          ...answer.proposedAction,
          id: shortCode("AIA"),
          status: "pending_review"
        }
      } : {}
    });
    await recordAuditEvent({
      ...clientAuditContext(req),
      module: "ai",
      action: "AI_QUERY_EXECUTED",
      targetType: "ai_message",
      targetId: assistantMessage.id,
      severity: "info",
      metadata: { contextLabel, hasProposedAction: Boolean(assistantMessage.proposedAction) }
    });
    sendSuccess(res, assistantMessage, "AI response generated.");
  } catch (err) {
    next(err);
  }
});
aiRouter.post(
  "/actions/:id/approve",
  requireAnyPermission("ai.use"),
  validateRequest({ body: approveActionSchema }),
  async (req, res, next) => {
    try {
      const { status } = req.body;
      const updated = await getRepositories().ai.updateProposedActionStatus(
        req.auth.companyId,
        req.auth.userId,
        req.params.id,
        status
      );
      if (!updated) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "AI proposed action message not found."
        });
      }
      await recordAuditEvent({
        ...clientAuditContext(req),
        module: "ai",
        action: status === "approved_queued" ? "AI_ACTION_APPROVED" : "AI_ACTION_DISMISSED",
        targetType: "ai_message",
        targetId: updated.id,
        severity: "info"
      });
      sendSuccess(res, updated, `AI proposed action ${status === "approved_queued" ? "approved and queued" : "dismissed"}.`);
    } catch (err) {
      next(err);
    }
  }
);
aiRouter.post(
  "/propose-role",
  requireAnyPermission("settings.roles"),
  requireAnyPermission("ai.use"),
  validateRequest({ body: proposeRoleSchema }),
  async (req, res, next) => {
    try {
      const { description } = req.body;
      const provider = getAiProvider();
      if (!provider.isConfigured) {
        throw new AppError({
          statusCode: 503,
          code: "SERVICE_UNAVAILABLE",
          message: "AI assistant is not configured on this server (missing GEMINI_API_KEY)."
        });
      }
      const proposal = await provider.proposeRole(
        description,
        Array.from(req.auth.permissions),
        Array.from(req.auth.modules)
      );
      sendSuccess(res, proposal, "AI role proposal generated. Review before creating the custom role.");
    } catch (err) {
      next(err);
    }
  }
);

// server/modules/approvals/approvals.routes.ts
import { Router as Router2 } from "express";
import { z as z2 } from "zod";

// server/middleware/tenantScope.ts
function requireCompanyTenant(req, _res, next) {
  if (!req.auth) {
    return next(new AppError({ statusCode: 401, code: "UNAUTHORIZED", message: "Authentication required." }));
  }
  if (!req.auth.companyId) {
    return next(
      new AppError({
        statusCode: 403,
        code: "FORBIDDEN",
        message: "An active company membership is required for this resource."
      })
    );
  }
  const candidateIds = [
    typeof req.params?.companyId === "string" ? req.params.companyId : void 0,
    typeof req.query?.companyId === "string" ? req.query.companyId : void 0,
    req.body && typeof req.body === "object" && typeof req.body.companyId === "string" ? req.body.companyId : void 0
  ].filter(Boolean);
  for (const cid of candidateIds) {
    if (cid !== req.auth.companyId) {
      return next(
        new AppError({
          statusCode: 403,
          code: "FORBIDDEN",
          message: "Cross-company resource access is strictly forbidden."
        })
      );
    }
  }
  next();
}

// server/modules/approvals/approvals.routes.ts
var approvalsRouter = Router2();
approvalsRouter.use(authenticate, requireAccountTypes("company"), requireCompanyTenant);
var decisionSchema = z2.object({
  decision: z2.enum(["approved", "rejected", "changes_requested"]),
  comment: z2.string().trim().max(1500).optional().default("")
});
approvalsRouter.get("/", requireAnyPermission("approvals.view", "approvals.decide"), async (req, res, next) => {
  try {
    const items = await getRepositories().approvals.list(req.auth.companyId, getProjectScope(req));
    sendSuccess(res, items, "Approvals retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
approvalsRouter.post(
  "/:id/decision",
  requireAnyPermission("approvals.decide"),
  validateRequest({ body: decisionSchema }),
  async (req, res, next) => {
    try {
      const body = req.body;
      if ((body.decision === "rejected" || body.decision === "changes_requested") && body.comment.trim().length < 3) {
        throw new AppError({
          statusCode: 422,
          code: "VALIDATION_ERROR",
          message: "A clear reason/comment is required when rejecting or requesting changes.",
          fieldErrors: { comment: "Please provide at least 3 characters explaining this decision." }
        });
      }
      const companyId = req.auth.companyId;
      const outcome = await getUnitOfWork().withTransaction(async (tx) => {
        const approval = await tx.approvals.findById(companyId, req.params.id);
        if (!approval) {
          return {
            ok: false,
            error: new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Approval item not found." })
          };
        }
        if (approval.status !== "pending") {
          return {
            ok: false,
            error: new AppError({
              statusCode: 409,
              code: "CONFLICT",
              message: `This approval has already been decided (${approval.status}).`
            })
          };
        }
        if (approval.type === "expense" && !req.auth.permissions.has("finance.approve") && !req.auth.permissions.has("approvals.decide")) {
          return {
            ok: false,
            error: new AppError({ statusCode: 403, code: "FORBIDDEN", message: "Finance approval permission is required." })
          };
        }
        const updated = await tx.approvals.decide(companyId, approval.id, body.decision, {
          actor: req.auth.user.name,
          action: body.decision,
          comment: body.comment || "Approved.",
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
        if (approval.linkedEntityId) {
          if (approval.type === "expense") {
            await tx.finance.updateExpenseStatus(companyId, approval.linkedEntityId, body.decision);
          } else if (approval.type === "purchase_order") {
            const poStatus = body.decision === "approved" ? "approved" : body.decision === "changes_requested" ? "changes_requested" : "draft";
            await tx.procurement.updatePurchaseOrderStatus(companyId, approval.linkedEntityId, poStatus);
          } else if (approval.type === "variation_order") {
            const voStatus = body.decision === "approved" ? "approved" : "rejected";
            await tx.qs.updateVariationStatus(companyId, approval.linkedEntityId, voStatus);
          } else if (approval.type === "document") {
            const docStatus = body.decision === "approved" ? "approved" : "draft";
            await tx.documents.updateApprovalStatus(companyId, approval.linkedEntityId, docStatus);
          } else if (approval.type === "leave_request") {
            const leaveStatus = body.decision === "approved" ? "approved" : "rejected";
            await tx.workforce.updateLeaveStatus(companyId, approval.linkedEntityId, leaveStatus);
          }
        }
        await tx.notifications.create(companyId, null, {
          title: `Approval ${body.decision.replace("_", " ")}: ${approval.reference}`,
          message: `${req.auth.user.name} marked "${approval.title}" as ${body.decision.replace("_", " ")}.`,
          category: "approval",
          targetRoute: "/app/approvals"
        });
        await tx.audit.record({
          ...clientAuditContext(req),
          module: "approvals",
          action: `APPROVAL_${body.decision.toUpperCase()}`,
          targetType: approval.type,
          targetId: approval.id,
          severity: body.decision === "rejected" ? "warning" : "info",
          metadata: { reference: approval.reference, linkedEntityId: approval.linkedEntityId }
        });
        return { ok: true, data: updated };
      });
      if (!outcome.ok) throw outcome.error;
      sendSuccess(res, outcome.data, `Approval marked as ${body.decision.replace("_", " ")}.`);
    } catch (err) {
      next(err);
    }
  }
);

// server/modules/auth/auth.routes.ts
import { Router as Router3 } from "express";

// server/middleware/csrf.ts
function csrfProtectCookieAction(req, _res, next) {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return next();
  }
  const origin = req.headers.origin;
  const requestedWith = req.headers["x-requested-with"];
  if (typeof requestedWith === "string" && requestedWith.trim().length > 0) {
    if (!origin) return next();
  }
  if (origin) {
    const normalizedOrigin = origin.replace(/\/+$/, "");
    const allowedOrigins = new Set(envConfig.corsOrigins);
    if (allowedOrigins.has(normalizedOrigin)) {
      return next();
    }
    const forwardedHost = req.headers["x-forwarded-host"];
    const hostHeader = (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) || req.headers.host;
    try {
      const originHost = new URL(normalizedOrigin).host;
      if (hostHeader && originHost === hostHeader) {
        return next();
      }
    } catch {
    }
    return next(
      new AppError({
        statusCode: 403,
        code: "CSRF_VALIDATION_FAILED",
        message: "Cross-site request verification failed for cookie-authenticated action."
      })
    );
  }
  if (typeof requestedWith === "string" && requestedWith.trim().length > 0) {
    return next();
  }
  return next(
    new AppError({
      statusCode: 403,
      code: "CSRF_VALIDATION_FAILED",
      message: "Missing required CSRF verification header (Origin or X-Requested-With)."
    })
  );
}

// server/modules/auth/auth.schemas.ts
import { z as z3 } from "zod";
var passwordSchema = z3.string().min(8, "Password must be at least 8 characters long.").max(128, "Password must not exceed 128 characters.").regex(/[A-Za-z]/, "Password must contain at least one letter.").regex(/[0-9]/, "Password must contain at least one number.");
var registerSchema = z3.object({
  name: z3.string().trim().min(2, "Full name is required.").max(160),
  email: z3.string().trim().email("Enter a valid email address.").max(255).transform((v) => v.toLowerCase()),
  phone: z3.string().trim().max(40).optional().default(""),
  password: passwordSchema,
  accountType: z3.enum(["professional", "supplier"]),
  title: z3.string().trim().max(120).optional()
});
var loginSchema = z3.object({
  email: z3.string().trim().email("Enter a valid email address.").max(255).transform((v) => v.toLowerCase()),
  password: z3.string().min(1, "Password is required.").max(128),
  device: z3.string().trim().max(160).optional()
});
var forgotPasswordSchema = z3.object({
  email: z3.string().trim().email("Enter a valid email address.").max(255).transform((v) => v.toLowerCase())
});
var resetPasswordSchema = z3.object({
  token: z3.string().trim().min(16, "Reset token is invalid."),
  password: passwordSchema
});
var activateAccountSchema = z3.object({
  token: z3.string().trim().min(16, "Activation token is invalid."),
  password: passwordSchema,
  name: z3.string().trim().min(2).max(160).optional()
});
var sessionIdParamsSchema = z3.object({
  id: z3.string().trim().min(1, "Session ID is required.").max(120)
});

// server/modules/auth/auth.service.ts
var DUMMY_SCRYPT_HASH = "scrypt$16384$8$1$00112233445566778899aabbccddeeff$0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
function computeRefreshExpiryIso() {
  const ms = envConfig.refreshTokenTtlDays * 24 * 60 * 60 * 1e3;
  return new Date(Date.now() + ms).toISOString();
}
async function buildSessionBundle(user, session, rawRefreshToken) {
  const repos = getRepositories();
  const company = user.companyId ? await repos.companies.findById(user.companyId) : null;
  const roles = await repos.roles.findByIds(user.companyId ?? null, user.roleIds);
  const signed = signAccessToken({
    userId: user.id,
    sessionId: session.id,
    companyId: user.companyId ?? null,
    accountType: user.accountType,
    roleIds: user.roleIds
  });
  return {
    accessToken: signed.token,
    expiresIn: signed.expiresIn,
    refreshToken: rawRefreshToken,
    refreshExpiresAt: session.expiresAt,
    sessionId: session.id,
    user: sanitizeUserAccount(user),
    company,
    roles
  };
}
async function registerStandaloneUser(input, meta) {
  const repos = getRepositories();
  const uow = getUnitOfWork();
  const existing = await repos.users.findByEmail(input.email);
  if (existing) {
    throw new AppError({
      statusCode: 409,
      code: "CONFLICT",
      message: "An account with this email address already exists.",
      fieldErrors: { email: "Email is already registered." }
    });
  }
  const passwordHash = await hashPassword(input.password);
  const roleId = input.accountType === "professional" ? "private_engineer" : "supplier";
  const defaultTitle = input.accountType === "professional" ? "Independent Engineer" : "Supplier Representative";
  const department = input.accountType === "professional" ? "Independent Practice" : "External Supplier";
  const rawRefresh = generateOpaqueToken(48);
  const refreshHash = hashToken(rawRefresh);
  const refreshExpiresAt = computeRefreshExpiryIso();
  const { user, session } = await uow.withTransaction(async (tx) => {
    const createdUser = await tx.users.create({
      name: input.name,
      email: input.email,
      phone: input.phone,
      passwordHash,
      title: input.title || defaultTitle,
      accountType: input.accountType,
      department,
      companyId: null,
      roleIds: [roleId],
      assignedProjectIds: [],
      avatarInitials: computeInitials(input.name),
      status: "active",
      emailVerified: false
    });
    const createdSession = await tx.sessions.create({
      id: newUuid(),
      userId: createdUser.id,
      companyId: null,
      refreshTokenHash: refreshHash,
      tokenFamilyId: newUuid(),
      previousTokenHash: null,
      device: meta.device,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      expiresAt: refreshExpiresAt
    });
    await tx.audit.record({
      companyId: null,
      actorUserId: createdUser.id,
      actorEmail: createdUser.email,
      actorRoleSnapshot: roleId,
      module: "auth",
      action: "USER_REGISTERED",
      targetType: "user",
      targetId: createdUser.id,
      severity: "info",
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
      metadata: { accountType: input.accountType }
    });
    return { user: createdUser, session: createdSession };
  });
  return buildSessionBundle(user, session, rawRefresh);
}
async function loginWithPassword(email, password, meta) {
  const repos = getRepositories();
  const user = await repos.users.findByEmail(email);
  if (!user) {
    await verifyPassword(password, DUMMY_SCRYPT_HASH);
    throw new AppError({
      statusCode: 401,
      code: "INVALID_CREDENTIALS",
      message: "Invalid email or password."
    });
  }
  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    await recordAuditEvent({
      companyId: user.companyId ?? null,
      actorUserId: user.id,
      actorEmail: user.email,
      actorRoleSnapshot: user.roleIds.join(","),
      module: "auth",
      action: "LOGIN_FAILED",
      targetType: "user",
      targetId: user.id,
      severity: "warning",
      ipAddress: meta.ipAddress,
      requestId: meta.requestId
    });
    throw new AppError({
      statusCode: 401,
      code: "INVALID_CREDENTIALS",
      message: "Invalid email or password."
    });
  }
  if (user.status === "suspended") {
    throw new AppError({
      statusCode: 403,
      code: "FORBIDDEN",
      message: "Your account has been suspended. Contact your administrator."
    });
  }
  if (user.status === "invited") {
    throw new AppError({
      statusCode: 403,
      code: "FORBIDDEN",
      message: "Please activate your account using your invitation link before signing in."
    });
  }
  const rawRefresh = generateOpaqueToken(48);
  const refreshHash = hashToken(rawRefresh);
  const refreshExpiresAt = computeRefreshExpiryIso();
  const session = await repos.sessions.create({
    id: newUuid(),
    userId: user.id,
    companyId: user.companyId ?? null,
    refreshTokenHash: refreshHash,
    tokenFamilyId: newUuid(),
    previousTokenHash: null,
    device: meta.device,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
    expiresAt: refreshExpiresAt
  });
  await recordAuditEvent({
    companyId: user.companyId ?? null,
    actorUserId: user.id,
    actorEmail: user.email,
    actorRoleSnapshot: user.roleIds.join(","),
    module: "auth",
    action: "LOGIN_SUCCEEDED",
    targetType: "session",
    targetId: session.id,
    severity: "info",
    ipAddress: meta.ipAddress,
    requestId: meta.requestId
  });
  return buildSessionBundle(user, session, rawRefresh);
}
async function rotateRefreshSession(rawRefreshToken, meta) {
  const presentedHash = hashToken(rawRefreshToken);
  const uow = getUnitOfWork();
  const txOutcome = await uow.withTransaction(async (tx) => {
    const session = await tx.sessions.findByRefreshTokenHash(presentedHash);
    if (!session) {
      const reusedSession = await tx.sessions.findByPreviousTokenHash(presentedHash);
      if (reusedSession) {
        await tx.sessions.revokeFamily(reusedSession.tokenFamilyId, "refresh_token_reuse_detected");
        await tx.audit.record({
          companyId: reusedSession.companyId,
          actorUserId: reusedSession.userId,
          actorEmail: "unknown",
          actorRoleSnapshot: "unknown",
          module: "auth",
          action: "TOKEN_REUSE_DETECTED",
          targetType: "session_family",
          targetId: reusedSession.tokenFamilyId,
          severity: "critical",
          ipAddress: meta.ipAddress,
          requestId: meta.requestId
        });
        return {
          ok: false,
          error: new AppError({
            statusCode: 401,
            code: "TOKEN_REUSE_DETECTED",
            message: "Refresh token reuse detected. Your session family has been revoked for security."
          })
        };
      }
      return {
        ok: false,
        error: new AppError({
          statusCode: 401,
          code: "TOKEN_INVALID",
          message: "Refresh token is invalid or unrecognized."
        })
      };
    }
    if (session.revokedAt) {
      return {
        ok: false,
        error: new AppError({
          statusCode: 401,
          code: "SESSION_REVOKED",
          message: "Session has been revoked. Please sign in again."
        })
      };
    }
    if (new Date(session.expiresAt).getTime() <= Date.now()) {
      await tx.sessions.revokeSession(session.id, "session_expired");
      return {
        ok: false,
        error: new AppError({
          statusCode: 401,
          code: "TOKEN_EXPIRED",
          message: "Session has expired. Please sign in again."
        })
      };
    }
    const user = await tx.users.findById(session.userId);
    if (!user || user.status !== "active") {
      await tx.sessions.revokeSession(session.id, "account_inactive");
      return {
        ok: false,
        error: new AppError({
          statusCode: 401,
          code: "UNAUTHORIZED",
          message: "Account is no longer active."
        })
      };
    }
    const newRawRefresh = generateOpaqueToken(48);
    const newHash = hashToken(newRawRefresh);
    const newExpiresAt = computeRefreshExpiryIso();
    const rotated = await tx.sessions.rotateToken(session.id, presentedHash, newHash, newExpiresAt);
    return { ok: true, user, session: rotated, rawRefresh: newRawRefresh };
  });
  if (!txOutcome.ok) {
    throw txOutcome.error;
  }
  return buildSessionBundle(txOutcome.user, txOutcome.session, txOutcome.rawRefresh);
}
async function logoutSession(params) {
  const repos = getRepositories();
  let targetSessionId = params.sessionId || null;
  if (!targetSessionId && params.rawRefreshToken) {
    const found = await repos.sessions.findByRefreshTokenHash(hashToken(params.rawRefreshToken));
    targetSessionId = found?.id || null;
  }
  if (targetSessionId) {
    await repos.sessions.revokeSession(targetSessionId, "user_logout");
    await recordAuditEvent({
      companyId: params.companyId ?? null,
      actorUserId: params.actorUserId ?? null,
      actorEmail: params.actorEmail || "unknown",
      actorRoleSnapshot: "authenticated",
      module: "auth",
      action: "LOGOUT",
      targetType: "session",
      targetId: targetSessionId,
      severity: "info",
      ipAddress: params.meta.ipAddress,
      requestId: params.meta.requestId
    });
  }
}
async function requestPasswordReset(email, meta) {
  const repos = getRepositories();
  const user = await repos.users.findByEmail(email);
  if (!user) return;
  const rawToken = generateOpaqueToken(32);
  await repos.actionTokens.create({
    userId: user.id,
    purpose: "password_reset",
    tokenHash: hashToken(rawToken),
    expiresAt: new Date(Date.now() + 60 * 60 * 1e3).toISOString()
  });
  await recordAuditEvent({
    companyId: user.companyId ?? null,
    actorUserId: user.id,
    actorEmail: user.email,
    actorRoleSnapshot: user.roleIds.join(","),
    module: "auth",
    action: "PASSWORD_RESET_REQUESTED",
    targetType: "user",
    targetId: user.id,
    severity: "info",
    ipAddress: meta.ipAddress,
    requestId: meta.requestId
  });
}
async function completePasswordReset(rawToken, newPassword, meta) {
  const tokenHash = hashToken(rawToken);
  const newHash = await hashPassword(newPassword);
  const uow = getUnitOfWork();
  await uow.withTransaction(async (tx) => {
    const tokenRecord = await tx.actionTokens.findValidByHash(tokenHash, "password_reset");
    if (!tokenRecord) {
      throw new AppError({
        statusCode: 400,
        code: "TOKEN_INVALID",
        message: "Password reset link is invalid or expired."
      });
    }
    await tx.users.updatePassword(tokenRecord.userId, newHash);
    await tx.actionTokens.markConsumed(tokenRecord.id);
    await tx.sessions.revokeAllForUser(tokenRecord.userId, "password_reset");
    await tx.audit.record({
      companyId: null,
      actorUserId: tokenRecord.userId,
      actorEmail: "password-reset",
      actorRoleSnapshot: "user",
      module: "auth",
      action: "PASSWORD_RESET_COMPLETED",
      targetType: "user",
      targetId: tokenRecord.userId,
      severity: "warning",
      ipAddress: meta.ipAddress,
      requestId: meta.requestId
    });
  });
}
async function activateInvitedAccount(rawToken, newPassword, meta) {
  const tokenHash = hashToken(rawToken);
  const passwordHash = await hashPassword(newPassword);
  const rawRefresh = generateOpaqueToken(48);
  const refreshHash = hashToken(rawRefresh);
  const refreshExpiresAt = computeRefreshExpiryIso();
  const uow = getUnitOfWork();
  const { user, session } = await uow.withTransaction(async (tx) => {
    const tokenRecord = await tx.actionTokens.findValidByHash(tokenHash, "account_activate");
    if (!tokenRecord) {
      throw new AppError({
        statusCode: 400,
        code: "TOKEN_INVALID",
        message: "Account activation link is invalid or expired."
      });
    }
    await tx.users.updatePassword(tokenRecord.userId, passwordHash);
    await tx.users.markEmailVerified(tokenRecord.userId);
    const updatedUser = await tx.users.updateStatus(tokenRecord.userId, "active");
    await tx.actionTokens.markConsumed(tokenRecord.id);
    if (!updatedUser) {
      throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Invited user not found." });
    }
    const createdSession = await tx.sessions.create({
      id: newUuid(),
      userId: updatedUser.id,
      companyId: updatedUser.companyId ?? null,
      refreshTokenHash: refreshHash,
      tokenFamilyId: newUuid(),
      previousTokenHash: null,
      device: meta.device,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      expiresAt: refreshExpiresAt
    });
    await tx.audit.record({
      companyId: updatedUser.companyId ?? null,
      actorUserId: updatedUser.id,
      actorEmail: updatedUser.email,
      actorRoleSnapshot: updatedUser.roleIds.join(","),
      module: "auth",
      action: "ACCOUNT_ACTIVATED",
      targetType: "user",
      targetId: updatedUser.id,
      severity: "info",
      ipAddress: meta.ipAddress,
      requestId: meta.requestId
    });
    return { user: updatedUser, session: createdSession };
  });
  return buildSessionBundle(user, session, rawRefresh);
}
async function getPermissionsSnapshot(companyId, roleIds) {
  const repos = getRepositories();
  const roles = await repos.roles.findByIds(companyId, roleIds);
  const access = resolveAccessFromRoles(roles);
  return {
    roles: access.roles,
    permissions: Array.from(access.permissions).sort(),
    modules: Array.from(access.modules).sort(),
    projectScope: access.projectScope
  };
}
async function listUserSessions(userId, currentSessionId) {
  const repos = getRepositories();
  const sessions = await repos.sessions.listActiveForUser(userId);
  return sessions.map((s) => ({
    id: s.id,
    device: s.device,
    lastActive: s.lastActiveAt,
    expiresAt: s.expiresAt,
    current: s.id === currentSessionId
  }));
}
async function revokeUserSession(userId, targetSessionId, meta) {
  const repos = getRepositories();
  const session = await repos.sessions.findById(targetSessionId);
  if (!session || session.userId !== userId) {
    throw new AppError({
      statusCode: 404,
      code: "NOT_FOUND",
      message: "Session not found."
    });
  }
  await repos.sessions.revokeSession(targetSessionId, "user_revoked");
  await recordAuditEvent({
    companyId: session.companyId,
    actorUserId: userId,
    actorEmail: "authenticated-user",
    actorRoleSnapshot: "user",
    module: "auth",
    action: "SESSION_REVOKED",
    targetType: "session",
    targetId: targetSessionId,
    severity: "info",
    ipAddress: meta.ipAddress,
    requestId: meta.requestId
  });
}

// server/modules/auth/auth.routes.ts
var authRouter = Router3();
function clientMeta(req, customDevice) {
  const ua = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : null;
  const device = customDevice?.trim() || (ua ? ua.slice(0, 120) : "Web Browser");
  return {
    device,
    ipAddress: req.ip || null,
    userAgent: ua,
    requestId: req.requestId || null
  };
}
authRouter.post("/register", authRateLimiter, validateRequest({ body: registerSchema }), async (req, res, next) => {
  try {
    const bundle = await registerStandaloneUser(req.body, clientMeta(req));
    setRefreshCookie(res, bundle.refreshToken, bundle.refreshExpiresAt);
    sendSuccess(
      res,
      {
        accessToken: bundle.accessToken,
        expiresIn: bundle.expiresIn,
        user: bundle.user,
        company: bundle.company,
        roles: bundle.roles
      },
      "Account registered successfully",
      201
    );
  } catch (err) {
    next(err);
  }
});
authRouter.post("/login", authRateLimiter, validateRequest({ body: loginSchema }), async (req, res, next) => {
  try {
    const { email, password, device } = req.body;
    const bundle = await loginWithPassword(email, password, clientMeta(req, device));
    setRefreshCookie(res, bundle.refreshToken, bundle.refreshExpiresAt);
    sendSuccess(
      res,
      {
        accessToken: bundle.accessToken,
        expiresIn: bundle.expiresIn,
        user: bundle.user,
        company: bundle.company,
        roles: bundle.roles
      },
      "Signed in successfully"
    );
  } catch (err) {
    next(err);
  }
});
authRouter.post("/refresh", authRateLimiter, csrfProtectCookieAction, async (req, res, next) => {
  try {
    const rawRefresh = extractRefreshCookie(req);
    if (!rawRefresh) {
      throw new AppError({
        statusCode: 401,
        code: "UNAUTHORIZED",
        message: "Refresh session cookie is missing. Please sign in."
      });
    }
    const bundle = await rotateRefreshSession(rawRefresh, clientMeta(req));
    setRefreshCookie(res, bundle.refreshToken, bundle.refreshExpiresAt);
    sendSuccess(
      res,
      {
        accessToken: bundle.accessToken,
        expiresIn: bundle.expiresIn,
        user: bundle.user,
        company: bundle.company,
        roles: bundle.roles
      },
      "Session refreshed successfully"
    );
  } catch (err) {
    clearRefreshCookie(res);
    next(err);
  }
});
authRouter.post("/logout", csrfProtectCookieAction, async (req, res, next) => {
  try {
    const rawRefresh = extractRefreshCookie(req);
    let bearerSessionId = null;
    let bearerUserId = null;
    let bearerCompanyId = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      try {
        const claims = verifyAccessToken(authHeader.slice("Bearer ".length).trim());
        bearerSessionId = claims.sid;
        bearerUserId = claims.sub;
        bearerCompanyId = claims.cid;
      } catch {
      }
    }
    await logoutSession({
      sessionId: req.auth?.sessionId || bearerSessionId,
      rawRefreshToken: rawRefresh,
      actorEmail: req.auth?.user.email,
      companyId: req.auth?.companyId ?? bearerCompanyId,
      actorUserId: req.auth?.userId ?? bearerUserId,
      meta: clientMeta(req)
    });
    clearRefreshCookie(res);
    sendSuccess(res, { loggedOut: true }, "Signed out successfully");
  } catch (err) {
    clearRefreshCookie(res);
    next(err);
  }
});
authRouter.get("/me", authenticate, async (req, res, next) => {
  try {
    const repos = getRepositories();
    const company = req.auth.companyId ? await repos.companies.findById(req.auth.companyId) : null;
    sendSuccess(
      res,
      {
        user: req.auth.user,
        company,
        roles: req.auth.roles,
        permissions: Array.from(req.auth.permissions).sort(),
        modules: Array.from(req.auth.modules).sort(),
        projectScope: req.auth.projectScope,
        sessionId: req.auth.sessionId
      },
      "Authenticated session retrieved successfully"
    );
  } catch (err) {
    next(err);
  }
});
authRouter.get("/me/permissions", authenticate, async (req, res, next) => {
  try {
    const snapshot = await getPermissionsSnapshot(req.auth.companyId, req.auth.user.roleIds);
    sendSuccess(res, snapshot, "Effective permissions retrieved successfully");
  } catch (err) {
    next(err);
  }
});
authRouter.post("/forgot-password", authRateLimiter, validateRequest({ body: forgotPasswordSchema }), async (req, res, next) => {
  try {
    const { email } = req.body;
    await requestPasswordReset(email, clientMeta(req));
    sendSuccess(
      res,
      { requested: true },
      "If an account exists for that email address, a password reset instruction has been queued."
    );
  } catch (err) {
    next(err);
  }
});
authRouter.post("/reset-password", authRateLimiter, validateRequest({ body: resetPasswordSchema }), async (req, res, next) => {
  try {
    const { token, password } = req.body;
    await completePasswordReset(token, password, clientMeta(req));
    clearRefreshCookie(res);
    sendSuccess(res, { reset: true }, "Password has been reset. Please sign in with your new password.");
  } catch (err) {
    next(err);
  }
});
authRouter.post("/activate", authRateLimiter, validateRequest({ body: activateAccountSchema }), async (req, res, next) => {
  try {
    const { token, password } = req.body;
    const bundle = await activateInvitedAccount(token, password, clientMeta(req));
    setRefreshCookie(res, bundle.refreshToken, bundle.refreshExpiresAt);
    sendSuccess(
      res,
      {
        accessToken: bundle.accessToken,
        expiresIn: bundle.expiresIn,
        user: bundle.user,
        company: bundle.company,
        roles: bundle.roles
      },
      "Account activated successfully"
    );
  } catch (err) {
    next(err);
  }
});
authRouter.get("/sessions", authenticate, async (req, res, next) => {
  try {
    const sessions = await listUserSessions(req.auth.userId, req.auth.sessionId);
    sendSuccess(res, sessions, "Active sessions retrieved successfully");
  } catch (err) {
    next(err);
  }
});
authRouter.delete("/sessions/:id", authenticate, validateRequest({ params: sessionIdParamsSchema }), async (req, res, next) => {
  try {
    await revokeUserSession(req.auth.userId, req.params.id, clientMeta(req));
    sendSuccess(res, { revoked: true, sessionId: req.params.id }, "Session revoked successfully");
  } catch (err) {
    next(err);
  }
});
authRouter.post("/2fa/enable", authenticate, (_req, _res, next) => {
  next(
    new AppError({
      statusCode: 501,
      code: "NOT_IMPLEMENTED",
      message: "Two-factor authentication enrollment will be enabled in the next backend phase."
    })
  );
});

// server/modules/billing/billing.routes.ts
import { Router as Router4 } from "express";
import { z as z4 } from "zod";
var billingRouter = Router4();
billingRouter.use(authenticate, requireAccountTypes("company"), requireCompanyTenant, requireAnyPermission("subscription.manage"));
var changeRequestSchema = z4.object({
  planId: z4.enum(["starter", "growth", "enterprise"]),
  planName: z4.string().trim().min(2).max(60),
  billingCycle: z4.enum(["monthly", "annual"])
});
billingRouter.get("/subscription", async (req, res, next) => {
  try {
    const subscription = await getRepositories().companies.getSubscription(req.auth.companyId);
    sendSuccess(res, subscription, "Subscription details retrieved.");
  } catch (err) {
    next(err);
  }
});
billingRouter.post("/change-request", validateRequest({ body: changeRequestSchema }), async (req, res, next) => {
  try {
    const body = req.body;
    const companyId = req.auth.companyId;
    const repos = getRepositories();
    const current = await repos.companies.getSubscription(companyId);
    const limits = body.planId === "enterprise" ? { seatsLimit: 250, projectsLimit: 500, storageLimitGb: 1e3 } : body.planId === "growth" ? { seatsLimit: 50, projectsLimit: 50, storageLimitGb: 200 } : { seatsLimit: 10, projectsLimit: 5, storageLimitGb: 25 };
    const updated = await repos.companies.saveSubscription(companyId, {
      planId: body.planId,
      planName: body.planName,
      billingCycle: body.billingCycle,
      status: "pending_backend_billing",
      renewalDate: current?.renewalDate || new Date(Date.now() + 30 * 24 * 60 * 60 * 1e3).toISOString().slice(0, 10),
      seatsUsed: current?.seatsUsed ?? 1,
      seatsLimit: limits.seatsLimit,
      projectsUsed: current?.projectsUsed ?? 0,
      projectsLimit: limits.projectsLimit,
      storageUsedGb: current?.storageUsedGb ?? 0,
      storageLimitGb: limits.storageLimitGb
    });
    await recordAuditEvent({
      ...clientAuditContext(req),
      module: "billing",
      action: "PLAN_CHANGE_REQUESTED",
      targetType: "subscription",
      targetId: companyId,
      severity: "info",
      metadata: { planId: body.planId, billingCycle: body.billingCycle }
    });
    sendSuccess(
      res,
      updated,
      "Plan change request recorded as pending billing provider setup. No payment has been charged.",
      202
    );
  } catch (err) {
    next(err);
  }
});

// server/modules/communication/communication.routes.ts
import { Router as Router5 } from "express";
import { z as z5 } from "zod";
var communicationRouter = Router5();
communicationRouter.use(authenticate, requireAccountTypes("company"), requireCompanyTenant, requireAnyPermission("communication.view"));
var sendMessageSchema = z5.object({
  text: z5.string().trim().min(1).max(3e3)
});
communicationRouter.get("/threads", async (req, res, next) => {
  try {
    const items = await getRepositories().communication.listThreads(req.auth.companyId);
    sendSuccess(res, items, "Message threads retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
communicationRouter.post("/threads/:id", validateRequest({ body: sendMessageSchema }), async (req, res, next) => {
  try {
    const { text } = req.body;
    const updated = await getRepositories().communication.appendMessage(req.auth.companyId, req.params.id, {
      sender: req.auth.user.name,
      role: req.auth.user.title,
      text,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
    if (!updated) {
      throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Message thread not found." });
    }
    sendSuccess(res, updated, "Message sent.", 201);
  } catch (err) {
    next(err);
  }
});

// server/modules/companies/companies.routes.ts
import { Router as Router6 } from "express";
import { z as z6 } from "zod";
var companyRouter = Router6();
companyRouter.use(authenticate, requireAccountTypes("company"), requireCompanyTenant);
var departmentSchema = z6.object({
  id: z6.string().trim().min(1).max(60),
  name: z6.string().trim().min(1).max(100),
  headName: z6.string().trim().max(120),
  headRole: z6.string().trim().max(80),
  budgetAllocation: z6.number().min(0).max(1e12),
  memberCount: z6.number().int().min(0).max(1e5)
});
var updateCompanySchema = z6.object({
  name: z6.string().trim().min(2).max(160).optional(),
  registrationNumber: z6.string().trim().max(80).optional(),
  companyType: z6.string().trim().max(80).optional(),
  industry: z6.string().trim().max(80).optional(),
  location: z6.string().trim().max(120).optional(),
  country: z6.string().trim().max(80).optional(),
  email: z6.string().trim().email().max(180).optional(),
  phone: z6.string().trim().max(40).optional(),
  website: z6.string().trim().max(200).optional(),
  description: z6.string().trim().max(1e3).optional(),
  size: z6.string().trim().max(40).optional(),
  currency: z6.string().trim().length(3).optional(),
  dateFormat: z6.string().trim().max(30).optional(),
  language: z6.string().trim().max(40).optional(),
  fiscalYearStart: z6.string().trim().max(20).optional(),
  logoText: z6.string().trim().min(1).max(6).optional(),
  departments: z6.array(departmentSchema).max(50).optional(),
  onboardingComplete: z6.boolean().optional()
});
companyRouter.get("/", async (req, res, next) => {
  try {
    const company = await getRepositories().companies.findById(req.auth.companyId);
    if (!company) {
      throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Company profile not found." });
    }
    sendSuccess(res, company, "Company profile retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
companyRouter.patch(
  "/",
  requireAnyPermission("settings.company"),
  validateRequest({ body: updateCompanySchema }),
  async (req, res, next) => {
    try {
      const companyId = req.auth.companyId;
      const updated = await getRepositories().companies.update(companyId, req.body);
      if (!updated) {
        throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Company profile not found." });
      }
      await recordAuditEvent({
        ...clientAuditContext(req),
        module: "company",
        action: "COMPANY_PROFILE_UPDATED",
        targetType: "company",
        targetId: companyId,
        severity: "info",
        metadata: { fields: Object.keys(req.body) }
      });
      sendSuccess(res, updated, "Company profile updated successfully.");
    } catch (err) {
      next(err);
    }
  }
);

// server/modules/documents/documents.routes.ts
import { Router as Router7 } from "express";
import { z as z7 } from "zod";
var documentsRouter = Router7();
documentsRouter.use(authenticate, requireAccountTypes("company"), requireCompanyTenant);
var ALLOWED_MIME_TYPES = /* @__PURE__ */ new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/csv",
  "application/octet-stream"
]);
var createDocumentSchema = z7.object({
  title: z7.string().trim().min(2).max(200),
  category: z7.enum([
    "Contracts",
    "Drawings",
    "Technical Specifications",
    "Invoices",
    "Purchase Orders",
    "Receipts",
    "Site Reports",
    "Employee Documents",
    "Project Documents",
    "Supplier Documents",
    "Financial Reports",
    "BOQ & Valuations"
  ]),
  projectId: z7.string().trim().max(120).optional(),
  version: z7.string().trim().min(1).max(20).optional().default("v1.0"),
  size: z7.string().trim().max(40).optional().default("Pending upload"),
  sizeBytes: z7.number().int().min(0).max(50 * 1024 * 1024).optional(),
  mimeType: z7.string().trim().max(120).optional(),
  storageKey: z7.string().trim().max(300).optional(),
  accessLevel: z7.enum(["Executive", "Project Team", "Finance Only", "Public Client"]).optional().default("Project Team"),
  fileType: z7.string().trim().max(20).optional().default("PDF")
});
function validateStorageKey(key) {
  if (!key) return void 0;
  if (key.includes("..") || key.startsWith("/") || key.includes("\\") || /[\0-\x1f]/.test(key)) {
    throw new AppError({
      statusCode: 422,
      code: "VALIDATION_ERROR",
      message: "Invalid document storage key.",
      fieldErrors: { storageKey: "Storage key must be a safe relative object identifier." }
    });
  }
  return key;
}
documentsRouter.get("/", requireAnyPermission("documents.view", "documents.upload"), async (req, res, next) => {
  try {
    const items = await getRepositories().documents.list(req.auth.companyId, getProjectScope(req));
    const perms = req.auth.permissions;
    const filtered = items.filter((doc) => {
      if (doc.accessLevel === "Executive") return perms.has("settings.company") || perms.has("audit.view");
      if (doc.accessLevel === "Finance Only") return perms.has("finance.view");
      return true;
    });
    sendSuccess(res, filtered, "Documents retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
documentsRouter.post(
  "/",
  requireAnyPermission("documents.upload"),
  validateRequest({ body: createDocumentSchema }),
  async (req, res, next) => {
    try {
      const body = req.body;
      if (body.mimeType && !ALLOWED_MIME_TYPES.has(body.mimeType)) {
        throw new AppError({
          statusCode: 422,
          code: "VALIDATION_ERROR",
          message: "Unsupported document MIME type.",
          fieldErrors: { mimeType: "File type is not permitted." }
        });
      }
      const safeKey = validateStorageKey(body.storageKey);
      const companyId = req.auth.companyId;
      let projectName;
      if (body.projectId) {
        const project = await assertProjectInScope(companyId, body.projectId, req);
        projectName = project.name;
      }
      const today = todayIsoDate();
      const created = await getRepositories().documents.create(companyId, {
        title: body.title,
        category: body.category,
        projectId: body.projectId,
        projectName,
        version: body.version,
        uploadedBy: req.auth.user.name,
        updatedAt: today,
        size: body.size,
        sizeBytes: body.sizeBytes,
        mimeType: body.mimeType,
        storageKey: safeKey,
        accessLevel: body.accessLevel,
        approvalStatus: "pending_review",
        fileType: body.fileType,
        versions: [
          {
            version: body.version,
            date: today,
            author: req.auth.user.name,
            note: "Initial metadata registration"
          }
        ]
      });
      await recordAuditEvent({
        ...clientAuditContext(req),
        module: "documents",
        action: "DOCUMENT_REGISTERED",
        targetType: "document",
        targetId: created.id,
        severity: "info",
        metadata: { category: created.category, accessLevel: created.accessLevel }
      });
      sendSuccess(res, created, "Document registered successfully.", 201);
    } catch (err) {
      next(err);
    }
  }
);

// server/modules/finance/finance.routes.ts
import { Router as Router8 } from "express";
import { z as z8 } from "zod";

// server/core/pagination.ts
var DEFAULT_PAGE_SIZE = 25;
var MAX_PAGE_SIZE = 100;
function parsePaginationQuery(query, allowedSortFields = ["createdAt", "updatedAt", "name"]) {
  const rawPage = Number(query.page);
  const rawPageSize = Number(query.pageSize ?? query.limit);
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const pageSize = Number.isInteger(rawPageSize) && rawPageSize > 0 ? Math.min(rawPageSize, MAX_PAGE_SIZE) : DEFAULT_PAGE_SIZE;
  const search = typeof query.search === "string" && query.search.trim().length > 0 ? query.search.trim().slice(0, 120) : void 0;
  const requestedSort = typeof query.sortBy === "string" ? query.sortBy : void 0;
  const sortBy = requestedSort && allowedSortFields.includes(requestedSort) ? requestedSort : allowedSortFields[0];
  const sortOrder = query.sortOrder === "asc" ? "asc" : "desc";
  const reserved = /* @__PURE__ */ new Set(["page", "pageSize", "limit", "search", "sortBy", "sortOrder"]);
  const filters = {};
  for (const [key, val] of Object.entries(query)) {
    if (reserved.has(key)) continue;
    if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
      filters[key] = val;
    }
  }
  return { page, pageSize, search, sortBy, sortOrder, filters };
}

// server/modules/finance/finance.routes.ts
var financeRouter = Router8();
financeRouter.use(authenticate, requireAccountTypes("company"), requireCompanyTenant);
var createExpenseSchema = z8.object({
  projectId: z8.string().trim().min(1).max(120),
  category: z8.enum(["Materials", "Labor", "Equipment", "Subcontractor", "Permits", "Transport", "Site Ops"]),
  description: z8.string().trim().min(2).max(500),
  amount: z8.number().positive().max(1e11),
  date: z8.string().trim().min(4).max(30).optional(),
  receiptName: z8.string().trim().max(200).optional(),
  notes: z8.string().trim().max(1e3).optional()
});
var createInvoiceSchema = z8.object({
  type: z8.enum(["receivable", "payable"]),
  counterparty: z8.string().trim().min(2).max(160),
  projectId: z8.string().trim().min(1).max(120),
  amount: z8.number().positive().max(1e11),
  issueDate: z8.string().trim().min(4).max(30).optional(),
  dueDate: z8.string().trim().min(4).max(30),
  description: z8.string().trim().min(2).max(500)
});
var budgetRevisionSchema = z8.object({
  projectId: z8.string().trim().min(1).max(120),
  proposedBudget: z8.number().positive().max(1e12),
  reason: z8.string().trim().min(5).max(1e3)
});
financeRouter.get("/overview", requireAnyPermission("finance.view"), async (req, res, next) => {
  try {
    const companyId = req.auth.companyId;
    const scope = getProjectScope(req);
    const repos = getRepositories();
    const [cashFlowSeries, bankAccounts, expensesPage, invoicesPage, projectsPage] = await Promise.all([
      repos.finance.getCashFlowSeries(companyId),
      repos.finance.listBankAccounts(companyId),
      repos.finance.listExpenses(companyId, scope),
      repos.finance.listInvoices(companyId, scope),
      repos.projects.list(companyId, scope, { page: 1, pageSize: 100, sortBy: "name", sortOrder: "asc" })
    ]);
    const totalBudget = roundMoney(projectsPage.items.reduce((sum, p) => sum + p.budget, 0));
    const totalSpent = roundMoney(projectsPage.items.reduce((sum, p) => sum + p.spent, 0));
    const totalCommitted = roundMoney(projectsPage.items.reduce((sum, p) => sum + p.committed, 0));
    const totalCash = roundMoney(bankAccounts.reduce((sum, b) => sum + b.balance, 0));
    const pendingExpensesTotal = roundMoney(
      expensesPage.items.filter((e) => e.status === "submitted").reduce((sum, e) => sum + e.amount, 0)
    );
    const receivablesTotal = roundMoney(
      invoicesPage.items.filter((i) => i.type === "receivable" && i.status !== "paid").reduce((sum, i) => sum + (i.amount - i.paidAmount), 0)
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
          receivablesTotal
        },
        cashFlowSeries,
        bankAccounts
      },
      "Finance overview retrieved successfully."
    );
  } catch (err) {
    next(err);
  }
});
financeRouter.get("/cash-flow", requireAnyPermission("finance.view"), async (req, res, next) => {
  try {
    const series = await getRepositories().finance.getCashFlowSeries(req.auth.companyId);
    sendSuccess(res, series, "Cash flow series retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
financeRouter.get("/expenses", requireAnyPermission("finance.view"), async (req, res, next) => {
  try {
    const pagination = parsePaginationQuery(req.query, ["date", "amount", "status"]);
    const result = await getRepositories().finance.listExpenses(req.auth.companyId, getProjectScope(req), pagination);
    sendSuccess(res, result, "Expenses retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
financeRouter.post(
  "/expenses",
  requireAnyPermission("finance.record_expense"),
  validateRequest({ body: createExpenseSchema }),
  async (req, res, next) => {
    try {
      const body = req.body;
      const companyId = req.auth.companyId;
      const project = await assertProjectInScope(companyId, body.projectId, req);
      const amount = roundMoney(body.amount);
      const reference = shortCode("EXP");
      const expense = await getUnitOfWork().withTransaction(async (tx) => {
        const created = await tx.finance.createExpense(companyId, {
          reference,
          projectId: project.id,
          projectName: project.name,
          category: body.category,
          description: body.description,
          amount,
          date: body.date || todayIsoDate(),
          submittedBy: req.auth.user.name,
          receiptName: body.receiptName,
          status: "submitted",
          paymentRecorded: false,
          notes: body.notes
        });
        await tx.approvals.create(companyId, {
          reference: shortCode("APR"),
          type: "expense",
          title: `Expense Approval: ${reference}`,
          description: body.description,
          requester: req.auth.user.name,
          projectId: project.id,
          projectName: project.name,
          amount,
          supportingDocs: body.receiptName ? [body.receiptName] : [],
          requiredApproverRole: "finance_manager",
          status: "pending",
          linkedEntityId: created.id,
          history: [
            {
              actor: req.auth.user.name,
              action: "submitted",
              comment: "Expense submitted for financial review.",
              timestamp: (/* @__PURE__ */ new Date()).toISOString()
            }
          ]
        });
        await tx.audit.record({
          ...clientAuditContext(req),
          module: "finance",
          action: "EXPENSE_SUBMITTED",
          targetType: "expense",
          targetId: created.id,
          severity: "info",
          metadata: { reference, amount, projectId: project.id }
        });
        return created;
      });
      sendSuccess(res, expense, "Expense submitted for approval.", 201);
    } catch (err) {
      next(err);
    }
  }
);
financeRouter.post("/expenses/:id/payments", requireAnyPermission("finance.payments"), async (req, res, next) => {
  try {
    const companyId = req.auth.companyId;
    const outcome = await getUnitOfWork().withTransaction(async (tx) => {
      const expense = await tx.finance.findExpenseById(companyId, req.params.id);
      if (!expense) {
        return {
          ok: false,
          error: new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Expense not found." })
        };
      }
      if (expense.paymentRecorded || expense.status === "paid") {
        return {
          ok: false,
          error: new AppError({ statusCode: 409, code: "CONFLICT", message: "Payment has already been recorded for this expense." })
        };
      }
      if (expense.status !== "approved") {
        return {
          ok: false,
          error: new AppError({
            statusCode: 409,
            code: "CONFLICT",
            message: "Expense must be approved before payment can be recorded."
          })
        };
      }
      const paid = await tx.finance.markExpensePaid(companyId, expense.id);
      if (!paid) {
        return {
          ok: false,
          error: new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Expense not found." })
        };
      }
      const project = await tx.projects.findById(companyId, expense.projectId);
      if (project) {
        await tx.projects.update(companyId, project.id, {
          spent: roundMoney(project.spent + expense.amount)
        });
      }
      await tx.audit.record({
        ...clientAuditContext(req),
        module: "finance",
        action: "EXPENSE_PAYMENT_RECORDED",
        targetType: "expense",
        targetId: expense.id,
        severity: "warning",
        metadata: { amount: expense.amount, reference: expense.reference }
      });
      return { ok: true, data: paid };
    });
    if (!outcome.ok) throw outcome.error;
    sendSuccess(res, outcome.data, "Expense payment recorded successfully.");
  } catch (err) {
    next(err);
  }
});
financeRouter.get("/invoices", requireAnyPermission("finance.view", "finance.invoices"), async (req, res, next) => {
  try {
    const pagination = parsePaginationQuery(req.query, ["issueDate", "dueDate", "amount", "status"]);
    const result = await getRepositories().finance.listInvoices(req.auth.companyId, getProjectScope(req), pagination);
    sendSuccess(res, result, "Invoices retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
financeRouter.post(
  "/invoices",
  requireAnyPermission("finance.invoices"),
  validateRequest({ body: createInvoiceSchema }),
  async (req, res, next) => {
    try {
      const body = req.body;
      const companyId = req.auth.companyId;
      const project = await assertProjectInScope(companyId, body.projectId, req);
      const created = await getRepositories().finance.createInvoice(companyId, {
        invoiceNumber: shortCode("INV"),
        type: body.type,
        counterparty: body.counterparty,
        projectId: project.id,
        projectName: project.name,
        amount: roundMoney(body.amount),
        issueDate: body.issueDate || todayIsoDate(),
        dueDate: body.dueDate,
        status: "draft",
        paidAmount: 0,
        description: body.description
      });
      await recordAuditEvent({
        ...clientAuditContext(req),
        module: "finance",
        action: "INVOICE_CREATED",
        targetType: "invoice",
        targetId: created.id,
        severity: "info",
        metadata: { invoiceNumber: created.invoiceNumber, amount: created.amount, type: created.type }
      });
      sendSuccess(res, created, "Invoice created successfully.", 201);
    } catch (err) {
      next(err);
    }
  }
);
financeRouter.get("/bank-accounts", requireAnyPermission("finance.view"), async (req, res, next) => {
  try {
    const accounts = await getRepositories().finance.listBankAccounts(req.auth.companyId);
    sendSuccess(res, accounts, "Bank accounts retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
financeRouter.post(
  "/budget-revisions",
  requireAnyPermission("finance.manage_budget"),
  validateRequest({ body: budgetRevisionSchema }),
  async (req, res, next) => {
    try {
      const body = req.body;
      const companyId = req.auth.companyId;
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
          requestedBy: req.auth.user.name,
          status: "pending_approval"
        });
        await tx.approvals.create(companyId, {
          reference: shortCode("APR"),
          type: "budget_revision",
          title: `Budget Revision: ${project.name}`,
          description: body.reason,
          requester: req.auth.user.name,
          projectId: project.id,
          projectName: project.name,
          amount: Math.abs(delta),
          supportingDocs: [],
          requiredApproverRole: "ceo",
          status: "pending",
          linkedEntityId: created.id,
          history: [
            {
              actor: req.auth.user.name,
              action: "requested",
              comment: `Budget revision from ${project.budget} to ${proposedBudget}.`,
              timestamp: (/* @__PURE__ */ new Date()).toISOString()
            }
          ]
        });
        await tx.audit.record({
          ...clientAuditContext(req),
          module: "finance",
          action: "BUDGET_REVISION_REQUESTED",
          targetType: "budget_revision",
          targetId: created.id,
          severity: "warning",
          metadata: { projectId: project.id, previousBudget: project.budget, proposedBudget, delta }
        });
        return created;
      });
      sendSuccess(res, revision, "Budget revision submitted for executive approval.", 201);
    } catch (err) {
      next(err);
    }
  }
);

// server/modules/governance/governance.routes.ts
import { Router as Router9 } from "express";
import { z as z9 } from "zod";
var risksRouter = Router9();
var contractsRouter = Router9();
var auditLogsRouter = Router9();
risksRouter.use(authenticate, requireAccountTypes("company"), requireCompanyTenant);
contractsRouter.use(authenticate, requireAccountTypes("company"), requireCompanyTenant);
auditLogsRouter.use(authenticate, requireAccountTypes("company"), requireCompanyTenant);
var createRiskSchema = z9.object({
  projectId: z9.string().trim().max(120).optional(),
  projectName: z9.string().trim().max(160).optional(),
  category: z9.enum(["Schedule", "Financial", "Procurement", "Safety", "Compliance", "Technical"]),
  title: z9.string().trim().min(2).max(180),
  probability: z9.enum(["low", "moderate", "high"]),
  impact: z9.enum(["low", "moderate", "high"]),
  owner: z9.string().trim().max(120).optional(),
  mitigationPlan: z9.string().trim().min(2).max(2e3)
});
var riskStatusSchema = z9.object({
  status: z9.enum(["open", "mitigating", "closed"])
});
var contractSchema = z9.object({
  contractNumber: z9.string().trim().max(60).optional(),
  title: z9.string().trim().min(2).max(180),
  type: z9.enum(["Client Main Contract", "Supplier Framework", "Subcontractor Agreement", "Consultant"]),
  counterparty: z9.string().trim().min(2).max(160),
  projectName: z9.string().trim().max(160).optional().default("Portfolio"),
  value: z9.number().min(0).max(1e12),
  startDate: z9.string().trim().min(4).max(30).optional(),
  endDate: z9.string().trim().min(4).max(30),
  status: z9.enum(["active", "pending_review", "expiring_soon", "closed"]).optional().default("pending_review")
});
risksRouter.get("/", requireAnyPermission("risk.view", "risk.manage"), async (req, res, next) => {
  try {
    const items = await getRepositories().governance.listRisks(req.auth.companyId, getProjectScope(req));
    sendSuccess(res, items, "Risks retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
risksRouter.post("/", requireAnyPermission("risk.manage"), validateRequest({ body: createRiskSchema }), async (req, res, next) => {
  try {
    const body = req.body;
    const companyId = req.auth.companyId;
    let projectName = body.projectName || "Portfolio";
    if (body.projectId) {
      const project = await assertProjectInScope(companyId, body.projectId, req);
      projectName = project.name;
    }
    const created = await getRepositories().governance.createRisk(companyId, {
      code: shortCode("RSK"),
      projectId: body.projectId,
      projectName,
      category: body.category,
      title: body.title,
      probability: body.probability,
      impact: body.impact,
      owner: body.owner || req.auth.user.name,
      mitigationPlan: body.mitigationPlan,
      status: "open"
    });
    sendSuccess(res, created, "Risk entry created.", 201);
  } catch (err) {
    next(err);
  }
});
risksRouter.patch("/:id", requireAnyPermission("risk.manage"), validateRequest({ body: riskStatusSchema }), async (req, res, next) => {
  try {
    const { status } = req.body;
    const updated = await getRepositories().governance.updateRiskStatus(req.auth.companyId, req.params.id, status);
    if (!updated) {
      throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Risk not found." });
    }
    sendSuccess(res, updated, "Risk status updated.");
  } catch (err) {
    next(err);
  }
});
contractsRouter.get("/", requireAnyPermission("contracts.view", "contracts.manage"), async (req, res, next) => {
  try {
    const items = await getRepositories().governance.listContracts(req.auth.companyId);
    sendSuccess(res, items, "Contracts retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
contractsRouter.post("/", requireAnyPermission("contracts.manage"), validateRequest({ body: contractSchema }), async (req, res, next) => {
  try {
    const body = req.body;
    const created = await getRepositories().governance.createContract(req.auth.companyId, {
      contractNumber: body.contractNumber || shortCode("CNT"),
      title: body.title,
      type: body.type,
      counterparty: body.counterparty,
      projectName: body.projectName,
      value: roundMoney(body.value),
      startDate: body.startDate || todayIsoDate(),
      endDate: body.endDate,
      status: body.status
    });
    sendSuccess(res, created, "Contract record created.", 201);
  } catch (err) {
    next(err);
  }
});
auditLogsRouter.get("/", requireAnyPermission("audit.view"), async (req, res, next) => {
  try {
    const pagination = parsePaginationQuery(req.query, ["timestamp", "module", "severity"]);
    const result = await getRepositories().audit.list(req.auth.companyId, pagination);
    sendSuccess(res, result, "Audit logs retrieved successfully.");
  } catch (err) {
    next(err);
  }
});

// server/modules/inventory/inventory.routes.ts
import { Router as Router10 } from "express";
import { z as z10 } from "zod";
var inventoryRouter = Router10();
inventoryRouter.use(authenticate, requireAccountTypes("company"), requireCompanyTenant);
var createMaterialSchema = z10.object({
  sku: z10.string().trim().min(2).max(60).optional(),
  name: z10.string().trim().min(2).max(160),
  category: z10.string().trim().min(1).max(80).default("General"),
  specification: z10.string().trim().max(300).optional().default("Standard"),
  unit: z10.string().trim().min(1).max(40),
  availableQty: z10.number().min(0).max(1e10).default(0),
  requiredQty: z10.number().min(0).max(1e10).default(0),
  reorderLevel: z10.number().min(0).max(1e10).default(10),
  unitEstimate: z10.number().min(0).max(1e9).default(0),
  location: z10.string().trim().max(160).optional().default("Main Yard"),
  warehouseId: z10.string().trim().max(120).optional()
});
var createMovementSchema = z10.object({
  materialId: z10.string().trim().min(1).max(120),
  type: z10.enum(["receipt", "issuance", "transfer", "consumption"]),
  quantity: z10.number().positive().max(1e9),
  projectName: z10.string().trim().max(160).optional().default("General Stock"),
  fromLocation: z10.string().trim().max(160).optional(),
  toLocation: z10.string().trim().max(160).optional(),
  date: z10.string().trim().min(4).max(30).optional(),
  reference: z10.string().trim().max(100).optional()
});
var createDamagedSchema = z10.object({
  materialName: z10.string().trim().min(2).max(160),
  sku: z10.string().trim().min(1).max(60).optional().default("N/A"),
  quantity: z10.number().positive().max(1e9),
  unit: z10.string().trim().min(1).max(40),
  warehouseName: z10.string().trim().min(1).max(160).optional().default("Main Yard"),
  cause: z10.string().trim().min(2).max(500),
  status: z10.enum(["quarantined", "written_off", "claim_pending"]).optional().default("quarantined")
});
inventoryRouter.get("/materials", requireAnyPermission("materials.manage_stock", "warehouse.manage", "procurement.view"), async (req, res, next) => {
  try {
    const items = await getRepositories().inventory.listMaterials(req.auth.companyId);
    sendSuccess(res, items, "Materials retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
inventoryRouter.post(
  "/materials",
  requireAnyPermission("materials.manage_stock", "warehouse.manage"),
  validateRequest({ body: createMaterialSchema }),
  async (req, res, next) => {
    try {
      const body = req.body;
      const created = await getRepositories().inventory.createMaterial(req.auth.companyId, {
        sku: body.sku || shortCode("MAT"),
        name: body.name,
        category: body.category,
        specification: body.specification,
        unit: body.unit,
        availableQty: body.availableQty,
        requiredQty: body.requiredQty,
        reorderLevel: body.reorderLevel,
        unitEstimate: roundMoney(body.unitEstimate),
        location: body.location,
        warehouseId: body.warehouseId
      });
      sendSuccess(res, created, "Material added to inventory.", 201);
    } catch (err) {
      next(err);
    }
  }
);
inventoryRouter.get("/warehouses", requireAnyPermission("materials.manage_stock", "warehouse.manage"), async (req, res, next) => {
  try {
    const items = await getRepositories().inventory.listWarehouses(req.auth.companyId);
    sendSuccess(res, items, "Warehouses retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
inventoryRouter.get("/movements", requireAnyPermission("materials.manage_stock", "warehouse.manage"), async (req, res, next) => {
  try {
    const items = await getRepositories().inventory.listMovements(req.auth.companyId);
    sendSuccess(res, items, "Stock movements retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
inventoryRouter.post(
  "/movements",
  requireAnyPermission("materials.manage_stock", "warehouse.manage"),
  validateRequest({ body: createMovementSchema }),
  async (req, res, next) => {
    try {
      const body = req.body;
      const companyId = req.auth.companyId;
      const outcome = await getUnitOfWork().withTransaction(async (tx) => {
        const material = await tx.inventory.findMaterialById(companyId, body.materialId);
        if (!material) {
          return {
            ok: false,
            error: new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Material not found in inventory." })
          };
        }
        let newQty = material.availableQty;
        if (body.type === "receipt") {
          newQty = roundMoney(material.availableQty + body.quantity);
        } else if (body.type === "issuance" || body.type === "consumption") {
          if (material.availableQty < body.quantity) {
            return {
              ok: false,
              error: new AppError({
                statusCode: 409,
                code: "CONFLICT",
                message: `Insufficient stock for ${material.name}. Available: ${material.availableQty} ${material.unit}, requested: ${body.quantity} ${material.unit}.`
              })
            };
          }
          newQty = roundMoney(material.availableQty - body.quantity);
        }
        const movementDate = body.date || todayIsoDate();
        await tx.inventory.adjustMaterialQty(companyId, material.id, newQty, movementDate);
        const movement = await tx.inventory.createMovement(companyId, {
          materialId: material.id,
          materialName: material.name,
          type: body.type,
          quantity: body.quantity,
          unit: material.unit,
          projectName: body.projectName,
          fromLocation: body.fromLocation,
          toLocation: body.toLocation,
          date: movementDate,
          recordedBy: req.auth.user.name,
          reference: body.reference || shortCode("MOV")
        });
        if (newQty <= material.reorderLevel) {
          await tx.notifications.create(companyId, null, {
            title: `Reorder Alert: ${material.name}`,
            message: `${material.name} (${material.sku}) dropped to ${newQty} ${material.unit}, at or below reorder level (${material.reorderLevel}).`,
            category: "inventory",
            targetRoute: "/app/inventory"
          });
        }
        await tx.audit.record({
          ...clientAuditContext(req),
          module: "inventory",
          action: "STOCK_MOVEMENT_RECORDED",
          targetType: "material",
          targetId: material.id,
          severity: newQty <= material.reorderLevel ? "warning" : "info",
          metadata: { type: body.type, quantity: body.quantity, newQty }
        });
        return { ok: true, data: movement };
      });
      if (!outcome.ok) throw outcome.error;
      sendSuccess(res, outcome.data, "Stock movement recorded successfully.", 201);
    } catch (err) {
      next(err);
    }
  }
);
inventoryRouter.get("/damaged", requireAnyPermission("materials.manage_stock", "warehouse.manage"), async (req, res, next) => {
  try {
    const items = await getRepositories().inventory.listDamaged(req.auth.companyId);
    sendSuccess(res, items, "Damaged materials retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
inventoryRouter.post(
  "/damaged",
  requireAnyPermission("materials.manage_stock", "warehouse.manage"),
  validateRequest({ body: createDamagedSchema }),
  async (req, res, next) => {
    try {
      const body = req.body;
      const created = await getRepositories().inventory.createDamaged(req.auth.companyId, {
        materialName: body.materialName,
        sku: body.sku,
        quantity: body.quantity,
        unit: body.unit,
        warehouseName: body.warehouseName,
        cause: body.cause,
        reportedDate: todayIsoDate(),
        reportedBy: req.auth.user.name,
        status: body.status
      });
      sendSuccess(res, created, "Damaged material report recorded.", 201);
    } catch (err) {
      next(err);
    }
  }
);

// server/modules/leads/leads.routes.ts
import { Router as Router11 } from "express";
import { z as z11 } from "zod";
var leadsRouter = Router11();
var demoRequestSchema = z11.object({
  name: z11.string().trim().min(2).max(120),
  email: z11.string().trim().email().max(180).transform((v) => v.toLowerCase()),
  company: z11.string().trim().min(1).max(160).optional(),
  phone: z11.string().trim().max(40).optional(),
  projectCount: z11.string().trim().max(40).optional(),
  message: z11.string().trim().max(2e3).optional()
});
var contactSchema = z11.object({
  name: z11.string().trim().min(1).max(120).optional(),
  email: z11.string().trim().email().max(180).transform((v) => v.toLowerCase()),
  message: z11.string().trim().min(5).max(2e3)
});
leadsRouter.post("/demo-request", authRateLimiter, validateRequest({ body: demoRequestSchema }), async (req, res, next) => {
  try {
    const body = req.body;
    const lead = await getRepositories().leads.create({
      type: "demo_request",
      name: body.name,
      email: body.email,
      company: body.company,
      phone: body.phone,
      projectCount: body.projectCount,
      message: body.message,
      source: "web_demo_form"
    });
    await recordAuditEvent({
      companyId: null,
      actorUserId: null,
      actorEmail: body.email,
      actorRoleSnapshot: "public",
      module: "leads",
      action: "DEMO_REQUEST_SUBMITTED",
      targetType: "lead",
      targetId: lead.id,
      severity: "info",
      ipAddress: req.ip || null,
      requestId: req.requestId || null
    });
    sendSuccess(res, { id: lead.id, type: lead.type }, "Demo request submitted successfully.", 201);
  } catch (err) {
    next(err);
  }
});
leadsRouter.post("/contact", authRateLimiter, validateRequest({ body: contactSchema }), async (req, res, next) => {
  try {
    const body = req.body;
    const lead = await getRepositories().leads.create({
      type: "contact",
      name: body.name || "Website Visitor",
      email: body.email,
      message: body.message,
      source: "web_contact_form"
    });
    sendSuccess(res, { id: lead.id, type: lead.type }, "Contact message received.", 201);
  } catch (err) {
    next(err);
  }
});

// server/modules/notifications/notifications.routes.ts
import { Router as Router12 } from "express";
var notificationsRouter = Router12();
notificationsRouter.use(authenticate);
notificationsRouter.get("/", async (req, res, next) => {
  try {
    const items = await getRepositories().notifications.list(req.auth.companyId, req.auth.userId);
    sendSuccess(res, items, "Notifications retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
notificationsRouter.post("/read-all", async (req, res, next) => {
  try {
    const updatedCount = await getRepositories().notifications.markAllRead(req.auth.companyId, req.auth.userId);
    sendSuccess(res, { updatedCount }, "All notifications marked as read.");
  } catch (err) {
    next(err);
  }
});
notificationsRouter.patch("/:id/read", async (req, res, next) => {
  try {
    const updated = await getRepositories().notifications.markRead(
      req.auth.companyId,
      req.auth.userId,
      req.params.id
    );
    if (!updated) {
      throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Notification not found." });
    }
    sendSuccess(res, updated, "Notification marked as read.");
  } catch (err) {
    next(err);
  }
});

// server/modules/onboarding/onboarding.routes.ts
import { Router as Router13 } from "express";
import { z as z12 } from "zod";
var onboardingRouter = Router13();
var strongPassword = z12.string().min(10, "Password must be at least 10 characters long.").max(128).regex(/[A-Z]/, "Password must contain at least one uppercase letter.").regex(/[a-z]/, "Password must contain at least one lowercase letter.").regex(/[0-9]/, "Password must contain at least one number.");
var companyOnboardingSchema = z12.object({
  companyName: z12.string().trim().min(2).max(160),
  registrationNumber: z12.string().trim().max(80).optional().default(""),
  companyType: z12.string().trim().max(80).optional().default("General Contractor"),
  industry: z12.string().trim().max(80).optional().default("Construction"),
  location: z12.string().trim().max(120).optional().default(""),
  country: z12.string().trim().max(80).optional().default(""),
  size: z12.string().trim().max(40).optional().default(""),
  currency: z12.string().trim().length(3).optional().default("USD"),
  website: z12.string().trim().max(200).optional().default(""),
  description: z12.string().trim().max(1e3).optional().default(""),
  name: z12.string().trim().min(2).max(120),
  email: z12.string().trim().email().max(180).transform((v) => v.toLowerCase()),
  phone: z12.string().trim().min(5).max(40).optional().default(""),
  password: strongPassword,
  title: z12.string().trim().max(100).optional().default("Chief Executive Officer")
});
var professionalOnboardingSchema = z12.object({
  name: z12.string().trim().min(2).max(120),
  email: z12.string().trim().email().max(180).transform((v) => v.toLowerCase()),
  phone: z12.string().trim().min(5).max(40).optional().default(""),
  password: strongPassword,
  title: z12.string().trim().max(100).optional().default("Independent Engineer")
});
var supplierOnboardingSchema = z12.object({
  businessName: z12.string().trim().min(2).max(160),
  registrationNumber: z12.string().trim().max(80).optional().default(""),
  location: z12.string().trim().max(120).optional().default(""),
  categories: z12.array(z12.string().trim().min(1).max(60)).max(15).optional().default([]),
  deliveryCapability: z12.string().trim().max(300).optional().default("Regional delivery"),
  name: z12.string().trim().min(2).max(120),
  email: z12.string().trim().email().max(180).transform((v) => v.toLowerCase()),
  phone: z12.string().trim().min(5).max(40).optional().default(""),
  password: strongPassword
});
function refreshExpiryIso() {
  return new Date(Date.now() + envConfig.refreshTokenTtlDays * 24 * 60 * 60 * 1e3).toISOString();
}
onboardingRouter.post("/company", authRateLimiter, validateRequest({ body: companyOnboardingSchema }), async (req, res, next) => {
  try {
    const body = req.body;
    const repos = getRepositories();
    const uow = getUnitOfWork();
    const existing = await repos.users.findByEmail(body.email);
    if (existing) {
      throw new AppError({
        statusCode: 409,
        code: "CONFLICT",
        message: "An account with this email address already exists.",
        fieldErrors: { email: "Email is already registered." }
      });
    }
    const passwordHash = await hashPassword(body.password);
    const rawRefresh = generateOpaqueToken(48);
    const refreshHash = hashToken(rawRefresh);
    const expiresAt = refreshExpiryIso();
    const meta = clientMetaFromRequest(req);
    const { company, user, session } = await uow.withTransaction(async (tx) => {
      const createdCompany = await tx.companies.create({
        name: body.companyName,
        registrationNumber: body.registrationNumber,
        companyType: body.companyType,
        industry: body.industry,
        location: body.location,
        country: body.country,
        email: body.email,
        phone: body.phone,
        website: body.website,
        description: body.description,
        size: body.size,
        currency: body.currency.toUpperCase(),
        logoText: computeInitials(body.companyName),
        onboardingComplete: false,
        onboardingChecklist: {
          profileComplete: true,
          departmentsSetup: false,
          employeesInvited: false,
          configComplete: false,
          firstProjectCreated: false
        }
      });
      const createdUser = await tx.users.create({
        name: body.name,
        email: body.email,
        phone: body.phone,
        passwordHash,
        title: body.title,
        accountType: "company",
        department: "Executive",
        companyId: createdCompany.id,
        roleIds: ["ceo"],
        assignedProjectIds: [],
        avatarInitials: computeInitials(body.name),
        status: "active",
        emailVerified: false
      });
      await tx.companies.saveSubscription(createdCompany.id, {
        planId: "starter",
        planName: "Starter",
        status: "trial_demo",
        billingCycle: "monthly",
        renewalDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1e3).toISOString().slice(0, 10),
        seatsUsed: 1,
        seatsLimit: 10,
        projectsUsed: 0,
        projectsLimit: 5,
        storageUsedGb: 0,
        storageLimitGb: 25
      });
      const createdSession = await tx.sessions.create({
        id: newUuid(),
        userId: createdUser.id,
        companyId: createdCompany.id,
        refreshTokenHash: refreshHash,
        tokenFamilyId: newUuid(),
        previousTokenHash: null,
        device: meta.device,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        expiresAt
      });
      await tx.audit.record({
        companyId: createdCompany.id,
        actorUserId: createdUser.id,
        actorEmail: createdUser.email,
        actorRoleSnapshot: "ceo",
        module: "onboarding",
        action: "COMPANY_REGISTERED",
        targetType: "company",
        targetId: createdCompany.id,
        severity: "info",
        ipAddress: meta.ipAddress,
        requestId: meta.requestId
      });
      return { company: createdCompany, user: createdUser, session: createdSession };
    });
    const roles = await repos.roles.findByIds(company.id, user.roleIds);
    const signed = signAccessToken({
      userId: user.id,
      sessionId: session.id,
      companyId: company.id,
      accountType: user.accountType,
      roleIds: user.roleIds
    });
    setRefreshCookie(res, rawRefresh, expiresAt);
    sendSuccess(
      res,
      {
        accessToken: signed.token,
        expiresIn: signed.expiresIn,
        user: sanitizeUserAccount(user),
        company,
        roles
      },
      "Company workspace registered successfully.",
      201
    );
  } catch (err) {
    next(err);
  }
});
onboardingRouter.post("/professional", authRateLimiter, validateRequest({ body: professionalOnboardingSchema }), async (req, res, next) => {
  try {
    const body = req.body;
    const repos = getRepositories();
    const uow = getUnitOfWork();
    const existing = await repos.users.findByEmail(body.email);
    if (existing) {
      throw new AppError({
        statusCode: 409,
        code: "CONFLICT",
        message: "An account with this email address already exists.",
        fieldErrors: { email: "Email is already registered." }
      });
    }
    const passwordHash = await hashPassword(body.password);
    const rawRefresh = generateOpaqueToken(48);
    const refreshHash = hashToken(rawRefresh);
    const expiresAt = refreshExpiryIso();
    const meta = clientMetaFromRequest(req);
    const { user, session } = await uow.withTransaction(async (tx) => {
      const createdUser = await tx.users.create({
        name: body.name,
        email: body.email,
        phone: body.phone,
        passwordHash,
        title: body.title,
        accountType: "professional",
        department: "Independent Practice",
        companyId: null,
        roleIds: ["private_engineer"],
        assignedProjectIds: [],
        avatarInitials: computeInitials(body.name),
        status: "active",
        emailVerified: false
      });
      const createdSession = await tx.sessions.create({
        id: newUuid(),
        userId: createdUser.id,
        companyId: null,
        refreshTokenHash: refreshHash,
        tokenFamilyId: newUuid(),
        previousTokenHash: null,
        device: meta.device,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        expiresAt
      });
      await tx.audit.record({
        companyId: null,
        actorUserId: createdUser.id,
        actorEmail: createdUser.email,
        actorRoleSnapshot: "private_engineer",
        module: "onboarding",
        action: "PROFESSIONAL_REGISTERED",
        targetType: "user",
        targetId: createdUser.id,
        severity: "info",
        ipAddress: meta.ipAddress,
        requestId: meta.requestId
      });
      return { user: createdUser, session: createdSession };
    });
    const roles = await repos.roles.findByIds(null, user.roleIds);
    const signed = signAccessToken({
      userId: user.id,
      sessionId: session.id,
      companyId: null,
      accountType: user.accountType,
      roleIds: user.roleIds
    });
    setRefreshCookie(res, rawRefresh, expiresAt);
    sendSuccess(
      res,
      { accessToken: signed.token, expiresIn: signed.expiresIn, user: sanitizeUserAccount(user), company: null, roles },
      "Professional account registered successfully.",
      201
    );
  } catch (err) {
    next(err);
  }
});
onboardingRouter.post("/supplier", authRateLimiter, validateRequest({ body: supplierOnboardingSchema }), async (req, res, next) => {
  try {
    const body = req.body;
    const repos = getRepositories();
    const uow = getUnitOfWork();
    const existing = await repos.users.findByEmail(body.email);
    if (existing) {
      throw new AppError({
        statusCode: 409,
        code: "CONFLICT",
        message: "An account with this email address already exists.",
        fieldErrors: { email: "Email is already registered." }
      });
    }
    const passwordHash = await hashPassword(body.password);
    const rawRefresh = generateOpaqueToken(48);
    const refreshHash = hashToken(rawRefresh);
    const expiresAt = refreshExpiryIso();
    const meta = clientMetaFromRequest(req);
    const { user, session, supplier } = await uow.withTransaction(async (tx) => {
      const createdUser = await tx.users.create({
        name: body.name,
        email: body.email,
        phone: body.phone,
        passwordHash,
        title: "Supplier Representative",
        accountType: "supplier",
        department: "External Supplier",
        companyId: null,
        roleIds: ["supplier"],
        assignedProjectIds: [],
        avatarInitials: computeInitials(body.name),
        status: "active",
        emailVerified: false
      });
      const createdSupplier = await tx.procurement.createSupplier(createdUser.id, {
        businessName: body.businessName,
        registrationNumber: body.registrationNumber,
        location: body.location,
        contactName: body.name,
        email: body.email,
        phone: body.phone,
        categories: body.categories,
        deliveryCapability: body.deliveryCapability,
        verificationStatus: "pending_review",
        products: [],
        documents: []
      });
      const createdSession = await tx.sessions.create({
        id: newUuid(),
        userId: createdUser.id,
        companyId: null,
        refreshTokenHash: refreshHash,
        tokenFamilyId: newUuid(),
        previousTokenHash: null,
        device: meta.device,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        expiresAt
      });
      await tx.audit.record({
        companyId: null,
        actorUserId: createdUser.id,
        actorEmail: createdUser.email,
        actorRoleSnapshot: "supplier",
        module: "onboarding",
        action: "SUPPLIER_REGISTERED",
        targetType: "supplier",
        targetId: createdSupplier.id,
        severity: "info",
        ipAddress: meta.ipAddress,
        requestId: meta.requestId
      });
      return { user: createdUser, session: createdSession, supplier: createdSupplier };
    });
    const roles = await repos.roles.findByIds(null, user.roleIds);
    const signed = signAccessToken({
      userId: user.id,
      sessionId: session.id,
      companyId: null,
      accountType: user.accountType,
      roleIds: user.roleIds
    });
    setRefreshCookie(res, rawRefresh, expiresAt);
    sendSuccess(
      res,
      {
        accessToken: signed.token,
        expiresIn: signed.expiresIn,
        user: sanitizeUserAccount(user),
        company: null,
        supplier,
        roles
      },
      "Supplier account registered successfully.",
      201
    );
  } catch (err) {
    next(err);
  }
});

// server/modules/procurement/procurement.routes.ts
import { Router as Router14 } from "express";
import { z as z13 } from "zod";
var procurementRouter = Router14();
var suppliersRouter = Router14();
var createRequestSchema = z13.object({
  projectId: z13.string().trim().min(1).max(120),
  materialName: z13.string().trim().min(2).max(160),
  specification: z13.string().trim().max(500).optional().default("Standard"),
  quantity: z13.number().positive().max(1e9),
  unit: z13.string().trim().min(1).max(40),
  neededBy: z13.string().trim().min(4).max(30).optional(),
  estimatedTotal: z13.number().min(0).max(1e12).optional().default(0),
  notes: z13.string().trim().max(1e3).optional().default("")
});
var createRfqSchema = z13.object({
  requestId: z13.string().trim().min(1).max(120),
  dueDate: z13.string().trim().min(4).max(30),
  supplierIds: z13.array(z13.string().trim().min(1)).max(50).optional().default([])
});
var createQuotationSchema = z13.object({
  companyId: z13.string().trim().min(1).max(120).optional(),
  requestId: z13.string().trim().min(1).max(120),
  supplierId: z13.string().trim().min(1).max(120).optional(),
  supplierName: z13.string().trim().min(1).max(160).optional(),
  materialName: z13.string().trim().min(2).max(160),
  specificationMatch: z13.enum(["exact", "equivalent", "partial_diff"]).optional().default("exact"),
  specNotes: z13.string().trim().max(500).optional().default(""),
  quantity: z13.number().positive().max(1e9),
  unit: z13.string().trim().min(1).max(40),
  unitPrice: z13.number().positive().max(1e9),
  deliveryCost: z13.number().min(0).max(1e9).optional().default(0),
  deliveryDays: z13.number().int().min(0).max(365).optional().default(7),
  availability: z13.enum(["in_stock", "limited", "backorder"]).optional().default("in_stock"),
  validUntil: z13.string().trim().min(4).max(30).optional(),
  qualityCertification: z13.string().trim().max(200).optional().default("Standard ISO")
});
var createPoSchema = z13.object({
  requestId: z13.string().trim().min(1).max(120).optional().default(""),
  projectId: z13.string().trim().min(1).max(120),
  supplierId: z13.string().trim().min(1).max(120).optional().default(""),
  supplierName: z13.string().trim().min(2).max(160),
  materialSummary: z13.string().trim().min(2).max(300),
  quantity: z13.number().positive().max(1e9),
  unit: z13.string().trim().min(1).max(40),
  unitPrice: z13.number().positive().max(1e9),
  deliveryCost: z13.number().min(0).max(1e9).optional().default(0),
  deliveryLocation: z13.string().trim().max(200).optional().default("Site Yard"),
  expectedDelivery: z13.string().trim().min(4).max(30).optional()
});
var updateDeliverySchema = z13.object({
  status: z13.enum(["draft", "pending_approval", "approved", "dispatched", "in_transit", "delivered", "changes_requested"]),
  progress: z13.number().min(0).max(100)
});
var addProductSchema = z13.object({
  id: z13.string().trim().optional(),
  name: z13.string().trim().min(2).max(160),
  specification: z13.string().trim().max(400).optional().default(""),
  unit: z13.string().trim().min(1).max(40),
  indicativePrice: z13.number().positive().max(1e9),
  stockStatus: z13.enum(["in_stock", "made_to_order", "limited"]).optional().default("in_stock")
});
procurementRouter.use(authenticate, requireAccountTypes("company"), requireCompanyTenant);
procurementRouter.get("/requests", requireAnyPermission("procurement.view", "procurement.request_material"), async (req, res, next) => {
  try {
    const items = await getRepositories().procurement.listRequests(req.auth.companyId, getProjectScope(req));
    sendSuccess(res, items, "Material requests retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
procurementRouter.post(
  "/requests",
  requireAnyPermission("procurement.request_material"),
  validateRequest({ body: createRequestSchema }),
  async (req, res, next) => {
    try {
      const body = req.body;
      const companyId = req.auth.companyId;
      const project = await assertProjectInScope(companyId, body.projectId, req);
      const created = await getRepositories().procurement.createRequest(companyId, {
        code: shortCode("MRQ"),
        projectId: project.id,
        projectName: project.name,
        requestedBy: req.auth.user.name,
        materialName: body.materialName,
        specification: body.specification,
        quantity: body.quantity,
        unit: body.unit,
        neededBy: body.neededBy || todayIsoDate(),
        estimatedTotal: roundMoney(body.estimatedTotal),
        stage: "requested",
        notes: body.notes
      });
      await recordAuditEvent({
        ...clientAuditContext(req),
        module: "procurement",
        action: "MATERIAL_REQUEST_CREATED",
        targetType: "material_request",
        targetId: created.id,
        severity: "info"
      });
      sendSuccess(res, created, "Material request created successfully.", 201);
    } catch (err) {
      next(err);
    }
  }
);
procurementRouter.post(
  "/rfq",
  requireAnyPermission("procurement.manage_rfq"),
  validateRequest({ body: createRfqSchema }),
  async (req, res, next) => {
    try {
      const body = req.body;
      const companyId = req.auth.companyId;
      const rfq = await getUnitOfWork().withTransaction(async (tx) => {
        const request = await tx.procurement.findRequestById(companyId, body.requestId);
        if (!request) {
          throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Material request not found." });
        }
        const created = await tx.procurement.createRfq(companyId, {
          rfqNumber: shortCode("RFQ"),
          requestId: request.id,
          materialName: request.materialName,
          specification: request.specification,
          quantity: request.quantity,
          unit: request.unit,
          dueDate: body.dueDate,
          supplierIds: body.supplierIds,
          status: "open",
          createdBy: req.auth.user.name
        });
        await tx.procurement.updateRequestStage(companyId, request.id, "rfq_sent");
        return created;
      });
      sendSuccess(res, rfq, "RFQ issued successfully.", 201);
    } catch (err) {
      next(err);
    }
  }
);
procurementRouter.get("/quotations", requireAnyPermission("procurement.view", "procurement.manage_rfq"), async (req, res, next) => {
  try {
    const items = await getRepositories().procurement.listQuotations(req.auth.companyId);
    sendSuccess(res, items, "Quotations retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
procurementRouter.get("/purchase-orders", requireAnyPermission("procurement.view", "procurement.create_po"), async (req, res, next) => {
  try {
    const items = await getRepositories().procurement.listPurchaseOrders(req.auth.companyId, getProjectScope(req));
    sendSuccess(res, items, "Purchase orders retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
procurementRouter.post(
  "/purchase-orders",
  requireAnyPermission("procurement.create_po"),
  validateRequest({ body: createPoSchema }),
  async (req, res, next) => {
    try {
      const body = req.body;
      const companyId = req.auth.companyId;
      const project = await assertProjectInScope(companyId, body.projectId, req);
      const totalAmount = roundMoney(body.quantity * body.unitPrice + body.deliveryCost);
      const poNumber = shortCode("PO");
      const po = await getUnitOfWork().withTransaction(async (tx) => {
        const created = await tx.procurement.createPurchaseOrder(companyId, {
          poNumber,
          requestId: body.requestId,
          projectId: project.id,
          projectName: project.name,
          supplierId: body.supplierId,
          supplierName: body.supplierName,
          materialSummary: body.materialSummary,
          quantity: body.quantity,
          unit: body.unit,
          unitPrice: roundMoney(body.unitPrice),
          deliveryCost: roundMoney(body.deliveryCost),
          totalAmount,
          deliveryLocation: body.deliveryLocation,
          expectedDelivery: body.expectedDelivery || todayIsoDate(),
          status: "pending_approval",
          deliveryProgress: 0,
          createdBy: req.auth.user.name
        });
        await tx.approvals.create(companyId, {
          reference: shortCode("APR"),
          type: "purchase_order",
          title: `Purchase Order Approval: ${poNumber}`,
          description: `${body.materialSummary} (${body.quantity} ${body.unit}) from ${body.supplierName}`,
          requester: req.auth.user.name,
          projectId: project.id,
          projectName: project.name,
          amount: totalAmount,
          supportingDocs: [],
          requiredApproverRole: "ceo",
          status: "pending",
          linkedEntityId: created.id,
          history: [
            {
              actor: req.auth.user.name,
              action: "submitted",
              comment: "Purchase order submitted for executive approval.",
              timestamp: (/* @__PURE__ */ new Date()).toISOString()
            }
          ]
        });
        await tx.audit.record({
          ...clientAuditContext(req),
          module: "procurement",
          action: "PURCHASE_ORDER_CREATED",
          targetType: "purchase_order",
          targetId: created.id,
          severity: "info",
          metadata: { poNumber, totalAmount }
        });
        return created;
      });
      sendSuccess(res, po, "Purchase order created and submitted for approval.", 201);
    } catch (err) {
      next(err);
    }
  }
);
procurementRouter.patch(
  "/purchase-orders/:id/delivery",
  requireAnyPermission("procurement.create_po", "procurement.approve_po", "materials.manage_stock"),
  validateRequest({ body: updateDeliverySchema }),
  async (req, res, next) => {
    try {
      const body = req.body;
      const companyId = req.auth.companyId;
      const existing = await getRepositories().procurement.findPurchaseOrderById(companyId, req.params.id);
      if (!existing) {
        throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Purchase order not found." });
      }
      await assertProjectInScope(companyId, existing.projectId, req);
      const updated = await getRepositories().procurement.updatePurchaseOrderDelivery(
        companyId,
        existing.id,
        body.status,
        body.progress
      );
      sendSuccess(res, updated, "Purchase order delivery updated.");
    } catch (err) {
      next(err);
    }
  }
);
suppliersRouter.use(authenticate);
suppliersRouter.get("/", requireAccountTypes("company"), requireCompanyTenant, requireAnyPermission("suppliers.view", "procurement.view"), async (_req, res, next) => {
  try {
    const items = await getRepositories().procurement.listSuppliers();
    sendSuccess(res, items, "Suppliers retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
suppliersRouter.post(
  "/quotations",
  requireAnyPermission("suppliers.manage_own", "procurement.manage_rfq"),
  validateRequest({ body: createQuotationSchema }),
  async (req, res, next) => {
    try {
      const body = req.body;
      const targetCompanyId = req.auth.accountType === "company" ? req.auth.companyId : body.companyId;
      if (!targetCompanyId) {
        throw new AppError({
          statusCode: 422,
          code: "VALIDATION_ERROR",
          message: "companyId is required when submitting a supplier quotation.",
          fieldErrors: { companyId: "Target company identifier is required." }
        });
      }
      const repos = getRepositories();
      let supplierId = body.supplierId || req.auth.userId;
      let supplierName = body.supplierName || req.auth.user.name;
      if (req.auth.accountType === "supplier") {
        const ownSupplier = await repos.procurement.findSupplierByUserId(req.auth.userId);
        if (ownSupplier) {
          supplierId = ownSupplier.id;
          supplierName = ownSupplier.businessName;
        }
      }
      const totalPrice = roundMoney(body.quantity * body.unitPrice + body.deliveryCost);
      const created = await repos.procurement.createQuotation(targetCompanyId, {
        requestId: body.requestId,
        supplierId,
        supplierName,
        materialName: body.materialName,
        specificationMatch: body.specificationMatch,
        specNotes: body.specNotes,
        quantity: body.quantity,
        unit: body.unit,
        unitPrice: roundMoney(body.unitPrice),
        deliveryCost: roundMoney(body.deliveryCost),
        totalPrice,
        deliveryDays: body.deliveryDays,
        availability: body.availability,
        validUntil: body.validUntil || todayIsoDate(),
        qualityCertification: body.qualityCertification,
        status: "submitted"
      });
      sendSuccess(res, created, "Quotation submitted successfully.", 201);
    } catch (err) {
      next(err);
    }
  }
);
suppliersRouter.post(
  "/me/products",
  requireAccountTypes("supplier"),
  requireAnyPermission("suppliers.manage_own"),
  validateRequest({ body: addProductSchema }),
  async (req, res, next) => {
    try {
      const repos = getRepositories();
      const supplier = await repos.procurement.findSupplierByUserId(req.auth.userId);
      if (!supplier) {
        throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Supplier profile not found." });
      }
      const body = req.body;
      const updated = await repos.procurement.addSupplierProduct(supplier.id, {
        id: body.id || shortCode("PRD"),
        name: body.name,
        specification: body.specification,
        unit: body.unit,
        indicativePrice: roundMoney(body.indicativePrice),
        stockStatus: body.stockStatus
      });
      sendSuccess(res, updated, "Product added to supplier catalog.", 201);
    } catch (err) {
      next(err);
    }
  }
);
suppliersRouter.get(
  "/me/rfqs",
  requireAccountTypes("supplier"),
  requireAnyPermission("suppliers.manage_own"),
  async (req, res, next) => {
    try {
      const repos = getRepositories();
      const supplier = await repos.procurement.findSupplierByUserId(req.auth.userId);
      if (!supplier) {
        throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Supplier profile not found." });
      }
      const rfqs = await repos.procurement.listRfqsForSupplier(supplier.id);
      sendSuccess(res, rfqs, "Assigned RFQs retrieved successfully.");
    } catch (err) {
      next(err);
    }
  }
);

// server/modules/professional/professional.routes.ts
import { Router as Router15 } from "express";
import { z as z14 } from "zod";
var professionalRouter = Router15();
professionalRouter.use(authenticate, requireAccountTypes("professional"));
var createEstimateSchema = z14.object({
  projectName: z14.string().trim().min(2).max(160),
  clientName: z14.string().trim().min(2).max(160),
  elementType: z14.string().trim().min(2).max(120),
  volumeOrArea: z14.string().trim().min(1).max(80),
  estimatedCost: z14.number().positive().max(1e12),
  notes: z14.string().trim().max(2e3).optional().default("")
});
var respondInvitationSchema = z14.object({
  status: z14.enum(["accepted", "declined"])
});
professionalRouter.get("/estimates", async (req, res, next) => {
  try {
    const items = await getRepositories().professional.listEstimates(req.auth.userId);
    sendSuccess(res, items, "Engineering estimates retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
professionalRouter.post("/estimates", validateRequest({ body: createEstimateSchema }), async (req, res, next) => {
  try {
    const body = req.body;
    const created = await getRepositories().professional.createEstimate(req.auth.userId, {
      projectName: body.projectName,
      clientName: body.clientName,
      elementType: body.elementType,
      volumeOrArea: body.volumeOrArea,
      estimatedCost: roundMoney(body.estimatedCost),
      status: "ai_draft_needs_review",
      notes: body.notes
    });
    sendSuccess(res, created, "Engineering estimate created.", 201);
  } catch (err) {
    next(err);
  }
});
professionalRouter.patch("/estimates/:id/verify", async (req, res, next) => {
  try {
    const updated = await getRepositories().professional.verifyEstimate(req.auth.userId, req.params.id);
    if (!updated) {
      throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Engineering estimate not found." });
    }
    sendSuccess(res, updated, "Engineering estimate marked as verified.");
  } catch (err) {
    next(err);
  }
});
professionalRouter.get("/invitations", async (req, res, next) => {
  try {
    const items = await getRepositories().professional.listInvitations(req.auth.userId);
    sendSuccess(res, items, "Project invitations retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
professionalRouter.post(
  "/invitations/:id/respond",
  validateRequest({ body: respondInvitationSchema }),
  async (req, res, next) => {
    try {
      const { status } = req.body;
      const updated = await getRepositories().professional.respondInvitation(req.auth.userId, req.params.id, status);
      if (!updated) {
        throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Invitation not found." });
      }
      sendSuccess(res, updated, `Invitation ${status}.`);
    } catch (err) {
      next(err);
    }
  }
);

// server/modules/projects/projects.routes.ts
import { Router as Router16 } from "express";
import { z as z15 } from "zod";
var projectsRouter = Router16();
projectsRouter.use(authenticate, requireAccountTypes("company"), requireCompanyTenant);
var createProjectSchema = z15.object({
  code: z15.string().trim().min(2).max(40).optional(),
  name: z15.string().trim().min(2).max(160),
  client: z15.string().trim().min(1).max(160).optional().default("Internal"),
  location: z15.string().trim().max(160).optional().default(""),
  classification: z15.string().trim().max(80).optional().default("Commercial"),
  description: z15.string().trim().max(2e3).optional().default(""),
  managerId: z15.string().trim().max(80).optional(),
  managerName: z15.string().trim().max(120).optional(),
  teamMemberIds: z15.array(z15.string().trim().min(1)).max(200).optional().default([]),
  budget: z15.number().min(0).max(1e12),
  revenue: z15.number().min(0).max(1e12).optional().default(0),
  status: z15.enum(["planning", "active", "at_risk", "delayed", "completed"]).optional().default("planning"),
  startDate: z15.string().trim().min(4).max(30).optional(),
  expectedCompletion: z15.string().trim().min(4).max(30).optional(),
  riskLevel: z15.enum(["low", "moderate", "high"]).optional().default("low")
});
var updateProjectSchema = z15.object({
  name: z15.string().trim().min(2).max(160).optional(),
  client: z15.string().trim().min(1).max(160).optional(),
  location: z15.string().trim().max(160).optional(),
  classification: z15.string().trim().max(80).optional(),
  description: z15.string().trim().max(2e3).optional(),
  budget: z15.number().min(0).max(1e12).optional(),
  status: z15.enum(["planning", "active", "at_risk", "delayed", "completed"]).optional(),
  progress: z15.number().min(0).max(100).optional(),
  plannedProgress: z15.number().min(0).max(100).optional(),
  expectedCompletion: z15.string().trim().min(4).max(30).optional(),
  riskLevel: z15.enum(["low", "moderate", "high"]).optional()
});
var milestoneSchema = z15.object({
  title: z15.string().trim().min(2).max(160),
  phase: z15.string().trim().min(1).max(80).optional().default("Execution"),
  startDate: z15.string().trim().min(4).max(30).optional(),
  dueDate: z15.string().trim().min(4).max(30),
  progress: z15.number().min(0).max(100).optional().default(0),
  status: z15.enum(["completed", "in_progress", "delayed", "upcoming"]).optional().default("upcoming"),
  owner: z15.string().trim().max(120).optional()
});
var memberSchema = z15.object({
  userId: z15.string().trim().min(1).max(120)
});
projectsRouter.get("/", requireAnyPermission("projects.view"), async (req, res, next) => {
  try {
    const pagination = parsePaginationQuery(req.query, ["name", "budget", "progress", "status", "lastUpdated"]);
    const result = await getRepositories().projects.list(req.auth.companyId, getProjectScope(req), pagination);
    sendSuccess(res, result, "Projects retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
projectsRouter.get("/compare", requireAnyPermission("projects.compare", "projects.view"), async (req, res, next) => {
  try {
    const result = await getRepositories().projects.list(req.auth.companyId, getProjectScope(req), {
      page: 1,
      pageSize: 100,
      sortBy: "name",
      sortOrder: "asc"
    });
    const idsParam = typeof req.query.ids === "string" ? req.query.ids.split(",").map((s) => s.trim()).filter(Boolean) : [];
    const filtered = idsParam.length > 0 ? result.items.filter((p) => idsParam.includes(p.id)) : result.items;
    const comparison = filtered.map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      status: p.status,
      budget: p.budget,
      spent: p.spent,
      committed: p.committed,
      remainingBudget: p.budget - p.spent - p.committed,
      progress: p.progress,
      plannedProgress: p.plannedProgress,
      scheduleVariance: p.progress - p.plannedProgress,
      riskLevel: p.riskLevel
    }));
    sendSuccess(res, comparison, "Project comparison generated successfully.");
  } catch (err) {
    next(err);
  }
});
projectsRouter.get("/:id", requireAnyPermission("projects.view"), async (req, res, next) => {
  try {
    const project = await assertProjectInScope(req.auth.companyId, req.params.id, req);
    sendSuccess(res, project, "Project retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
projectsRouter.post(
  "/",
  requireAnyPermission("projects.create"),
  validateRequest({ body: createProjectSchema }),
  async (req, res, next) => {
    try {
      const body = req.body;
      const companyId = req.auth.companyId;
      const created = await getRepositories().projects.create(companyId, {
        code: body.code || shortCode("PRJ"),
        name: body.name,
        client: body.client,
        location: body.location,
        classification: body.classification,
        description: body.description,
        managerId: body.managerId || req.auth.userId,
        managerName: body.managerName || req.auth.user.name,
        teamMemberIds: Array.from(/* @__PURE__ */ new Set([req.auth.userId, ...body.teamMemberIds])),
        budget: body.budget,
        spent: 0,
        committed: 0,
        revenue: body.revenue,
        status: body.status,
        progress: 0,
        plannedProgress: 0,
        startDate: body.startDate || todayIsoDate(),
        expectedCompletion: body.expectedCompletion || todayIsoDate(),
        riskLevel: body.riskLevel,
        milestones: [],
        materialCost: 0,
        laborCost: 0,
        equipmentCost: 0,
        subcontractorCost: 0
      });
      await recordAuditEvent({
        ...clientAuditContext(req),
        module: "projects",
        action: "PROJECT_CREATED",
        targetType: "project",
        targetId: created.id,
        severity: "info",
        metadata: { code: created.code, budget: created.budget }
      });
      sendSuccess(res, created, "Project created successfully.", 201);
    } catch (err) {
      next(err);
    }
  }
);
projectsRouter.patch(
  "/:id",
  requireAnyPermission("projects.edit"),
  validateRequest({ body: updateProjectSchema }),
  async (req, res, next) => {
    try {
      const companyId = req.auth.companyId;
      await assertProjectInScope(companyId, req.params.id, req);
      const updated = await getRepositories().projects.update(companyId, req.params.id, req.body);
      if (!updated) {
        throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Project not found." });
      }
      await recordAuditEvent({
        ...clientAuditContext(req),
        module: "projects",
        action: "PROJECT_UPDATED",
        targetType: "project",
        targetId: updated.id,
        severity: "info",
        metadata: { fields: Object.keys(req.body) }
      });
      sendSuccess(res, updated, "Project updated successfully.");
    } catch (err) {
      next(err);
    }
  }
);
projectsRouter.post("/:id/archive", requireAnyPermission("projects.edit"), async (req, res, next) => {
  try {
    const companyId = req.auth.companyId;
    await assertProjectInScope(companyId, req.params.id, req);
    const archived = await getRepositories().projects.archive(companyId, req.params.id);
    if (!archived) {
      throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Project not found." });
    }
    await recordAuditEvent({
      ...clientAuditContext(req),
      module: "projects",
      action: "PROJECT_ARCHIVED",
      targetType: "project",
      targetId: archived.id,
      severity: "info"
    });
    sendSuccess(res, archived, "Project archived successfully.");
  } catch (err) {
    next(err);
  }
});
projectsRouter.get("/:id/milestones", requireAnyPermission("projects.view"), async (req, res, next) => {
  try {
    const project = await assertProjectInScope(req.auth.companyId, req.params.id, req);
    sendSuccess(res, project.milestones, "Project milestones retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
projectsRouter.post(
  "/:id/milestones",
  requireAnyPermission("projects.edit"),
  validateRequest({ body: milestoneSchema }),
  async (req, res, next) => {
    try {
      const companyId = req.auth.companyId;
      await assertProjectInScope(companyId, req.params.id, req);
      const body = req.body;
      const updated = await getRepositories().projects.addMilestone(companyId, req.params.id, {
        title: body.title,
        phase: body.phase,
        startDate: body.startDate || todayIsoDate(),
        dueDate: body.dueDate,
        progress: body.progress,
        status: body.status,
        owner: body.owner || req.auth.user.name
      });
      sendSuccess(res, updated, "Milestone added successfully.", 201);
    } catch (err) {
      next(err);
    }
  }
);
projectsRouter.post(
  "/:id/members",
  requireAnyPermission("projects.edit"),
  validateRequest({ body: memberSchema }),
  async (req, res, next) => {
    try {
      const companyId = req.auth.companyId;
      await assertProjectInScope(companyId, req.params.id, req);
      const { userId } = req.body;
      const targetUser = await getRepositories().users.findById(userId);
      if (!targetUser || targetUser.companyId !== companyId) {
        throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "User not found in your company." });
      }
      const updated = await getRepositories().projects.addMember(companyId, req.params.id, userId);
      sendSuccess(res, updated, "Project member added successfully.");
    } catch (err) {
      next(err);
    }
  }
);
projectsRouter.delete("/:id/members/:userId", requireAnyPermission("projects.edit"), async (req, res, next) => {
  try {
    const companyId = req.auth.companyId;
    await assertProjectInScope(companyId, req.params.id, req);
    const updated = await getRepositories().projects.removeMember(companyId, req.params.id, req.params.userId);
    sendSuccess(res, updated, "Project member removed successfully.");
  } catch (err) {
    next(err);
  }
});

// server/modules/qs/qs.routes.ts
import { Router as Router17 } from "express";
import { z as z16 } from "zod";
var qsRouter = Router17();
qsRouter.use(authenticate, requireAccountTypes("company"), requireCompanyTenant);
var boqSchema = z16.object({
  itemCode: z16.string().trim().min(1).max(40).optional(),
  projectId: z16.string().trim().min(1).max(120),
  section: z16.string().trim().min(1).max(120),
  description: z16.string().trim().min(2).max(500),
  unit: z16.string().trim().min(1).max(30),
  plannedQty: z16.number().positive().max(1e9),
  measuredQty: z16.number().min(0).max(1e9).optional().default(0),
  unitRate: z16.number().positive().max(1e9),
  actualCost: z16.number().min(0).max(1e12).optional().default(0)
});
var measurementSchema = z16.object({
  projectId: z16.string().trim().min(1).max(120),
  boqCode: z16.string().trim().min(1).max(40),
  description: z16.string().trim().min(2).max(500),
  dimensionSpec: z16.string().trim().max(200).optional().default(""),
  quantity: z16.number().positive().max(1e9),
  unit: z16.string().trim().min(1).max(30),
  date: z16.string().trim().min(4).max(30).optional()
});
var valuationSchema = z16.object({
  projectId: z16.string().trim().min(1).max(120),
  period: z16.string().trim().min(2).max(60),
  grossWorkDone: z16.number().min(0).max(1e12),
  retentionAmount: z16.number().min(0).max(1e12).optional().default(0),
  previousCertified: z16.number().min(0).max(1e12).optional().default(0),
  date: z16.string().trim().min(4).max(30).optional()
});
var variationSchema = z16.object({
  projectId: z16.string().trim().min(1).max(120),
  title: z16.string().trim().min(2).max(180),
  reason: z16.string().trim().min(3).max(1500),
  costImpact: z16.number().min(-1e12).max(1e12),
  scheduleImpactDays: z16.number().int().min(-365).max(3650).optional().default(0)
});
qsRouter.get("/boq", requireAnyPermission("qs.view", "qs.manage_boq"), async (req, res, next) => {
  try {
    const items = await getRepositories().qs.listBoqItems(req.auth.companyId, getProjectScope(req));
    sendSuccess(res, items, "BOQ items retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
qsRouter.post("/boq", requireAnyPermission("qs.manage_boq"), validateRequest({ body: boqSchema }), async (req, res, next) => {
  try {
    const body = req.body;
    const project = await assertProjectInScope(req.auth.companyId, body.projectId, req);
    const plannedTotal = roundMoney(body.plannedQty * body.unitRate);
    const created = await getRepositories().qs.createBoqItem(req.auth.companyId, {
      itemCode: body.itemCode || shortCode("BOQ"),
      projectId: project.id,
      projectName: project.name,
      section: body.section,
      description: body.description,
      unit: body.unit,
      plannedQty: body.plannedQty,
      measuredQty: body.measuredQty,
      unitRate: roundMoney(body.unitRate),
      plannedTotal,
      actualCost: roundMoney(body.actualCost),
      status: body.actualCost > plannedTotal ? "overrun" : body.measuredQty > 0 ? "on_track" : "pending_measurement"
    });
    sendSuccess(res, created, "BOQ item added.", 201);
  } catch (err) {
    next(err);
  }
});
qsRouter.get("/measurements", requireAnyPermission("qs.view", "qs.manage_boq"), async (req, res, next) => {
  try {
    const items = await getRepositories().qs.listMeasurements(req.auth.companyId, getProjectScope(req));
    sendSuccess(res, items, "Measurements retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
qsRouter.post("/measurements", requireAnyPermission("qs.manage_boq"), validateRequest({ body: measurementSchema }), async (req, res, next) => {
  try {
    const body = req.body;
    const project = await assertProjectInScope(req.auth.companyId, body.projectId, req);
    const created = await getRepositories().qs.createMeasurement(req.auth.companyId, {
      reference: shortCode("MSR"),
      projectId: project.id,
      projectName: project.name,
      boqCode: body.boqCode,
      description: body.description,
      dimensionSpec: body.dimensionSpec,
      quantity: body.quantity,
      unit: body.unit,
      measuredBy: req.auth.user.name,
      date: body.date || todayIsoDate(),
      status: "submitted"
    });
    sendSuccess(res, created, "Site measurement recorded.", 201);
  } catch (err) {
    next(err);
  }
});
qsRouter.get("/rate-analysis", requireAnyPermission("qs.view", "qs.manage_boq"), async (req, res, next) => {
  try {
    const items = await getRepositories().qs.listRateAnalysis(req.auth.companyId);
    sendSuccess(res, items, "Rate analysis items retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
qsRouter.get("/valuations", requireAnyPermission("qs.view", "qs.valuations"), async (req, res, next) => {
  try {
    const items = await getRepositories().qs.listValuations(req.auth.companyId, getProjectScope(req));
    sendSuccess(res, items, "Valuations retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
qsRouter.post("/valuations", requireAnyPermission("qs.valuations"), validateRequest({ body: valuationSchema }), async (req, res, next) => {
  try {
    const body = req.body;
    const project = await assertProjectInScope(req.auth.companyId, body.projectId, req);
    const netCertified = roundMoney(body.grossWorkDone - body.retentionAmount - body.previousCertified);
    const created = await getRepositories().qs.createValuation(req.auth.companyId, {
      certificateNo: shortCode("IPC"),
      projectId: project.id,
      projectName: project.name,
      period: body.period,
      grossWorkDone: roundMoney(body.grossWorkDone),
      retentionAmount: roundMoney(body.retentionAmount),
      previousCertified: roundMoney(body.previousCertified),
      netCertified,
      status: "submitted",
      date: body.date || todayIsoDate()
    });
    sendSuccess(res, created, "Valuation certificate submitted.", 201);
  } catch (err) {
    next(err);
  }
});
qsRouter.get("/variations", requireAnyPermission("qs.view", "qs.variations"), async (req, res, next) => {
  try {
    const items = await getRepositories().qs.listVariations(req.auth.companyId, getProjectScope(req));
    sendSuccess(res, items, "Variation orders retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
qsRouter.post("/variations", requireAnyPermission("qs.variations"), validateRequest({ body: variationSchema }), async (req, res, next) => {
  try {
    const body = req.body;
    const companyId = req.auth.companyId;
    const project = await assertProjectInScope(companyId, body.projectId, req);
    const voNumber = shortCode("VO");
    const created = await getUnitOfWork().withTransaction(async (tx) => {
      const variation = await tx.qs.createVariation(companyId, {
        voNumber,
        projectId: project.id,
        projectName: project.name,
        title: body.title,
        reason: body.reason,
        costImpact: roundMoney(body.costImpact),
        scheduleImpactDays: body.scheduleImpactDays,
        submittedBy: req.auth.user.name,
        date: todayIsoDate(),
        status: "pending_review"
      });
      await tx.approvals.create(companyId, {
        reference: shortCode("APR"),
        type: "variation_order",
        title: `Variation Order: ${voNumber}`,
        description: body.reason,
        requester: req.auth.user.name,
        projectId: project.id,
        projectName: project.name,
        amount: roundMoney(body.costImpact),
        supportingDocs: [],
        requiredApproverRole: "ceo",
        status: "pending",
        linkedEntityId: variation.id,
        history: [
          {
            actor: req.auth.user.name,
            action: "submitted",
            comment: body.reason,
            timestamp: (/* @__PURE__ */ new Date()).toISOString()
          }
        ]
      });
      await tx.audit.record({
        ...clientAuditContext(req),
        module: "qs",
        action: "VARIATION_ORDER_CREATED",
        targetType: "variation_order",
        targetId: variation.id,
        severity: "warning",
        metadata: { voNumber, costImpact: variation.costImpact }
      });
      return variation;
    });
    sendSuccess(res, created, "Variation order submitted for approval.", 201);
  } catch (err) {
    next(err);
  }
});

// server/modules/reports/reports.routes.ts
import { Router as Router18 } from "express";
import { z as z17 } from "zod";

// server/modules/reports/reports.helper.ts
function newReportId() {
  return shortCode("RPT");
}

// server/modules/reports/reports.routes.ts
var reportsRouter = Router18();
reportsRouter.use(authenticate, requireAccountTypes("company"), requireCompanyTenant, requireAnyPermission("reports.view"));
var exportSchema = z17.object({
  reportType: z17.string().trim().min(2).max(100),
  format: z17.enum(["pdf", "csv", "xlsx"])
});
reportsRouter.post("/export", validateRequest({ body: exportSchema }), async (req, res, next) => {
  try {
    const body = req.body;
    const jobId = newReportId();
    await recordAuditEvent({
      ...clientAuditContext(req),
      module: "reports",
      action: "REPORT_EXPORT_REQUESTED",
      targetType: "report",
      targetId: jobId,
      severity: "info",
      metadata: { reportType: body.reportType, format: body.format }
    });
    sendSuccess(
      res,
      {
        jobId,
        reportType: body.reportType,
        format: body.format,
        status: "queued_pending_worker",
        message: "Report export descriptor created. Connect an asynchronous export worker to generate downloadable files."
      },
      "Report export request accepted.",
      202
    );
  } catch (err) {
    next(err);
  }
});

// server/modules/roles/roles.routes.ts
import { Router as Router19 } from "express";
import { z as z18 } from "zod";
var rolesRouter = Router19();
rolesRouter.use(authenticate, requireAccountTypes("company"), requireCompanyTenant);
var createRoleSchema = z18.object({
  name: z18.string().trim().min(2).max(80),
  description: z18.string().trim().min(2).max(400),
  department: z18.string().trim().max(80).optional(),
  projectScope: z18.enum(["all", "assigned"]).default("assigned"),
  modules: z18.array(z18.string().trim().min(1)).min(1).max(20),
  permissions: z18.array(z18.string().trim().min(1)).min(1).max(60)
});
var updateRoleSchema = createRoleSchema.partial();
var builtInIdSet = new Set(getBuiltInRoles().map((r) => r.id));
function assertNoEscalation(reqPermissions, requested) {
  const disallowed = requested.filter((p) => !reqPermissions.has(p));
  if (disallowed.length > 0) {
    throw new AppError({
      statusCode: 403,
      code: "FORBIDDEN",
      message: `Cannot grant permissions you do not possess: ${disallowed.join(", ")}`
    });
  }
}
rolesRouter.get("/", async (req, res, next) => {
  try {
    const roles = await getRepositories().roles.listForCompany(req.auth.companyId);
    sendSuccess(res, roles, "Roles retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
rolesRouter.post(
  "/custom",
  requireAnyPermission("settings.roles"),
  validateRequest({ body: createRoleSchema }),
  async (req, res, next) => {
    try {
      const body = req.body;
      assertNoEscalation(req.auth.permissions, body.permissions);
      const created = await getRepositories().roles.createCustom(req.auth.companyId, {
        name: body.name,
        description: body.description,
        department: body.department,
        projectScope: body.projectScope,
        modules: body.modules,
        permissions: body.permissions
      });
      await recordAuditEvent({
        ...clientAuditContext(req),
        module: "roles",
        action: "CUSTOM_ROLE_CREATED",
        targetType: "role",
        targetId: created.id,
        severity: "warning",
        metadata: { name: created.name, permissionCount: created.permissions.length }
      });
      sendSuccess(res, created, "Custom role created successfully.", 201);
    } catch (err) {
      next(err);
    }
  }
);
rolesRouter.patch(
  "/:id",
  requireAnyPermission("settings.roles"),
  validateRequest({ body: updateRoleSchema }),
  async (req, res, next) => {
    try {
      const roleId = req.params.id;
      if (builtInIdSet.has(roleId)) {
        throw new AppError({
          statusCode: 403,
          code: "FORBIDDEN",
          message: "Built-in system roles cannot be modified."
        });
      }
      const body = req.body;
      if (body.permissions) {
        assertNoEscalation(req.auth.permissions, body.permissions);
      }
      const updated = await getRepositories().roles.updateCustom(req.auth.companyId, roleId, {
        name: body.name,
        description: body.description,
        department: body.department,
        projectScope: body.projectScope,
        modules: body.modules,
        permissions: body.permissions
      });
      if (!updated) {
        throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Custom role not found." });
      }
      await recordAuditEvent({
        ...clientAuditContext(req),
        module: "roles",
        action: "CUSTOM_ROLE_UPDATED",
        targetType: "role",
        targetId: roleId,
        severity: "warning"
      });
      sendSuccess(res, updated, "Custom role updated successfully.");
    } catch (err) {
      next(err);
    }
  }
);
rolesRouter.delete("/:id", requireAnyPermission("settings.roles"), async (req, res, next) => {
  try {
    const roleId = req.params.id;
    if (builtInIdSet.has(roleId)) {
      throw new AppError({
        statusCode: 403,
        code: "FORBIDDEN",
        message: "Built-in system roles cannot be deleted."
      });
    }
    const deleted = await getRepositories().roles.deleteCustom(req.auth.companyId, roleId);
    if (!deleted) {
      throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Custom role not found." });
    }
    await recordAuditEvent({
      ...clientAuditContext(req),
      module: "roles",
      action: "CUSTOM_ROLE_DELETED",
      targetType: "role",
      targetId: roleId,
      severity: "warning"
    });
    sendSuccess(res, { deleted: true, id: roleId }, "Custom role deleted successfully.");
  } catch (err) {
    next(err);
  }
});

// server/modules/siteOps/siteOps.routes.ts
import { Router as Router20 } from "express";
import { z as z19 } from "zod";
var siteReportsRouter = Router20();
var safetyIncidentsRouter = Router20();
var siteInstructionsRouter = Router20();
var equipmentRouter = Router20();
siteReportsRouter.use(authenticate, requireAccountTypes("company"), requireCompanyTenant);
safetyIncidentsRouter.use(authenticate, requireAccountTypes("company"), requireCompanyTenant);
siteInstructionsRouter.use(authenticate, requireAccountTypes("company"), requireCompanyTenant);
equipmentRouter.use(authenticate, requireAccountTypes("company"), requireCompanyTenant);
var reportSchema = z19.object({
  projectId: z19.string().trim().min(1).max(120),
  reportType: z19.enum(["Daily", "Weekly", "Monthly"]).default("Daily"),
  date: z19.string().trim().min(4).max(30).optional(),
  weather: z19.string().trim().max(80).default("Clear"),
  workersPresent: z19.number().int().min(0).max(1e5).default(0),
  workCompleted: z19.string().trim().min(2).max(2e3),
  workRemaining: z19.string().trim().max(2e3).optional().default(""),
  materialsUsed: z19.string().trim().max(1500).optional().default(""),
  safetyObservations: z19.string().trim().max(1500).optional().default(""),
  delaysOrIssues: z19.string().trim().max(1500).optional().default(""),
  inspectionStatus: z19.enum(["passed", "attention_needed", "pending"]).optional().default("pending"),
  photoLabels: z19.array(z19.string().trim().max(120)).max(20).optional().default([])
});
var incidentSchema = z19.object({
  projectId: z19.string().trim().min(1).max(120),
  type: z19.enum(["Near Miss", "Inspection Finding", "PPE Breach", "Minor Injury", "Equipment Hazard"]),
  severity: z19.enum(["low", "moderate", "high"]),
  description: z19.string().trim().min(3).max(2e3),
  correctiveAction: z19.string().trim().max(1500).optional().default(""),
  date: z19.string().trim().min(4).max(30).optional()
});
var instructionSchema = z19.object({
  projectId: z19.string().trim().min(1).max(120),
  title: z19.string().trim().min(2).max(180),
  assignedTo: z19.string().trim().min(1).max(120),
  dueDate: z19.string().trim().min(4).max(30),
  details: z19.string().trim().min(2).max(2e3)
});
var instructionStatusSchema = z19.object({
  status: z19.enum(["open", "acknowledged", "completed"])
});
var equipmentSchema = z19.object({
  code: z19.string().trim().min(2).max(40).optional(),
  name: z19.string().trim().min(2).max(160),
  category: z19.enum(["Heavy Plant", "Lifting", "Concrete", "Power & Tools", "Vehicles"]),
  assignedProject: z19.string().trim().max(160).optional().default("Unassigned"),
  operator: z19.string().trim().max(120).optional().default("Unassigned"),
  utilizationPercent: z19.number().min(0).max(100).optional().default(0),
  nextMaintenance: z19.string().trim().min(4).max(30).optional(),
  status: z19.enum(["active", "maintenance", "idle", "delayed"]).optional().default("active")
});
siteReportsRouter.get("/", requireAnyPermission("site_reports.view", "site_reports.submit"), async (req, res, next) => {
  try {
    const items = await getRepositories().siteOps.listSiteReports(req.auth.companyId, getProjectScope(req));
    sendSuccess(res, items, "Site reports retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
siteReportsRouter.post("/", requireAnyPermission("site_reports.submit"), validateRequest({ body: reportSchema }), async (req, res, next) => {
  try {
    const body = req.body;
    const project = await assertProjectInScope(req.auth.companyId, body.projectId, req);
    const created = await getRepositories().siteOps.createSiteReport(req.auth.companyId, {
      code: shortCode("SRP"),
      projectId: project.id,
      projectName: project.name,
      reportType: body.reportType,
      date: body.date || todayIsoDate(),
      submittedBy: req.auth.user.name,
      weather: body.weather,
      workersPresent: body.workersPresent,
      workCompleted: body.workCompleted,
      workRemaining: body.workRemaining,
      materialsUsed: body.materialsUsed,
      safetyObservations: body.safetyObservations,
      delaysOrIssues: body.delaysOrIssues,
      inspectionStatus: body.inspectionStatus,
      photoLabels: body.photoLabels
    });
    sendSuccess(res, created, "Site report submitted.", 201);
  } catch (err) {
    next(err);
  }
});
safetyIncidentsRouter.get("/", requireAnyPermission("safety.manage", "site_reports.view"), async (req, res, next) => {
  try {
    const items = await getRepositories().siteOps.listSafetyIncidents(req.auth.companyId, getProjectScope(req));
    sendSuccess(res, items, "Safety incidents retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
safetyIncidentsRouter.post("/", requireAnyPermission("safety.manage", "site_reports.submit"), validateRequest({ body: incidentSchema }), async (req, res, next) => {
  try {
    const body = req.body;
    const project = await assertProjectInScope(req.auth.companyId, body.projectId, req);
    const created = await getRepositories().siteOps.createSafetyIncident(req.auth.companyId, {
      reference: shortCode("HSE"),
      projectId: project.id,
      projectName: project.name,
      type: body.type,
      severity: body.severity,
      description: body.description,
      reportedBy: req.auth.user.name,
      date: body.date || todayIsoDate(),
      correctiveAction: body.correctiveAction,
      status: "open"
    });
    sendSuccess(res, created, "Safety incident recorded.", 201);
  } catch (err) {
    next(err);
  }
});
siteInstructionsRouter.get("/", requireAnyPermission("site_reports.view", "tasks.view"), async (req, res, next) => {
  try {
    const items = await getRepositories().siteOps.listSiteInstructions(req.auth.companyId, getProjectScope(req));
    sendSuccess(res, items, "Site instructions retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
siteInstructionsRouter.post("/", requireAnyPermission("site_reports.submit", "projects.edit"), validateRequest({ body: instructionSchema }), async (req, res, next) => {
  try {
    const body = req.body;
    const project = await assertProjectInScope(req.auth.companyId, body.projectId, req);
    const created = await getRepositories().siteOps.createSiteInstruction(req.auth.companyId, {
      reference: shortCode("SI"),
      projectId: project.id,
      projectName: project.name,
      title: body.title,
      issuedBy: req.auth.user.name,
      assignedTo: body.assignedTo,
      dateIssued: todayIsoDate(),
      dueDate: body.dueDate,
      details: body.details,
      status: "open"
    });
    sendSuccess(res, created, "Site instruction issued.", 201);
  } catch (err) {
    next(err);
  }
});
siteInstructionsRouter.patch("/:id", requireAnyPermission("site_reports.submit", "tasks.manage", "tasks.update_own"), validateRequest({ body: instructionStatusSchema }), async (req, res, next) => {
  try {
    const { status } = req.body;
    const companyId = req.auth.companyId;
    const existing = await getRepositories().siteOps.findSiteInstructionById(companyId, req.params.id);
    if (!existing) {
      throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Site instruction not found." });
    }
    await assertProjectInScope(companyId, existing.projectId, req);
    const updated = await getRepositories().siteOps.updateSiteInstructionStatus(companyId, existing.id, status);
    sendSuccess(res, updated, "Site instruction updated.");
  } catch (err) {
    next(err);
  }
});
equipmentRouter.get("/", requireAnyPermission("equipment.view", "equipment.manage"), async (req, res, next) => {
  try {
    const items = await getRepositories().siteOps.listEquipment(req.auth.companyId);
    sendSuccess(res, items, "Equipment retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
equipmentRouter.post("/", requireAnyPermission("equipment.manage"), validateRequest({ body: equipmentSchema }), async (req, res, next) => {
  try {
    const body = req.body;
    const created = await getRepositories().siteOps.createEquipment(req.auth.companyId, {
      code: body.code || shortCode("EQP"),
      name: body.name,
      category: body.category,
      assignedProject: body.assignedProject,
      operator: body.operator,
      utilizationPercent: body.utilizationPercent,
      nextMaintenance: body.nextMaintenance || todayIsoDate(),
      status: body.status
    });
    sendSuccess(res, created, "Equipment registered.", 201);
  } catch (err) {
    next(err);
  }
});

// server/modules/tasks/tasks.routes.ts
import { Router as Router21 } from "express";
import { z as z20 } from "zod";
var tasksRouter = Router21();
tasksRouter.use(authenticate, requireAccountTypes("company"), requireCompanyTenant);
var createTaskSchema = z20.object({
  projectId: z20.string().trim().min(1).max(120),
  title: z20.string().trim().min(2).max(180),
  description: z20.string().trim().max(2e3).optional().default(""),
  assigneeId: z20.string().trim().max(120).optional(),
  assigneeName: z20.string().trim().max(120).optional(),
  priority: z20.enum(["low", "medium", "high", "critical"]).optional().default("medium"),
  startDate: z20.string().trim().min(4).max(30).optional(),
  dueDate: z20.string().trim().min(4).max(30).optional(),
  attachments: z20.array(z20.string().trim().max(300)).max(20).optional().default([])
});
var statusSchema = z20.object({
  status: z20.enum(["not_started", "in_progress", "under_review", "completed", "delayed", "cancelled"])
});
var commentSchema = z20.object({
  text: z20.string().trim().min(1).max(1500)
});
tasksRouter.get("/", requireAnyPermission("tasks.view", "tasks.manage", "tasks.update_own"), async (req, res, next) => {
  try {
    const pagination = parsePaginationQuery(req.query, ["dueDate", "priority", "status", "title"]);
    const result = await getRepositories().tasks.list(req.auth.companyId, getProjectScope(req), pagination);
    sendSuccess(res, result, "Tasks retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
tasksRouter.post(
  "/",
  requireAnyPermission("tasks.manage"),
  validateRequest({ body: createTaskSchema }),
  async (req, res, next) => {
    try {
      const body = req.body;
      const companyId = req.auth.companyId;
      const project = await assertProjectInScope(companyId, body.projectId, req);
      const created = await getRepositories().tasks.create(companyId, {
        code: shortCode("TSK"),
        projectId: project.id,
        projectName: project.name,
        title: body.title,
        description: body.description,
        assigneeId: body.assigneeId || req.auth.userId,
        assigneeName: body.assigneeName || req.auth.user.name,
        priority: body.priority,
        status: "not_started",
        startDate: body.startDate || todayIsoDate(),
        dueDate: body.dueDate || todayIsoDate(),
        progress: 0,
        attachments: body.attachments
      });
      await recordAuditEvent({
        ...clientAuditContext(req),
        module: "tasks",
        action: "TASK_CREATED",
        targetType: "task",
        targetId: created.id,
        severity: "info",
        metadata: { projectId: project.id, priority: created.priority }
      });
      sendSuccess(res, created, "Task created successfully.", 201);
    } catch (err) {
      next(err);
    }
  }
);
tasksRouter.patch(
  "/:id/status",
  requireAnyPermission("tasks.manage", "tasks.update_own"),
  validateRequest({ body: statusSchema }),
  async (req, res, next) => {
    try {
      const companyId = req.auth.companyId;
      const repos = getRepositories();
      const existing = await repos.tasks.findById(companyId, req.params.id);
      if (!existing) {
        throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Task not found." });
      }
      await assertProjectInScope(companyId, existing.projectId, req);
      if (!req.auth.permissions.has("tasks.manage") && existing.assigneeId !== req.auth.userId) {
        throw new AppError({
          statusCode: 403,
          code: "FORBIDDEN",
          message: "You can only update tasks assigned to you."
        });
      }
      const { status } = req.body;
      const updated = await repos.tasks.updateStatus(companyId, existing.id, status);
      await recordAuditEvent({
        ...clientAuditContext(req),
        module: "tasks",
        action: "TASK_STATUS_UPDATED",
        targetType: "task",
        targetId: existing.id,
        severity: "info",
        metadata: { status }
      });
      sendSuccess(res, updated, "Task status updated successfully.");
    } catch (err) {
      next(err);
    }
  }
);
tasksRouter.post(
  "/:id/comments",
  requireAnyPermission("tasks.view", "tasks.manage", "tasks.update_own"),
  validateRequest({ body: commentSchema }),
  async (req, res, next) => {
    try {
      const companyId = req.auth.companyId;
      const repos = getRepositories();
      const existing = await repos.tasks.findById(companyId, req.params.id);
      if (!existing) {
        throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Task not found." });
      }
      await assertProjectInScope(companyId, existing.projectId, req);
      const { text } = req.body;
      const updated = await repos.tasks.addComment(companyId, existing.id, {
        author: req.auth.user.name,
        role: req.auth.user.title,
        text,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
      sendSuccess(res, updated, "Comment added to task.", 201);
    } catch (err) {
      next(err);
    }
  }
);

// server/modules/workforce/workforce.routes.ts
import { Router as Router22 } from "express";
import { z as z21 } from "zod";
var employeesRouter = Router22();
var leaveRouter = Router22();
var hrRouter = Router22();
employeesRouter.use(authenticate, requireAccountTypes("company"), requireCompanyTenant);
leaveRouter.use(authenticate, requireAccountTypes("company"), requireCompanyTenant);
hrRouter.use(authenticate, requireAccountTypes("company"), requireCompanyTenant);
var inviteEmployeeSchema = z21.object({
  name: z21.string().trim().min(2).max(120),
  email: z21.string().trim().email().max(180).transform((v) => v.toLowerCase()),
  phone: z21.string().trim().max(40).optional().default(""),
  position: z21.string().trim().min(2).max(120),
  department: z21.string().trim().min(1).max(80).default("Operations"),
  roleIds: z21.array(z21.string().trim().min(1)).min(1).max(10).default(["employee"]),
  assignedProjectIds: z21.array(z21.string().trim().min(1)).max(100).optional().default([]),
  shift: z21.string().trim().max(40).optional().default("Day Shift"),
  monthlySalary: z21.number().min(0).max(1e9).optional()
});
var employeeStatusSchema = z21.object({
  status: z21.enum(["active", "on_leave", "invited", "inactive"])
});
var createLeaveSchema = z21.object({
  employeeId: z21.string().trim().max(120).optional(),
  employeeName: z21.string().trim().max(120).optional(),
  department: z21.string().trim().max(80).optional(),
  type: z21.enum(["Annual", "Sick", "Emergency", "Unpaid"]),
  startDate: z21.string().trim().min(4).max(30),
  endDate: z21.string().trim().min(4).max(30),
  days: z21.number().int().positive().max(365),
  reason: z21.string().trim().min(2).max(1e3)
});
var leaveDecisionSchema = z21.object({
  status: z21.enum(["approved", "rejected"])
});
var candidateSchema = z21.object({
  name: z21.string().trim().min(2).max(120),
  roleApplied: z21.string().trim().min(2).max(120),
  department: z21.string().trim().min(1).max(80).default("Operations"),
  experienceYears: z21.number().min(0).max(60).default(0),
  email: z21.string().trim().email().max(180).transform((v) => v.toLowerCase())
});
var candidateStageSchema = z21.object({
  stage: z21.enum(["applied", "screening", "interview", "offer", "hired"])
});
var payrollStatusSchema = z21.object({
  status: z21.enum(["draft", "hr_prepared", "finance_approved", "paid"])
});
employeesRouter.get("/", requireAnyPermission("workforce.view", "workforce.manage"), async (req, res, next) => {
  try {
    const items = await getRepositories().workforce.listEmployees(req.auth.companyId);
    sendSuccess(res, items, "Employees retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
employeesRouter.post(
  "/invite",
  requireAnyPermission("workforce.manage"),
  validateRequest({ body: inviteEmployeeSchema }),
  async (req, res, next) => {
    try {
      const body = req.body;
      const companyId = req.auth.companyId;
      const repos = getRepositories();
      const existing = await repos.users.findByEmail(body.email);
      if (existing) {
        throw new AppError({ statusCode: 409, code: "CONFLICT", message: "A user with this email already exists." });
      }
      const targetRoles = await repos.roles.findByIds(companyId, body.roleIds);
      for (const r of targetRoles) {
        const excess = r.permissions.filter((p) => !req.auth.permissions.has(p));
        if (excess.length > 0) {
          throw new AppError({
            statusCode: 403,
            code: "FORBIDDEN",
            message: `Cannot invite user with elevated role "${r.name}".`
          });
        }
      }
      const placeholderPasswordHash = await hashPassword(generateOpaqueToken(24));
      const activationTokenHash = hashToken(generateOpaqueToken(32));
      const employee = await getUnitOfWork().withTransaction(async (tx) => {
        const createdUser = await tx.users.create({
          name: body.name,
          email: body.email,
          phone: body.phone,
          passwordHash: placeholderPasswordHash,
          title: body.position,
          accountType: "company",
          department: body.department,
          companyId,
          roleIds: body.roleIds,
          assignedProjectIds: body.assignedProjectIds,
          avatarInitials: computeInitials(body.name),
          status: "invited",
          emailVerified: false
        });
        await tx.actionTokens.create({
          userId: createdUser.id,
          purpose: "account_activate",
          tokenHash: activationTokenHash,
          expiresAt: new Date(Date.now() + 72 * 60 * 60 * 1e3).toISOString()
        });
        const createdEmployee = await tx.workforce.createEmployee(companyId, {
          employeeCode: shortCode("EMP"),
          name: body.name,
          email: body.email,
          phone: body.phone,
          position: body.position,
          department: body.department,
          roleIds: body.roleIds,
          assignedProjectIds: body.assignedProjectIds,
          status: "invited",
          attendanceRate: 100,
          shift: body.shift,
          joinDate: todayIsoDate(),
          documents: [],
          monthlySalary: body.monthlySalary
        });
        await tx.audit.record({
          ...clientAuditContext(req),
          module: "workforce",
          action: "EMPLOYEE_INVITED",
          targetType: "employee",
          targetId: createdEmployee.id,
          severity: "info",
          metadata: { email: body.email, roles: body.roleIds }
        });
        return createdEmployee;
      });
      sendSuccess(res, employee, "Employee invitation created and queued.", 201);
    } catch (err) {
      next(err);
    }
  }
);
employeesRouter.patch(
  "/:id/status",
  requireAnyPermission("workforce.manage"),
  validateRequest({ body: employeeStatusSchema }),
  async (req, res, next) => {
    try {
      const { status } = req.body;
      const updated = await getRepositories().workforce.updateEmployeeStatus(req.auth.companyId, req.params.id, status);
      if (!updated) {
        throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Employee not found." });
      }
      await recordAuditEvent({
        ...clientAuditContext(req),
        module: "workforce",
        action: "EMPLOYEE_STATUS_UPDATED",
        targetType: "employee",
        targetId: updated.id,
        severity: "warning",
        metadata: { status }
      });
      sendSuccess(res, updated, "Employee status updated.");
    } catch (err) {
      next(err);
    }
  }
);
leaveRouter.get("/", requireAnyPermission("workforce.view", "workforce.approve_leave", "tasks.update_own"), async (req, res, next) => {
  try {
    const items = await getRepositories().workforce.listLeaveRequests(req.auth.companyId);
    sendSuccess(res, items, "Leave requests retrieved successfully.");
  } catch (err) {
    next(err);
  }
});
leaveRouter.post("/", validateRequest({ body: createLeaveSchema }), async (req, res, next) => {
  try {
    const body = req.body;
    const companyId = req.auth.companyId;
    const created = await getRepositories().workforce.createLeaveRequest(companyId, {
      employeeId: body.employeeId || req.auth.userId,
      employeeName: body.employeeName || req.auth.user.name,
      department: body.department || req.auth.user.department,
      type: body.type,
      startDate: body.startDate,
      endDate: body.endDate,
      days: body.days,
      reason: body.reason,
      status: "pending"
    });
    sendSuccess(res, created, "Leave request submitted.", 201);
  } catch (err) {
    next(err);
  }
});
leaveRouter.post(
  "/:id/decision",
  requireAnyPermission("workforce.approve_leave"),
  validateRequest({ body: leaveDecisionSchema }),
  async (req, res, next) => {
    try {
      const { status } = req.body;
      const updated = await getRepositories().workforce.updateLeaveStatus(req.auth.companyId, req.params.id, status);
      if (!updated) {
        throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Leave request not found." });
      }
      sendSuccess(res, updated, `Leave request ${status}.`);
    } catch (err) {
      next(err);
    }
  }
);
hrRouter.get("/recruitment", requireAnyPermission("hr.recruitment", "workforce.view"), async (req, res, next) => {
  try {
    const items = await getRepositories().workforce.listCandidates(req.auth.companyId);
    sendSuccess(res, items, "Recruitment candidates retrieved.");
  } catch (err) {
    next(err);
  }
});
hrRouter.post(
  "/recruitment",
  requireAnyPermission("hr.recruitment"),
  validateRequest({ body: candidateSchema }),
  async (req, res, next) => {
    try {
      const body = req.body;
      const created = await getRepositories().workforce.createCandidate(req.auth.companyId, {
        name: body.name,
        roleApplied: body.roleApplied,
        department: body.department,
        stage: "applied",
        experienceYears: body.experienceYears,
        email: body.email,
        submittedDate: todayIsoDate()
      });
      sendSuccess(res, created, "Candidate added to recruitment pipeline.", 201);
    } catch (err) {
      next(err);
    }
  }
);
hrRouter.patch(
  "/recruitment/:id",
  requireAnyPermission("hr.recruitment"),
  validateRequest({ body: candidateStageSchema }),
  async (req, res, next) => {
    try {
      const { stage } = req.body;
      const updated = await getRepositories().workforce.updateCandidateStage(req.auth.companyId, req.params.id, stage);
      if (!updated) {
        throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Candidate not found." });
      }
      sendSuccess(res, updated, "Candidate stage updated.");
    } catch (err) {
      next(err);
    }
  }
);
hrRouter.get("/performance", requireAnyPermission("hr.performance", "workforce.view"), async (req, res, next) => {
  try {
    const items = await getRepositories().workforce.listPerformanceReviews(req.auth.companyId);
    sendSuccess(res, items, "Performance reviews retrieved.");
  } catch (err) {
    next(err);
  }
});
hrRouter.get("/training", requireAnyPermission("hr.performance", "workforce.view"), async (req, res, next) => {
  try {
    const items = await getRepositories().workforce.listTrainingRecords(req.auth.companyId);
    sendSuccess(res, items, "Training records retrieved.");
  } catch (err) {
    next(err);
  }
});
hrRouter.get("/payroll", requireAnyPermission("hr.payroll", "finance.payroll"), async (req, res, next) => {
  try {
    const items = await getRepositories().workforce.listPayrollRecords(req.auth.companyId);
    sendSuccess(res, items, "Payroll records retrieved.");
  } catch (err) {
    next(err);
  }
});
hrRouter.patch(
  "/payroll/:id",
  requireAnyPermission("hr.payroll", "finance.payroll"),
  validateRequest({ body: payrollStatusSchema }),
  async (req, res, next) => {
    try {
      const { status } = req.body;
      if ((status === "finance_approved" || status === "paid") && !req.auth.permissions.has("finance.payroll")) {
        throw new AppError({
          statusCode: 403,
          code: "FORBIDDEN",
          message: "Finance payroll permission is required to approve or mark payroll as paid."
        });
      }
      const updated = await getRepositories().workforce.updatePayrollStatus(req.auth.companyId, req.params.id, status);
      if (!updated) {
        throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Payroll record not found." });
      }
      await recordAuditEvent({
        ...clientAuditContext(req),
        module: "hr",
        action: "PAYROLL_STATUS_UPDATED",
        targetType: "payroll",
        targetId: updated.id,
        severity: "warning",
        metadata: { status }
      });
      sendSuccess(res, updated, "Payroll status updated.");
    } catch (err) {
      next(err);
    }
  }
);

// server/modules/workspace/workspace.routes.ts
import { Router as Router23 } from "express";
var workspaceRouter = Router23();
workspaceRouter.use(authenticate);
workspaceRouter.get("/bootstrap", async (req, res, next) => {
  try {
    const auth = req.auth;
    const repos = getRepositories();
    const snapshot = {
      roles: auth.roles,
      notifications: await repos.notifications.list(auth.companyId, auth.userId),
      aiMessages: auth.permissions.has("ai.use") ? await repos.ai.listMessages(auth.companyId, auth.userId) : []
    };
    if (auth.accountType === "company" && auth.companyId) {
      const companyId = auth.companyId;
      const scope = getProjectScope(req);
      const perms = auth.permissions;
      snapshot.company = await repos.companies.findById(companyId);
      snapshot.roles = await repos.roles.listForCompany(companyId);
      if (perms.has("settings.roles") || perms.has("workforce.view")) {
        snapshot.users = (await repos.users.listByCompany(companyId)).map(sanitizeUserAccount);
      }
      if (perms.has("projects.view")) {
        snapshot.projects = (await repos.projects.list(companyId, scope, { page: 1, pageSize: 100, sortBy: "name", sortOrder: "asc" })).items;
      }
      if (perms.has("tasks.view") || perms.has("tasks.manage") || perms.has("tasks.update_own")) {
        snapshot.tasks = (await repos.tasks.list(companyId, scope, { page: 1, pageSize: 100, sortBy: "dueDate", sortOrder: "asc" })).items;
      }
      if (perms.has("finance.view")) {
        snapshot.expenses = (await repos.finance.listExpenses(companyId, scope)).items;
        snapshot.invoices = (await repos.finance.listInvoices(companyId, scope)).items;
        snapshot.bankAccounts = await repos.finance.listBankAccounts(companyId);
        snapshot.cashFlowSeries = await repos.finance.getCashFlowSeries(companyId);
      }
      if (perms.has("materials.manage_stock") || perms.has("warehouse.manage")) {
        snapshot.materials = await repos.inventory.listMaterials(companyId);
        snapshot.stockMovements = await repos.inventory.listMovements(companyId);
        snapshot.warehouses = await repos.inventory.listWarehouses(companyId);
        snapshot.damagedMaterials = await repos.inventory.listDamaged(companyId);
      }
      if (perms.has("procurement.view") || perms.has("procurement.request_material")) {
        snapshot.materialRequests = await repos.procurement.listRequests(companyId, scope);
        snapshot.quotations = await repos.procurement.listQuotations(companyId);
        snapshot.purchaseOrders = await repos.procurement.listPurchaseOrders(companyId, scope);
      }
      if (perms.has("suppliers.view") || perms.has("procurement.view")) {
        snapshot.suppliers = await repos.procurement.listSuppliers();
      }
      if (perms.has("workforce.view") || perms.has("workforce.manage")) {
        snapshot.employees = await repos.workforce.listEmployees(companyId);
        snapshot.leaveRequests = await repos.workforce.listLeaveRequests(companyId);
        snapshot.performanceReviews = await repos.workforce.listPerformanceReviews(companyId);
        snapshot.trainingRecords = await repos.workforce.listTrainingRecords(companyId);
      }
      if (perms.has("hr.recruitment")) {
        snapshot.recruitment = await repos.workforce.listCandidates(companyId);
      }
      if (perms.has("hr.payroll") || perms.has("finance.payroll")) {
        snapshot.payrollRecords = await repos.workforce.listPayrollRecords(companyId);
      }
      if (perms.has("site_reports.view") || perms.has("site_reports.submit")) {
        snapshot.siteReports = await repos.siteOps.listSiteReports(companyId, scope);
        snapshot.siteInstructions = await repos.siteOps.listSiteInstructions(companyId, scope);
      }
      if (perms.has("safety.manage") || perms.has("site_reports.view")) {
        snapshot.safetyIncidents = await repos.siteOps.listSafetyIncidents(companyId, scope);
      }
      if (perms.has("equipment.view") || perms.has("equipment.manage")) {
        snapshot.equipment = await repos.siteOps.listEquipment(companyId);
      }
      if (perms.has("qs.view") || perms.has("qs.manage_boq")) {
        snapshot.boqItems = await repos.qs.listBoqItems(companyId, scope);
        snapshot.measurements = await repos.qs.listMeasurements(companyId, scope);
        snapshot.rateAnalysis = await repos.qs.listRateAnalysis(companyId);
        snapshot.valuations = await repos.qs.listValuations(companyId, scope);
        snapshot.variations = await repos.qs.listVariations(companyId, scope);
      }
      if (perms.has("risk.view") || perms.has("risk.manage")) {
        snapshot.risks = await repos.governance.listRisks(companyId, scope);
      }
      if (perms.has("contracts.view") || perms.has("contracts.manage")) {
        snapshot.contracts = await repos.governance.listContracts(companyId);
      }
      if (perms.has("audit.view")) {
        snapshot.auditLogs = (await repos.audit.list(companyId, { page: 1, pageSize: 100, sortBy: "timestamp", sortOrder: "desc" })).items;
      }
      if (perms.has("documents.view") || perms.has("documents.upload")) {
        snapshot.documents = await repos.documents.list(companyId, scope);
      }
      if (perms.has("approvals.view") || perms.has("approvals.decide")) {
        snapshot.approvals = await repos.approvals.list(companyId, scope);
      }
      if (perms.has("communication.view")) {
        snapshot.threads = await repos.communication.listThreads(companyId);
      }
      if (perms.has("subscription.manage")) {
        snapshot.subscription = await repos.companies.getSubscription(companyId);
      }
    } else if (auth.accountType === "professional") {
      snapshot.engineeringEstimates = await repos.professional.listEstimates(auth.userId);
      snapshot.engineerInvitations = await repos.professional.listInvitations(auth.userId);
    } else if (auth.accountType === "supplier") {
      const own = await repos.procurement.findSupplierByUserId(auth.userId);
      snapshot.suppliers = own ? [own] : [];
    }
    sendSuccess(res, snapshot, "Workspace bootstrap loaded.");
  } catch (err) {
    next(err);
  }
});

// server/app.ts
function createApiApp(options) {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(requestIdMiddleware);
  app.use(
    helmet({
      contentSecurityPolicy: false,
      frameguard: false,
      crossOriginEmbedderPolicy: false
    })
  );
  const corsMiddleware = cors(buildCorsOptions());
  app.use("/api/v1", corsMiddleware);
  app.use("/api/v1", express.json({ limit: "1mb" }));
  app.use("/api/v1", express.urlencoded({ extended: false, limit: "1mb" }));
  app.use("/api/v1", generalApiLimiter);
  app.get("/api/v1/health", async (_req, res, next) => {
    try {
      const db = await getDatabaseAdapter().healthCheck();
      sendSuccess(
        res,
        {
          service: "CONSTRUXA Central API",
          apiVersion: "v1",
          status: db.connected ? "ready" : "degraded_database_not_connected",
          database: {
            adapter: getDatabaseAdapter().name,
            connected: db.connected,
            details: db.details
          },
          ai: {
            provider: getAiProvider().name,
            configured: getAiProvider().isConfigured
          },
          auth: {
            jwtSecretConfigured: envConfig.jwtSecretFromEnv,
            refreshCookieSecure: envConfig.cookieSecure
          }
        },
        db.connected ? "API is healthy and connected." : "API foundation is running. Database adapter is not connected yet."
      );
    } catch (err) {
      next(err);
    }
  });
  app.use("/api/v1/auth", authRouter);
  app.use("/api/v1/leads", leadsRouter);
  app.use("/api/v1/onboarding", onboardingRouter);
  app.use("/api/v1/company", companyRouter);
  app.use("/api/v1/roles", rolesRouter);
  app.use("/api/v1/projects", projectsRouter);
  app.use("/api/v1/tasks", tasksRouter);
  app.use("/api/v1/finance", financeRouter);
  app.use("/api/v1/procurement", procurementRouter);
  app.use("/api/v1/suppliers", suppliersRouter);
  app.use("/api/v1/inventory", inventoryRouter);
  app.use("/api/v1/employees", employeesRouter);
  app.use("/api/v1/leave", leaveRouter);
  app.use("/api/v1/hr", hrRouter);
  app.use("/api/v1/site-reports", siteReportsRouter);
  app.use("/api/v1/safety-incidents", safetyIncidentsRouter);
  app.use("/api/v1/site-instructions", siteInstructionsRouter);
  app.use("/api/v1/equipment", equipmentRouter);
  app.use("/api/v1/qs", qsRouter);
  app.use("/api/v1/risks", risksRouter);
  app.use("/api/v1/contracts", contractsRouter);
  app.use("/api/v1/audit-logs", auditLogsRouter);
  app.use("/api/v1/documents", documentsRouter);
  app.use("/api/v1/messages", communicationRouter);
  app.use("/api/v1/notifications", notificationsRouter);
  app.use("/api/v1/approvals", approvalsRouter);
  app.use("/api/v1/reports", reportsRouter);
  app.use("/api/v1/ai", aiRouter);
  app.use("/api/v1/professional", professionalRouter);
  app.use("/api/v1/billing", billingRouter);
  app.use("/api/v1/workspace", workspaceRouter);
  if (options?.mountExtraRoutes) {
    options.mountExtraRoutes(app);
  }
  app.use("/api/v1", notFoundApiHandler);
  app.use("/api/v1", errorHandler);
  return app;
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
async function bootstrap() {
  const app = createApiApp();
  if (!envConfig.jwtSecretFromEnv) {
    logger.warn("JWT_ACCESS_SECRET is not set \u2014 using an ephemeral in-memory signing key for development.");
  }
  if (!getDatabaseAdapter().isConnected) {
    logger.warn("No PostgreSQL DatabaseAdapter registered \u2014 data-dependent /api/v1 endpoints will return 503 DATABASE_NOT_CONNECTED.");
  }
  if (envConfig.isProduction) {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express2.static(distDir));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api/v1")) return next();
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  }
  app.listen(envConfig.port, "0.0.0.0", () => {
    logger.info("CONSTRUXA server started", {
      port: envConfig.port,
      env: envConfig.nodeEnv,
      apiPrefix: "/api/v1",
      databaseConnected: getDatabaseAdapter().isConnected
    });
  });
}
bootstrap().catch((err) => {
  logger.error("Fatal server bootstrap error", {
    errorMessage: err instanceof Error ? err.message : String(err)
  });
  process.exit(1);
});
