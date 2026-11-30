import { AppError, toAppError } from '../lib/errors.ts';
import { generateRequestId, logEvent } from '../lib/logger.ts';
import type { AppErrorCategory } from '../types/domain.ts';
import { createMockFetch } from './mockHandlers.ts';

export type ApiTransportMode = 'live' | 'mock';

export interface HttpRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  headers?: Record<string, string>;
  query?: Record<string, string | number | boolean | undefined | null>;
  body?: unknown;
  rawBody?: string;
  timeoutMs?: number;
  maxRetries?: number;
  idempotencyKey?: string;
  cache?: RequestCache;
  skipAuth?: boolean;
  throwOnHttpError?: boolean;
}

export interface HttpResponseEnvelope<T> {
  status: number;
  latencyMs: number;
  transportMode: ApiTransportMode;
  requestId: string;
  url: string;
  data: T;
}

export interface ApiErrorContext {
  error: AppError;
  status?: number;
  method: string;
  path: string;
  url: string;
  transportMode: ApiTransportMode;
  requestId: string;
  rawPayload?: unknown;
}

export type ApiErrorHandler = (context: ApiErrorContext) => void;
export type AuthTokenProvider = () => string | null | undefined | Promise<string | null | undefined>;

export interface ApiClientConfig {
  baseUrl?: string;
  mode?: ApiTransportMode;
  defaultHeaders?: Record<string, string>;
  timeoutMs?: number;
  liveFetch?: typeof fetch;
  mockFetch?: typeof fetch;
  getAuthToken?: AuthTokenProvider;
  onError?: ApiErrorHandler;
}

const globalErrorListeners = new Set<ApiErrorHandler>();

/**
 * Subscribe a global listener to normalized API errors emitted by any FetchApiClient instance.
 */
export function subscribeToApiErrors(handler: ApiErrorHandler): () => void {
  globalErrorListeners.add(handler);
  return () => {
    globalErrorListeners.delete(handler);
  };
}

export function clearApiErrorListeners(): void {
  globalErrorListeners.clear();
}

function notifyGlobalErrorListeners(context: ApiErrorContext): void {
  for (const listener of globalErrorListeners) {
    try {
      listener(context);
    } catch {
      // Never allow an observer failure to mask the underlying API error
    }
  }
}

/**
 * Resolves and validates the API base URL from explicit override, Vite env (VITE_API_BASE_URL),
 * or Node process env, falling back to '' (same-origin relative URLs).
 */
export function resolveApiBaseUrl(overrideBaseUrl?: string): string {
  const isExplicitOverride = overrideBaseUrl !== undefined;
  const viteEnv =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env as Record<string, string | undefined>)
      : undefined;
  const nodeEnv =
    typeof process !== 'undefined' && process.env ? process.env : undefined;

  const rawCandidate = isExplicitOverride
    ? overrideBaseUrl
    : (viteEnv?.VITE_API_BASE_URL ?? nodeEnv?.VITE_API_BASE_URL ?? '');

  const trimmed = String(rawCandidate ?? '').trim();
  if (!trimmed) {
    return '';
  }

  // Allow relative base prefixes such as "/backend" (prevent protocol-relative "//")
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed.replace(/\/+$/, '');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    if (!isExplicitOverride) {
      return '';
    }
    throw new AppError({
      category: 'VALIDATION',
      code: 'API_INVALID_BASE_URL',
      userMessage: 'Konfigurasi base URL API tidak valid.',
      technicalDetail: `Invalid API base URL: "${trimmed}"`,
    });
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    if (!isExplicitOverride) {
      return '';
    }
    throw new AppError({
      category: 'VALIDATION',
      code: 'API_UNSAFE_BASE_URL_PROTOCOL',
      userMessage: 'Protokol base URL API harus http atau https.',
      technicalDetail: `Disallowed API base URL protocol: "${parsed.protocol}"`,
    });
  }

  return trimmed.replace(/\/+$/, '');
}

