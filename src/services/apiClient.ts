/**
 * CONSTRUXA Production HTTP Client (Backend-Ready)
 *
 * Security invariants:
 * - Access tokens are stored strictly in JS memory — NEVER in localStorage or sessionStorage.
 * - Zero hardcoded secrets or API keys. Base URL is read from optional VITE_API_BASE_URL.
 * - Never fabricates success responses when the backend is unconfigured or unreachable.
 * - Surfaces explicit status categories so UI components can render honest loading/unavailable/error/401/403 states.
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

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') || '';

let inMemoryAccessToken: string | null = null;
let onUnauthorizedHandler: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function isApiConfigured(): boolean {
  return Boolean(API_BASE_URL);
}

export function getApiBaseUrl(): string {
  return API_BASE_URL;
}

export function registerUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorizedHandler = handler;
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
  const qs = buildQueryString(options.query);
  const fullPath = `${path}${qs}`;
  const endpoint = `${method} ${path}`;

  if (!API_BASE_URL) {
    return {
      ok: false,
      status: 'unavailable',
      message: `Backend API is not connected (${endpoint}). Configure VITE_API_BASE_URL to enable live data and mutations.`,
      endpoint,
    };
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);

  if (options.signal) {
    options.signal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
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

    if (response.status === 401) {
      if (!options.skipAuthCallback && onUnauthorizedHandler) {
        onUnauthorizedHandler();
      }
      const payload = await safeJson(response);
      return {
        ok: false,
        status: 'unauthorized',
        httpStatus: 401,
        message: payload?.message || 'Your session has expired or credentials are invalid. Please sign in again.',
        endpoint,
      };
    }

    if (response.status === 403) {
      const payload = await safeJson(response);
      return {
        ok: false,
        status: 'forbidden',
        httpStatus: 403,
        message: payload?.message || 'You do not have permission to perform this action.',
        endpoint,
      };
    }

    if (response.status === 404) {
      return {
        ok: false,
        status: 'not_found',
        httpStatus: 404,
        message: `Requested endpoint or record was not found (${endpoint}).`,
        endpoint,
      };
    }

    if (response.status === 503 || response.status === 502 || response.status === 504) {
      return {
        ok: false,
        status: 'unavailable',
        httpStatus: response.status,
        message: 'Service temporarily unavailable. Please try again shortly.',
        endpoint,
      };
    }

    if (response.status === 422 || response.status === 400) {
      const payload = await safeJson(response);
      return {
        ok: false,
        status: 'validation_error',
        httpStatus: response.status,
        message: payload?.message || 'Please check the highlighted fields and try again.',
        fieldErrors: payload?.fieldErrors,
        endpoint,
      };
    }

    if (!response.ok) {
      const payload = await safeJson(response);
      return {
        ok: false,
        status: 'error',
        httpStatus: response.status,
        message: payload?.message || `Request failed with status ${response.status}.`,
        endpoint,
      };
    }

    if (response.status === 204) {
      return { ok: true, status: 'ok', httpStatus: 204, message: 'Completed', endpoint };
    }

    const data = (await response.json()) as T;
    return { ok: true, status: 'ok', httpStatus: response.status, data, message: 'OK', endpoint };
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

async function safeJson(res: Response): Promise<{ message?: string; fieldErrors?: Record<string, string> } | null> {
  try {
    return (await res.json()) as { message?: string; fieldErrors?: Record<string, string> };
  } catch {
    return null;
  }
}
