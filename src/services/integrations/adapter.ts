import { costOsApi } from '../../api/index.ts';
import { AppError, toAppError } from '../../lib/errors.ts';
import { generateRequestId, logEvent } from '../../lib/logger.ts';

export interface ApiRequestOptions<TResponse> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
  maxRetries?: number;
  validateResponse?: (payload: unknown) => TResponse;
}

export interface ExternalIntegrationAdapter<TInput, TOutput> {
  readonly adapterId: string;
  readonly providerName: string;
  readonly requiresServerProxy: boolean;
  execute(input: TInput): Promise<TOutput>;
}

/**
 * Offline synchronization outbox contract (Phase 1 architectural baseline).
 * Financial records explicitly prohibit blind Last-Write-Wins (LWW);
 * server acknowledgement validates idempotencyKey + baseVersion.
 */
export type OfflineSyncConflictStrategy = 'SERVER_VALIDATION_REJECT_ON_STALE';

export interface OfflineOutboxEntry<TPayload = Record<string, unknown>> {
  idempotencyKey: string;
  organizationId: string;
  entityType: string;
  operation: 'CREATE' | 'UPDATE';
  baseVersion: number;
  conflictStrategy: OfflineSyncConflictStrategy;
  payload: TPayload;
  createdAt: string;
  retryCount: number;
  status: 'PENDING' | 'SYNCING' | 'ACKED' | 'CONFLICT' | 'FAILED';
}

export function createOutboxEntry<TPayload>(params: {
  organizationId: string;
  entityType: string;
  operation: 'CREATE' | 'UPDATE';
  baseVersion: number;
  payload: TPayload;
}): OfflineOutboxEntry<TPayload> {
  return {
    idempotencyKey: generateRequestId(),
    organizationId: params.organizationId,
    entityType: params.entityType,
    operation: params.operation,
    baseVersion: params.baseVersion,
    conflictStrategy: 'SERVER_VALIDATION_REJECT_ON_STALE',
    payload: params.payload,
    createdAt: new Date().toISOString(),
    retryCount: 0,
    status: 'PENDING',
  };
}

export async function apiRequest<TResponse>(
  url: string,
  options: ApiRequestOptions<TResponse> = {}
): Promise<TResponse> {
  const {
    method = 'GET',
    headers = {},
    body,
    timeoutMs = 15000,
    maxRetries = 1,
    validateResponse,
  } = options;

  try {
    const raw = await costOsApi.client.request<unknown>(url, {
      method,
      headers,
      body,
      timeoutMs,
      maxRetries,
    });
    return validateResponse ? validateResponse(raw) : (raw as TResponse);
  } catch (err) {
    const appError: AppError = toAppError(err, 'API');
    logEvent({
      module: 'integrations',
      action: `api.${method}`,
      requestId: appError.requestId,
      errorCode: appError.code,
      resultStatus: 'FAILED',
      metadata: { url },
    });
    throw appError;
  }
}