function mapHttpStatusToCategory(status: number): AppErrorCategory {
  if (status === 401) return 'AUTHENTICATION';
  if (status === 403) return 'AUTHORIZATION';
  if (status === 400 || status === 409 || status === 422) return 'VALIDATION';
  return 'API';
}

function mapHttpStatusToUserMessage(status: number, fallbackMessage?: string): string {
  if (fallbackMessage && fallbackMessage.trim().length > 0) {
    return fallbackMessage;
  }
  switch (status) {
    case 400:
    case 422:
      return 'Permintaan tidak valid. Periksa kembali parameter input Anda.';
    case 401:
      return 'Autentikasi API diperlukan atau sesi telah kedaluwarsa.';
    case 403:
      return 'Akses ditolak. Peran Anda tidak memiliki izin untuk operasi ini.';
    case 404:
      return 'Resource atau endpoint API tidak ditemukan.';
    case 409:
      return 'Konflik versi data atau duplikasi entri terdeteksi.';
    case 429:
      return 'Terlalu banyak permintaan ke server API. Silakan coba sesaat lagi.';
    default:
      return status >= 500
        ? `Terjadi gangguan pada server API (HTTP ${status}).`
        : `Permintaan API gagal (HTTP ${status}).`;
  }
}

export class FetchApiClient {
  private baseUrl: string;
  private mode: ApiTransportMode;
  private defaultHeaders: Record<string, string>;
  private defaultTimeoutMs: number;
  private liveFetch?: typeof fetch;
  private mockFetch: typeof fetch;
  private getAuthToken?: AuthTokenProvider;
  private onError?: ApiErrorHandler;
  // Tokens & keys are retained strictly in JS memory (never localStorage/sessionStorage)
  private bearerToken: string | null = null;
  private apiKey: string | null = null;

  constructor(config: ApiClientConfig = {}) {
    this.baseUrl = resolveApiBaseUrl(config.baseUrl);
    this.mode = config.mode ?? 'live';
    this.defaultHeaders = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-Client-App': 'Cost-Intelligence-OS',
      ...(config.defaultHeaders ?? {}),
    };
    this.defaultTimeoutMs = config.timeoutMs ?? 15_000;
    this.liveFetch = config.liveFetch;
    this.mockFetch = config.mockFetch ?? createMockFetch();
    this.getAuthToken = config.getAuthToken;
    this.onError = config.onError;
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  setBaseUrl(baseUrl: string): void {
    this.baseUrl = resolveApiBaseUrl(baseUrl);
  }

  setDefaultHeader(name: string, value: string): void {
    this.defaultHeaders[name] = value;
  }

  removeDefaultHeader(name: string): void {
    delete this.defaultHeaders[name];
  }

  getDefaultHeaders(): Record<string, string> {
    return { ...this.defaultHeaders };
  }

  setMode(mode: ApiTransportMode): void {
    this.mode = mode;
  }

  getMode(): ApiTransportMode {
    return this.mode;
  }

  setBearerToken(token: string | null): void {
    this.bearerToken = token?.trim() || null;
  }

  getBearerToken(): string | null {
    return this.bearerToken;
  }

  setApiKey(apiKey: string | null): void {
    this.apiKey = apiKey?.trim() || null;
  }

  clearCredentials(): void {
    this.bearerToken = null;
    this.apiKey = null;
  }

  setTokenProvider(provider: AuthTokenProvider | undefined): void {
    this.getAuthToken = provider;
  }

  setErrorHandler(handler: ApiErrorHandler | undefined): void {
    this.onError = handler;
  }

  private resolveFetchTransport(): typeof fetch {
    if (this.mode === 'mock') {
      return this.mockFetch;
    }
    if (this.liveFetch) {
      return this.liveFetch;
    }
    return globalThis.fetch.bind(globalThis);
  }

