/**
 * CONSTRUXA Production HTTP Client (Canonical /api/v1)
 *
 * Security invariants:
 * - Access tokens are stored strictly in JS memory — NEVER in localStorage or sessionStorage.
 * - Refresh tokens are managed exclusively by server-set HttpOnly cookies scoped to /api/v1/auth.
 * - Zero hardcoded secrets or API keys. Base URL defaults to same-origin /api/v1 when VITE_API_BASE_URL is unset.
 * - Transparently unwraps the standard { success, message, data, meta } API envelope.
 * - Surfaces explicit status categories so UI components render honest unavailable/error/401/403 states.
 */

export type ApiResultStatus =
  | 'ok'
  | 'unavailable'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'validation_error'
  | 'network_error'
  | 'error';

export interface ApiResult<T> {
  ok: boolean;
  status: ApiResultStatus;
  httpStatus?: number;
  data?: T;
  meta?: Record<string, unknown>;
  errorCode?: string;
  message: string;
  endpoint: string;
  fieldErrors?: Record<string, string>;
}

export interface ListQueryParams {
  page?: number;
  pageSize?: number;
  search?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  filters?: Record<string, string | number | boolean | undefined>;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') || '';
const API_BASE_URL = RAW_API_BASE.replace(/\/api\/v1$/, '');
export const API_PREFIX = '/api/v1';

let inMemoryAccessToken: string | null = null;
let onUnauthorizedHandler: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function isApiConfigured(): boolean {
  return true;
}

export function getApiBaseUrl(): string {
  return `${API_BASE_URL}${API_PREFIX}`;
}

export function registerUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorizedHandler = handler;
}

function normalizeV1Path(path: string): string {
  if (path.startsWith('/api/v1/')) return path;
  if (path === '/api/v1') return path;
  if (path.startsWith('/api/')) return `/api/v1/${path.slice('/api/'.length)}`;
  if (path.startsWith('/')) return `/api/v1${path}`;
  return `/api/v1/${path}`;
}

export function buildQueryString(params?: ListQueryParams): string {
  if (!params) return '';
  const sp = new URLSearchParams();
  if (params.page !== undefined) sp.set('page', String(params.page));
  if (params.pageSize !== undefined) sp.set('pageSize', String(params.pageSize));
  if (params.search?.trim()) sp.set('search', params.search.trim());
  if (params.sortBy) sp.set('sortBy', params.sortBy);
  if (params.sortOrder) sp.set('sortOrder', params.sortOrder);
  if (params.filters) {
    Object.entries(params.filters).forEach(([key, val]) => {
      if (val !== undefined && val !== '') {
        sp.set(key, String(val));
      }
    });
  }
  const str = sp.toString();
  return str ? `?${str}` : '';
}

interface EnvelopePayload {
  success?: boolean;
  message?: string;
  data?: unknown;
  meta?: Record<string, unknown>;
  error?: {
    code?: string;
    details?: unknown;
    fieldErrors?: Record<string, string>;
  };
  fieldErrors?: Record<string, string>;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: ListQueryParams;
  timeoutMs?: number;
  skipAuthCallback?: boolean;
  signal?: AbortSignal;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<ApiResult<T>> {
  const method = options.method || 'GET';
  const v1Path = normalizeV1Path(path);
  const qs = buildQueryString(options.query);
  const fullPath = `${v1Path}${qs}`;
  const endpoint = `${method} ${v1Path}`;

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);

  if (options.signal) {
    options.signal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'CONSTRUXA-Web',
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (inMemoryAccessToken) {
    headers.Authorization = `Bearer ${inMemoryAccessToken}`;
  }

  try {
    const response = await fetch(`${API_BASE_URL}${fullPath}`, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      credentials: 'include',
      signal: controller.signal,
    });

    window.clearTimeout(timeout);

    if (response.status === 204) {
      return { ok: true, status: 'ok', httpStatus: 204, message: 'Completed', endpoint };
    }

    const payload = await safeJson(response);
    const isEnvelope = Boolean(payload && typeof payload === 'object' && 'success' in payload);
    const message = payload?.message || response.statusText || 'Request failed';
    const errorCode = payload?.error?.code;
    const fieldErrors = payload?.error?.fieldErrors ?? payload?.fieldErrors;

    if (response.status === 401) {
      if (!options.skipAuthCallback && onUnauthorizedHandler) {
        onUnauthorizedHandler();
      }
      return {
        ok: false,
        status: 'unauthorized',
        httpStatus: 401,
        errorCode,
        message: message || 'Your session has expired or credentials are invalid. Please sign in again.',
        endpoint,
      };
    }

    if (response.status === 403) {
      return {
        ok: false,
        status: 'forbidden',
        httpStatus: 403,
        errorCode,
        message: message || 'You do not have permission to perform this action.',
        endpoint,
      };
    }

    if (response.status === 404) {
      return {
        ok: false,
        status: 'not_found',
        httpStatus: 404,
        errorCode,
        message: message || `Requested endpoint or record was not found (${endpoint}).`,
        endpoint,
      };
    }

    if (response.status === 503 || response.status === 502 || response.status === 504 || response.status === 501) {
      return {
        ok: false,
        status: 'unavailable',
        httpStatus: response.status,
        errorCode,
        message: message || 'Service temporarily unavailable. Please try again shortly.',
        endpoint,
      };
    }

    if (response.status === 422 || response.status === 400) {
      return {
        ok: false,
        status: 'validation_error',
        httpStatus: response.status,
        errorCode,
        message: message || 'Please check the highlighted fields and try again.',
        fieldErrors,
        endpoint,
      };
    }

    if (!response.ok || (isEnvelope && payload?.success === false)) {
      return {
        ok: false,
        status: 'error',
        httpStatus: response.status,
        errorCode,
        message: message || `Request failed with status ${response.status}.`,
        fieldErrors,
        endpoint,
      };
    }

    const unwrappedData = isEnvelope ? (payload?.data as T) : (payload as T);
    return {
      ok: true,
      status: 'ok',
      httpStatus: response.status,
      data: unwrappedData,
      meta: isEnvelope ? payload?.meta : undefined,
      message: isEnvelope ? payload?.message || 'OK' : 'OK',
      endpoint,
    };
  } catch (err) {
    window.clearTimeout(timeout);
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    return {
      ok: false,
      status: 'network_error',
      message: isAbort
        ? `Request timed out while contacting ${endpoint}.`
        : `Unable to reach the backend service (${endpoint}). Check your connection and server availability.`,
      endpoint,
    };
  }
}

async function safeJson(res: Response): Promise<EnvelopePayload | null> {
  try {
    return (await res.json()) as EnvelopePayload;
  } catch {
    return null;
  }
}
