import type { RoleCode } from '../types/domain.ts';
import type { ModuleRegistryEntry, ModuleEvidence } from '../core/readiness/moduleRegistry.ts';
import {
  apiClient,
  createApiClient,
  type FetchApiClient,
  type ApiClientConfig,
  type ApiTransportMode,
  type HttpRequestOptions,
  type HttpResponseEnvelope,
} from './client.ts';

export interface ApiHealthPayload {
  ok: boolean;
  status?: string;
  service: string;
  apiVersion?: string;
  openApiSpec?: string;
  aiConfigured: boolean;
  timestamp: string;
}

export interface ApiAuthStatusPayload {
  ok: boolean;
  envMasterConfigured: boolean;
  adminClaimed: boolean;
  bootstrapRequired: boolean;
}

export interface ApiAuthTokenResponse {
  ok: boolean;
  token: string;
  tokenType: string;
  expiresIn: number;
  expiresAt?: string;
  organizationId: string;
  roleCode: RoleCode;
}

export interface ApiKeySummary {
  id: string;
  organizationId: string;
  label: string;
  keyPrefix: string;
  roleCode: RoleCode;
  createdBy: string;
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  active: boolean;
}

export interface AiAnalyzeRequestPayload {
  module: 'BUDGET_ASSISTANT' | 'AI_ANALYST' | 'COST_DETECTIVE' | 'STRATEGIC_INSIGHT';
  question: string;
  roleCode: RoleCode;
  organizationId: string;
  dataPeriod: string;
  contextPayload: Record<string, unknown>;
}

export interface SystemRuntimeVerificationReport {
  organizationId: string;
  environment: string;
  executedBy: string;
  executedAt: string;
  checks: ModuleEvidence[];
}