  buildUrl(
    path: string,
    query?: Record<string, string | number | boolean | undefined | null>
  ): string {
    let resolved: string;
    if (path.startsWith('http://') || path.startsWith('https://')) {
      resolved = path;
    } else {
      const normalizedPath = path.startsWith('/') ? path : `/${path}`;
      resolved = this.baseUrl ? `${this.baseUrl}${normalizedPath}` : normalizedPath;
    }

    if (!query) {
      return resolved;
    }

    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && String(value) !== '') {
        params.set(key, String(value));
      }
    }
    const qs = params.toString();
    if (!qs) {
      return resolved;
    }

    return resolved.includes('?') ? `${resolved}&${qs}` : `${resolved}?${qs}`;
  }

  private emitError(context: ApiErrorContext): void {
    if (this.onError) {
      try {
        this.onError(context);
      } catch {
        // ignore observer errors
      }
    }
    notifyGlobalErrorListeners(context);
  }

  async requestRaw<T = unknown>(
    path: string,
    options: HttpRequestOptions = {}
  ): Promise<HttpResponseEnvelope<T>> {
    const {
      method = 'GET',
      headers = {},
      query,
      body,
      rawBody,
      timeoutMs = this.defaultTimeoutMs,
      maxRetries = method === 'GET' ? 1 : 0,
      idempotencyKey,
      cache = 'no-store',
      skipAuth = false,
      throwOnHttpError = true,
    } = options;

    const url = this.buildUrl(path, query);
    const requestId = generateRequestId();
    const transport = this.resolveFetchTransport();
    const activeMode = this.mode;

    const requestHeaders: Record<string, string> = {
      ...this.defaultHeaders,
      'X-Request-ID': requestId,
      ...headers,
    };

    if (!skipAuth) {
      if (this.apiKey && !requestHeaders['X-API-Key']) {
        requestHeaders['X-API-Key'] = this.apiKey;
      } else if (this.bearerToken && !requestHeaders.Authorization) {
        requestHeaders.Authorization = `Bearer ${this.bearerToken}`;
      } else if (this.getAuthToken && !requestHeaders.Authorization) {
        const providedToken = await this.getAuthToken();
        const trimmedToken = typeof providedToken === 'string' ? providedToken.trim() : '';
        if (trimmedToken) {
          requestHeaders.Authorization = `Bearer ${trimmedToken}`;
        }
      }
    }

    if (idempotencyKey) {
      requestHeaders['Idempotency-Key'] = idempotencyKey;
    }

    let serializedBody: BodyInit | undefined;
    if (rawBody !== undefined) {
      serializedBody = rawBody;
      if (!requestHeaders['Content-Type']) {
        requestHeaders['Content-Type'] = 'application/json';
      }
    } else if (typeof FormData !== 'undefined' && body instanceof FormData) {
      serializedBody = body;
      delete requestHeaders['Content-Type'];
    } else if (body !== undefined) {
      serializedBody = JSON.stringify(body);
      if (!requestHeaders['Content-Type']) {
        requestHeaders['Content-Type'] = 'application/json';
      }
    }

    let lastErr: unknown = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer =
        controller !== null
          ? setTimeout(() => controller.abort(), timeoutMs)
          : null;
      const started = typeof performance !== 'undefined' ? performance.now() : Date.now();

      try {
        const response = await transport(url, {
          method,
          headers: requestHeaders,
          body: serializedBody,
          cache,
          signal: controller?.signal,
        });

        if (timer !== null) clearTimeout(timer);
        const latencyMs = Math.round(
          (typeof performance !== 'undefined' ? performance.now() : Date.now()) - started
        );

        const text = await response.text();
        let parsed: unknown = null;
        if (text) {
          try {
            parsed = JSON.parse(text);
          } catch {
            parsed = text;
          }
        }

        if (!response.ok && throwOnHttpError) {
          const errObj =
            typeof parsed === 'object' && parsed !== null
              ? (parsed as { code?: string; message?: string })
              : null;

          const appErr = new AppError({
            category: mapHttpStatusToCategory(response.status),
            code: errObj?.code ?? `HTTP_${response.status}`,
            userMessage: mapHttpStatusToUserMessage(response.status, errObj?.message),
            technicalDetail: `${method} ${url} -> HTTP ${response.status} [${activeMode}]`,
            requestId,
          });

          logEvent({
            module: 'api-client',
            action: `${activeMode}.${method}.${path}`,
            requestId,
            errorCode: appErr.code,
            resultStatus: 'FAILED',
            metadata: { status: response.status, url },
          });

          this.emitError({
            error: appErr,
            status: response.status,
            method,
            path,
            url,
            transportMode: activeMode,
            requestId,
            rawPayload: parsed,
          });

          throw appErr;
        }

        logEvent({
          module: 'api-client',
          action: `${activeMode}.${method}.${path}`,
          requestId,
          resultStatus: 'SUCCESS',
          metadata: { status: response.status, latencyMs, url },
        });

        return {
          status: response.status,
          latencyMs,
          transportMode: activeMode,
          requestId,
          url,
          data: parsed as T,
        };
      } catch (err) {
        if (timer !== null) clearTimeout(timer);
        if (err instanceof AppError && err.code.startsWith('HTTP_')) {
          throw err;
        }
        // Re-throw already-emitted HTTP AppErrors directly without double-emitting
        if (
          err instanceof AppError &&
          err.technicalDetail.includes(`-> HTTP `)
        ) {
          throw err;
        }

        lastErr = err;
        const normalizedErr =
          err instanceof Error && err.name === 'AbortError'
            ? new AppError({
                category: 'NETWORK',
                code: 'NET_TIMEOUT',
                userMessage: 'Permintaan ke server API melebihi batas waktu (timeout).',
                technicalDetail: `${method} ${url} timed out after ${timeoutMs}ms`,
                requestId,
              })
            : toAppError(err, 'API', requestId);

        const retryable = normalizedErr.category === 'NETWORK';
        if (!retryable || attempt === maxRetries) {
          logEvent({
            module: 'api-client',
            action: `${activeMode}.${method}.${path}`,
            requestId,
            errorCode: normalizedErr.code,
            resultStatus: 'FAILED',
            metadata: { url },
          });

          this.emitError({
            error: normalizedErr,
            method,
            path,
            url,
            transportMode: activeMode,
            requestId,
          });

          throw normalizedErr;
        }
        await new Promise((resolve) => setTimeout(resolve, 200 * (attempt + 1)));
      }
    }

    throw toAppError(lastErr, 'API', requestId);
  }

  async request<T = unknown>(path: string, options: HttpRequestOptions = {}): Promise<T> {
    const res = await this.requestRaw<T>(path, options);
    return res.data;
  }

  get<T = unknown>(path: string, options: Omit<HttpRequestOptions, 'method' | 'body' | 'rawBody'> = {}): Promise<T> {
    return this.request<T>(path, { ...options, method: 'GET' });
  }

  post<T = unknown>(
    path: string,
    body?: unknown,
    options: Omit<HttpRequestOptions, 'method' | 'body'> = {}
  ): Promise<T> {
    return this.request<T>(path, { ...options, method: 'POST', body });
  }

  put<T = unknown>(
    path: string,
    body?: unknown,
    options: Omit<HttpRequestOptions, 'method' | 'body'> = {}
  ): Promise<T> {
    return this.request<T>(path, { ...options, method: 'PUT', body });
  }

  patch<T = unknown>(
    path: string,
    body?: unknown,
    options: Omit<HttpRequestOptions, 'method' | 'body'> = {}
  ): Promise<T> {
    return this.request<T>(path, { ...options, method: 'PATCH', body });
  }

  delete<T = unknown>(
    path: string,
    options: Omit<HttpRequestOptions, 'method'> = {}
  ): Promise<T> {
    return this.request<T>(path, { ...options, method: 'DELETE' });
  }
}

export { FetchApiClient as ApiClient };

export function createApiClient(config: ApiClientConfig = {}): FetchApiClient {
  return new FetchApiClient(config);
}

export const apiClient = createApiClient({ mode: 'live' });
