import { ENV } from '../constants/env';
import { SecureStorage } from './secure-store';

const TOKEN_KEY = 'kanoondeck_auth_token';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public data?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const isOfflineOrNetworkError = (error: unknown): boolean => {
  if (error instanceof ApiError) {
    return error.status >= 500 || error.status === 408;
  }
  return true;
};

export interface PageMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface Paginated<T> {
  data: T[];
  meta: PageMeta;
}

export function paginateItems<T>(items: T[], page = 1, limit = 50): Paginated<T> {
  return {
    data: items.slice((page - 1) * limit, page * limit),
    meta: {
      total: items.length,
      page,
      limit,
      totalPages: Math.ceil(items.length / limit) || 1,
    },
  };
}

interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  timestamp?: string;
}

/**
 * The KanoonDeck API wraps every successful response in a
 * `{ success, data, timestamp }` envelope (TransformInterceptor).
 * Domain entities never contain both `success` and `data` keys, so this
 * check is a safe discriminator for the transport envelope.
 */
const isApiEnvelope = (value: unknown): value is ApiEnvelope<unknown> =>
  typeof value === 'object' &&
  value !== null &&
  'success' in value &&
  'data' in value &&
  typeof (value as ApiEnvelope<unknown>).success === 'boolean';

function unwrapEnvelope<T>(payload: unknown): T {
  return isApiEnvelope(payload) ? (payload.data as T) : (payload as T);
}

interface RequestOptions extends RequestInit {
  params?: Record<string, string | number | boolean | undefined>;
  timeoutMs?: number;
}

export function buildApiUrl(
  endpoint: string,
  params?: Record<string, string | number | boolean | undefined>,
): string {
  let url = `${ENV.apiUrl}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  if (params) {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined) {
        searchParams.append(key, String(value));
      }
    });
    const queryString = searchParams.toString();
    if (queryString) {
      url += `?${queryString}`;
    }
  }

  return url;
}

async function request<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const { params, headers, body, timeoutMs = 6000, ...customConfig } = options;

  const url = buildApiUrl(endpoint, params);
  const token = await SecureStorage.getItem(TOKEN_KEY);
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;

  const defaultHeaders: Record<string, string> = isFormData
    ? {}
    : { 'Content-Type': 'application/json' };

  if (token) {
    defaultHeaders['Authorization'] = `Bearer ${token}`;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer =
    controller && timeoutMs > 0
      ? setTimeout(() => controller.abort(), timeoutMs)
      : null;

  let response: Response;
  try {
    response = await fetch(url, {
      ...customConfig,
      body,
      signal: customConfig.signal ?? controller?.signal,
      headers: {
        ...defaultHeaders,
        ...headers,
      },
    });
  } finally {
    if (timer) clearTimeout(timer);
  }

  if (!response.ok) {
    let errorData: unknown;
    try {
      errorData = await response.json();
    } catch {
      errorData = await response.text();
    }
    const message =
      typeof errorData === 'object' && errorData !== null && 'message' in errorData
        ? String((errorData as { message: unknown }).message)
        : `Request failed with status ${response.status}`;
    throw new ApiError(response.status, message, errorData);
  }

  if (response.status === 204) {
    return {} as T;
  }

  const payload = (await response.json()) as unknown;
  return unwrapEnvelope<T>(payload);
}

export const apiClient = {
  get: <T>(endpoint: string, options?: RequestOptions) =>
    request<T>(endpoint, { method: 'GET', ...options }),

  post: <T>(endpoint: string, body?: unknown, options?: RequestOptions) =>
    request<T>(endpoint, {
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
      ...options,
    }),

  postForm: <T>(endpoint: string, formData: FormData, options?: RequestOptions) =>
    request<T>(endpoint, {
      method: 'POST',
      body: formData,
      ...options,
    }),

  put: <T>(endpoint: string, body?: unknown, options?: RequestOptions) =>
    request<T>(endpoint, {
      method: 'PUT',
      body: body ? JSON.stringify(body) : undefined,
      ...options,
    }),

  patch: <T>(endpoint: string, body?: unknown, options?: RequestOptions) =>
    request<T>(endpoint, {
      method: 'PATCH',
      body: body ? JSON.stringify(body) : undefined,
      ...options,
    }),

  delete: <T>(endpoint: string, options?: RequestOptions) =>
    request<T>(endpoint, { method: 'DELETE', ...options }),
};