export function createCostOsApi(config?: ApiClientConfig, existingClient?: FetchApiClient) {
  const client = existingClient ?? createApiClient(config);

  return {
    client,

    setMode(mode: ApiTransportMode) {
      client.setMode(mode);
    },

    getMode(): ApiTransportMode {
      return client.getMode();
    },

    setSessionToken(token: string | null) {
      client.setBearerToken(token);
    },

    getSessionToken(): string | null {
      return client.getBearerToken();
    },

    setApiKey(apiKey: string | null) {
      client.setApiKey(apiKey);
    },

    clearCredentials() {
      client.clearCredentials();
    },

    rawRequest<T = unknown>(path: string, options?: HttpRequestOptions): Promise<HttpResponseEnvelope<T>> {
      return client.requestRaw<T>(path, options);
    },

    health: {
      check(): Promise<ApiHealthPayload> {
        return client.request<ApiHealthPayload>('/api/health', { skipAuth: true });
      },
      getDiscovery(): Promise<{ ok: boolean; version: string; openApiSpec: string; endpoints: string[] }> {
        return client.request('/api/v1', { skipAuth: true });
      },
      getOpenApiSpec(): Promise<Record<string, unknown>> {
        return client.request('/api/v1/openapi.json', { skipAuth: true });
      },
    },

    auth: {
      getStatus(): Promise<ApiAuthStatusPayload> {
        return client.request<ApiAuthStatusPayload>('/api/v1/auth/status', { skipAuth: true });
      },
      async claimAdmin(params: {
        passcode: string;
        actorUserId?: string;
        roleCode?: RoleCode;
      }): Promise<ApiAuthTokenResponse> {
        const res = await client.request<ApiAuthTokenResponse>('/api/v1/auth/claim-admin', {
          method: 'POST',
          body: params,
          skipAuth: true,
        });
        if (res.token) {
          client.setBearerToken(res.token);
        }
        return res;
      },
      async issueToken(params: {
        passcode: string;
        actorUserId?: string;
        roleCode?: RoleCode;
        label?: string;
      }): Promise<ApiAuthTokenResponse> {
        const res = await client.request<ApiAuthTokenResponse>('/api/v1/auth/token', {
          method: 'POST',
          body: params,
          skipAuth: true,
        });
        if (res.token) {
          client.setBearerToken(res.token);
        }
        return res;
      },
    },

    apiKeys: {
      list(): Promise<{ ok: boolean; organizationId: string; keys: ApiKeySummary[] }> {
        return client.request('/api/v1/api-keys');
      },
      create(params: {
        label: string;
        roleCode: RoleCode;
        expiresInDays?: number | null;
      }): Promise<{ ok: boolean; apiKey: ApiKeySummary; rawKey: string; warning?: string }> {
        return client.request('/api/v1/api-keys', { method: 'POST', body: params });
      },
      revoke(id: string): Promise<{ ok: boolean; apiKey: ApiKeySummary }> {
        return client.request(`/api/v1/api-keys/${encodeURIComponent(id)}`, { method: 'DELETE' });
      },
    },

    system: {
      getModules(): Promise<{ ok: boolean; organizationId: string; modules: ModuleRegistryEntry[] }> {
        return client.request('/api/v1/system/modules');
      },
      getReadiness(): Promise<{
        ok: boolean;
        organizationId: string;
        environment: string;
        moduleCount: number;
        registeredModuleCount: number;
        missingDependencies: Array<{ moduleId: string; dependency: string; status: 'MISSING' }>;
        circularDependencies: string[][];
        operationalStatus: 'NOT_TESTED';
        evidencePersistence: 'NOT_CONFIGURED';
      }> {
        return client.request('/api/v1/system/readiness');
      },
      verify(): Promise<{ ok: boolean; report: SystemRuntimeVerificationReport }> {
        return client.request('/api/v1/system/verify', { method: 'POST' });
      },
    },

    masterData: {
      getCatalog(): Promise<{ ok: boolean; data: Record<string, unknown> }> {
        return client.request('/api/v1/master-data');
      },
    },

    transactions: {
      list(params?: {
        status?: string;
        type?: string;
        search?: string;
        limit?: number;
        offset?: number;
      }): Promise<{ ok: boolean; total: number; items: Record<string, unknown>[] }> {
        const qs = new URLSearchParams();
        if (params?.status) qs.set('status', params.status);
        if (params?.type) qs.set('type', params.type);
        if (params?.search) qs.set('search', params.search);
        if (params?.limit !== undefined) qs.set('limit', String(params.limit));
        if (params?.offset !== undefined) qs.set('offset', String(params.offset));
        const suffix = qs.toString() ? `?${qs.toString()}` : '';
        return client.request(`/api/v1/transactions${suffix}`);
      },
      create(payload: Record<string, unknown>, idempotencyKey?: string) {
        return client.request<{ ok: boolean; idempotentReplay: boolean; transaction: Record<string, unknown> }>(
          '/api/v1/transactions',
          { method: 'POST', body: payload, idempotencyKey }
        );
      },
      importBatch(transactions: Record<string, unknown>[]) {
        return client.request('/api/v1/transactions/import', {
          method: 'POST',
          body: { transactions },
        });
      },
      submit(id: string, reason?: string) {
        return client.request(`/api/v1/transactions/${encodeURIComponent(id)}/submit`, {
          method: 'POST',
          body: reason ? { reason } : {},
        });
      },
      approve(id: string, reason?: string) {
        return client.request(`/api/v1/transactions/${encodeURIComponent(id)}/approve`, {
          method: 'POST',
          body: reason ? { reason } : {},
        });
      },
      post(id: string, reason?: string) {
        return client.request(`/api/v1/transactions/${encodeURIComponent(id)}/post`, {
          method: 'POST',
          body: reason ? { reason } : {},
        });
      },
      reverse(
        id: string,
        params: { reversalNumber: string; reversalDate: string; reason: string; adjustmentAmount?: string }
      ) {
        return client.request(`/api/v1/transactions/${encodeURIComponent(id)}/reverse`, {
          method: 'POST',
          body: params,
        });
      },
    },

    costing: {
      calculate(payload: Record<string, unknown>) {
        return client.request('/api/v1/costing/calculate', { method: 'POST', body: payload });
      },
    },

    allocations: {
      run(payload: Record<string, unknown>) {
        return client.request('/api/v1/allocations/run', { method: 'POST', body: payload });
      },
    },

    reports: {
      getPnl(periodId?: string) {
        const suffix = periodId ? `?periodId=${encodeURIComponent(periodId)}` : '';
        return client.request<{ ok: boolean; report: Record<string, unknown> }>(
          `/api/v1/reports/pnl${suffix}`
        );
      },
    },

    kpis: {
      getScorecard(periodId?: string) {
        const suffix = periodId ? `?periodId=${encodeURIComponent(periodId)}` : '';
        return client.request<{ ok: boolean; scorecard: Record<string, unknown> }>(
          `/api/v1/kpis${suffix}`
        );
      },
    },

    planning: {
      listBudgets() {
        return client.request<{ ok: boolean; items: Record<string, unknown>[] }>('/api/v1/budgets');
      },
      createBudget(payload: Record<string, unknown>) {
        return client.request('/api/v1/budgets', { method: 'POST', body: payload });
      },
      runForecast(payload: Record<string, unknown>) {
        return client.request('/api/v1/forecasts/run', { method: 'POST', body: payload });
      },
      runScenario(payload: Record<string, unknown>) {
        return client.request('/api/v1/scenarios/run', { method: 'POST', body: payload });
      },
    },

    sync: {
      pushOperations(operations: Record<string, unknown>[]) {
        return client.request('/api/v1/sync/operations', {
          method: 'POST',
          body: { operations },
        });
      },
    },

    audit: {
      listLogs(limit = 50) {
        return client.request<{ ok: boolean; items: Record<string, unknown>[] }>(
          `/api/v1/audit-logs?limit=${encodeURIComponent(String(limit))}`
        );
      },
    },

    ai: {
      analyze<TResult = unknown>(payload: AiAnalyzeRequestPayload): Promise<{ ok: boolean; result: TResult }> {
        return client.request<{ ok: boolean; result: TResult }>('/api/ai/analyze', {
          method: 'POST',
          body: payload,
          timeoutMs: 45_000,
        });
      },
    },
  };
}

export const costOsApi = createCostOsApi(undefined, apiClient);
