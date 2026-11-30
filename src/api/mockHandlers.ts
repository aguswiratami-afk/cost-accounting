import { d, roundAmount, sumDecimals } from '../core/calculation/precision.ts';
import { allocateDirect, computeCostAggregation } from '../core/calculation/costing/costEngine.ts';
import {
  calcContributionMargin,
  calcContributionMarginRatioPct,
  calcCostRatioPct,
  calcGrossMarginPct,
  calcGrossProfit,
  calcNetProfitMarginPct,
  calcOperatingProfit,
} from '../core/calculation/formulas/financialFormulas.ts';
import { computeForecastSeries, type ForecastMethod } from '../core/calculation/planning/budgetForecastEngine.ts';
import { CENTRAL_KPI_DICTIONARY, runDeterministicScenario } from '../core/calculation/intelligence/biIntelligenceEngine.ts';
import { STANDARD_TRANSACTION_CLASSIFICATIONS } from '../services/domain/transactionClassifications.ts';
import type { RoleCode } from '../types/domain.ts';

export interface MockTransactionRecord {
  id: string;
  organizationId: string;
  accountingPeriodId: string;
  transactionNumber: string;
  transactionType: string;
  classificationCode: string;
  transactionDate: string;
  currencyCode: string;
  functionalCurrencyCode: string;
  grossAmount: string;
  discountAmount: string;
  taxAmount: string;
  netAmount: string;
  exchangeRate: string;
  functionalAmount: string;
  paymentStatus: string;
  approvalStatus: string;
  description: string;
  sourceChannel: string;
  status: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'POSTED' | 'REVERSED';
  version: number;
  idempotencyKey?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  lines: Array<{
    lineNumber: number;
    accountId: string;
    quantity: string;
    unitPrice: string;
    originalLineAmount: string;
    functionalLineAmount: string;
    costBehaviorOverride?: string;
    description?: string;
  }>;
}

interface MockApiKeyEntry {
  id: string;
  organizationId: string;
  label: string;
  keyPrefix: string;
  rawKey: string;
  roleCode: RoleCode;
  createdBy: string;
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  active: boolean;
}

interface MockState {
  claimedPasscode: string | null;
  activeTokens: Map<string, { userId: string; roleCode: RoleCode; organizationId: string }>;
  apiKeys: MockApiKeyEntry[];
  transactions: MockTransactionRecord[];
  budgets: Array<{
    id: string;
    organizationId: string;
    code: string;
    name: string;
    budgetType: string;
    method: string;
    periodId: string;
    currencyCode: string;
    amount: string;
    status: string;
    createdBy: string;
    createdAt: string;
  }>;
  auditLogs: Array<{
    id: string;
    organizationId: string;
    actorUserId: string;
    actorRole: RoleCode;
    action: string;
    resourceType: string;
    resourceId: string | null;
    status: 'SUCCESS' | 'DENIED' | 'FAILED';
    metadata: Record<string, unknown>;
    createdAt: string;
  }>;
}

const DEFAULT_ORG_ID = '22222222-2222-4222-8222-222222222222';
const DEFAULT_PERIOD_ID = '44444444-4444-4444-8444-444444444444';

function buildInitialMockState(): MockState {
  return {
    claimedPasscode: null,
    activeTokens: new Map(),
    apiKeys: [],
    transactions: [
      {
        id: '10000000-0000-4000-8000-000000000001',
        organizationId: DEFAULT_ORG_ID,
        accountingPeriodId: DEFAULT_PERIOD_ID,
        transactionNumber: 'TRX-MOCK-202611-0001',
        transactionType: 'REVENUE',
        classificationCode: 'REVENUE',
        transactionDate: '2026-11-05',
        currencyCode: 'IDR',
        functionalCurrencyCode: 'IDR',
        grossAmount: '450000000.000000',
        discountAmount: '15000000.000000',
        taxAmount: '47850000.000000',
        netAmount: '482850000.000000',
        exchangeRate: '1',
        functionalAmount: '482850000.000000',
        paymentStatus: 'PAID',
        approvalStatus: 'APPROVED',
        description: 'Enterprise Q4 wholesale contract batch #18 (Mock Layer)',
        sourceChannel: 'INTERNAL_API',
        status: 'POSTED',
        version: 4,
        createdBy: 'analyst-seed',
        createdAt: '2026-11-05T08:15:00.000Z',
        updatedAt: '2026-11-05T11:20:00.000Z',
        lines: [
          {
            lineNumber: 1,
            accountId: '55555555-5555-4555-8555-555555555501',
            quantity: '1500',
            unitPrice: '300000.000000',
            originalLineAmount: '482850000.000000',
            functionalLineAmount: '482850000.000000',
            costBehaviorOverride: 'VARIABLE',
            description: 'Wholesale industrial hardware shipment',
          },
        ],
      },
      {
        id: '10000000-0000-4000-8000-000000000002',
        organizationId: DEFAULT_ORG_ID,
        accountingPeriodId: DEFAULT_PERIOD_ID,
        transactionNumber: 'TRX-MOCK-202611-0002',
        transactionType: 'PURCHASE',
        classificationCode: 'DIRECT_MATERIAL_COST',
        transactionDate: '2026-11-08',
        currencyCode: 'IDR',
        functionalCurrencyCode: 'IDR',
        grossAmount: '222693750.000000',
        discountAmount: '0.000000',
        taxAmount: '0.000000',
        netAmount: '222693750.000000',
        exchangeRate: '1',
        functionalAmount: '222693750.000000',
        paymentStatus: 'PAID',
        approvalStatus: 'APPROVED',
        description: 'Alloy raw steel batch (Mock Layer)',
        sourceChannel: 'INTERNAL_API',
        status: 'POSTED',
        version: 3,
        createdBy: 'analyst-seed',
        createdAt: '2026-11-08T09:00:00.000Z',
        updatedAt: '2026-11-09T10:00:00.000Z',
        lines: [
          {
            lineNumber: 1,
            accountId: '55555555-5555-4555-8555-555555555502',
            quantity: '5000',
            unitPrice: '44538.750000',
            originalLineAmount: '222693750.000000',
            functionalLineAmount: '222693750.000000',
            costBehaviorOverride: 'VARIABLE',
            description: 'Raw steel batch',
          },
        ],
      },
    ],
    budgets: [
      {
        id: '30000000-0000-4000-8000-000000000001',
        organizationId: DEFAULT_ORG_ID,
        code: 'BDG-MOCK-MFG',
        name: 'Budget Produksi Q4 (Mock)',
        budgetType: 'PRODUCTION_MATERIAL',
        method: 'DRIVER_BASED',
        periodId: DEFAULT_PERIOD_ID,
        currencyCode: 'IDR',
        amount: '240000000.000000',
        status: 'APPROVED',
        createdBy: 'analyst-seed',
        createdAt: '2026-11-01T07:00:00.000Z',
      },
    ],
    auditLogs: [],
  };
}

let mockState: MockState = buildInitialMockState();

export function resetMockApiState(): void {
  mockState = buildInitialMockState();
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'X-Mock-API': 'true',
    },
  });
}

function parseBody(init?: RequestInit): Record<string, unknown> {
  if (!init?.body || typeof init.body !== 'string') return {};
  try {
    const parsed = JSON.parse(init.body) as unknown;
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function resolveHeader(headers: HeadersInit | undefined, name: string): string {
  if (!headers) return '';
  if (headers instanceof Headers) return headers.get(name) ?? '';
  if (Array.isArray(headers)) {
    const found = headers.find(([k]) => k.toLowerCase() === name.toLowerCase());
    return found ? found[1] : '';
  }
  const entry = Object.entries(headers).find(([k]) => k.toLowerCase() === name.toLowerCase());
  return entry ? String(entry[1]) : '';
}

function resolveMockPrincipal(init?: RequestInit) {
  const auth = resolveHeader(init?.headers, 'authorization').trim();
  const apiKey = resolveHeader(init?.headers, 'x-api-key').trim();

  if (auth.toLowerCase().startsWith('bearer ')) {
    const token = auth.slice(7).trim();
    const session = mockState.activeTokens.get(token);
    if (session) return session;
  }

  if (apiKey) {
    const key = mockState.apiKeys.find((k) => k.rawKey === apiKey && k.active && !k.revokedAt);
    if (key) {
      key.lastUsedAt = new Date().toISOString();
      return {
        userId: `mock-key:${key.id}`,
        roleCode: key.roleCode,
        organizationId: key.organizationId,
      };
    }
  }

  return null;
}

function recordAudit(
  actor: { userId: string; roleCode: RoleCode; organizationId: string },
  action: string,
  resourceType: string,
  resourceId: string | null,
  metadata: Record<string, unknown> = {}
) {
  mockState.auditLogs.unshift({
    id: crypto.randomUUID(),
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    actorRole: actor.roleCode,
    action,
    resourceType,
    resourceId,
    status: 'SUCCESS',
    metadata,
    createdAt: new Date().toISOString(),
  });
}

function computeMockPnl() {
  const posted = mockState.transactions.filter((t) => t.status === 'POSTED');
  const rev = roundAmount(
    sumDecimals(posted.filter((t) => t.transactionType === 'REVENUE').map((t) => t.functionalAmount))
  );
  const cogs = roundAmount(
    sumDecimals(posted.filter((t) => t.transactionType === 'PURCHASE').map((t) => t.functionalAmount))
  );
  const opex = roundAmount(
    sumDecimals(
      posted
        .filter((t) => t.transactionType !== 'REVENUE' && t.transactionType !== 'PURCHASE')
        .map((t) => t.functionalAmount)
    )
  );
  const grossProfit = calcGrossProfit(rev, cogs);
  const operatingProfitEbit = calcOperatingProfit(grossProfit, opex);
  const contributionMargin = calcContributionMargin(rev, cogs);
  const totalCosts = roundAmount(d(cogs).plus(d(opex)));
  const hasRev = d(rev).gt(0);

  return {
    organizationId: DEFAULT_ORG_ID,
    periodId: 'MOCK_ALL_POSTED',
    currency: 'IDR',
    postedTransactionCount: posted.length,
    netRevenue: rev,
    cogs,
    grossProfit,
    grossMarginPct: hasRev ? calcGrossMarginPct(grossProfit, rev) : null,
    variableCost: cogs,
    fixedCost: opex,
    contributionMargin,
    contributionMarginRatioPct: hasRev ? calcContributionMarginRatioPct(contributionMargin, rev) : null,
    operatingExpenses: opex,
    operatingProfitEbit,
    operatingMarginPct: hasRev ? calcNetProfitMarginPct(operatingProfitEbit, rev) : null,
    totalCosts,
    costRatioPct: hasRev ? calcCostRatioPct(totalCosts, rev) : null,
    formulaVersion: 'PNL-MOCK-1.0',
    generatedAt: new Date().toISOString(),
  };
}

export function createMockFetch(options: { delayMs?: number } = {}): typeof fetch {
  const delayMs = options.delayMs ?? 0;

  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }

    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const urlObj = new URL(rawUrl, 'http://localhost');
    const path = urlObj.pathname;
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const body = parseBody(init);

    // 1. Health & Discovery
    if (method === 'GET' && path === '/api/health') {
      return jsonResponse({
        ok: true,
        status: 'ACTIVE',
        service: 'cost-intelligence-os-mock',
        apiVersion: 'v1',
        openApiSpec: '/api/v1/openapi.json',
        aiConfigured: true,
        timestamp: new Date().toISOString(),
      });
    }

    if (method === 'GET' && (path === '/api/v1' || path === '/api/v1/')) {
      return jsonResponse({
        ok: true,
        name: 'Cost Intelligence OS Mock API',
        version: 'v1',
        openApiSpec: '/api/v1/openapi.json',
        endpoints: [
          '/api/v1/auth/status',
          '/api/v1/auth/claim-admin',
          '/api/v1/auth/token',
          '/api/v1/api-keys',
          '/api/v1/master-data',
          '/api/v1/transactions',
          '/api/v1/reports/pnl',
          '/api/v1/kpis',
          '/api/v1/costing/calculate',
          '/api/v1/allocations/run',
          '/api/v1/budgets',
          '/api/v1/forecasts/run',
          '/api/v1/scenarios/run',
          '/api/v1/sync/operations',
          '/api/v1/audit-logs',
        ],
      });
    }

    if (method === 'GET' && path === '/api/v1/openapi.json') {
      return jsonResponse({
        openapi: '3.1.0',
        info: { title: 'Cost Intelligence OS Mock API', version: '1.0.0' },
        paths: { '/transactions': {}, '/reports/pnl': {}, '/kpis': {} },
      });
    }

    // 2. Auth endpoints
    if (method === 'GET' && path === '/api/v1/auth/status') {
      return jsonResponse({
        ok: true,
        envMasterConfigured: false,
        adminClaimed: mockState.claimedPasscode !== null,
        bootstrapRequired: mockState.claimedPasscode === null,
      });
    }

    if (method === 'POST' && path === '/api/v1/auth/claim-admin') {
      if (mockState.claimedPasscode !== null) {
        return jsonResponse(
          { ok: false, code: 'API_AUTH_ALREADY_CONFIGURED', message: 'Passcode mock sudah diklaim.' },
          409
        );
      }
      const passcode = String(body.passcode ?? '').trim();
      if (passcode.length < 8) {
        return jsonResponse(
          { ok: false, code: 'VAL_WEAK_PASSCODE', message: 'Passcode minimal 8 karakter.' },
          400
        );
      }
      mockState.claimedPasscode = passcode;
      const token = `mock_tok_${crypto.randomUUID()}`;
      const roleCode = (body.roleCode as RoleCode) || 'ORGANIZATION_OWNER';
      const userId = String(body.actorUserId ?? 'admin');
      mockState.activeTokens.set(token, { userId, roleCode, organizationId: DEFAULT_ORG_ID });
      return jsonResponse(
        {
          ok: true,
          claimed: true,
          token,
          tokenType: 'Bearer',
          expiresIn: 3600,
          organizationId: DEFAULT_ORG_ID,
          roleCode,
        },
        201
      );
    }

    if (method === 'POST' && path === '/api/v1/auth/token') {
      if (mockState.claimedPasscode === null) {
        return jsonResponse(
          { ok: false, code: 'API_BOOTSTRAP_REQUIRED', message: 'Passcode belum diklaim.' },
          409
        );
      }
      if (String(body.passcode ?? '').trim() !== mockState.claimedPasscode) {
        return jsonResponse({ ok: false, code: 'AUTH_INVALID_PASSCODE', message: 'Passcode salah.' }, 401);
      }
      const token = `mock_tok_${crypto.randomUUID()}`;
      const roleCode = (body.roleCode as RoleCode) || 'ORGANIZATION_OWNER';
      const userId = String(body.actorUserId ?? 'admin');
      mockState.activeTokens.set(token, { userId, roleCode, organizationId: DEFAULT_ORG_ID });
      return jsonResponse({
        ok: true,
        token,
        tokenType: 'Bearer',
        expiresIn: 3600,
        organizationId: DEFAULT_ORG_ID,
        roleCode,
      });
    }

    // 3. Protected routes
    const principal = resolveMockPrincipal(init);
    if (!principal) {
      return jsonResponse(
        {
          ok: false,
          code: 'AUTH_REQUIRED',
          message: 'Autentikasi Mock API diperlukan (Bearer token atau X-API-Key).',
        },
        401
      );
    }

    // API Keys
    if (method === 'GET' && path === '/api/v1/api-keys') {
      return jsonResponse({
        ok: true,
        organizationId: principal.organizationId,
        keys: mockState.apiKeys.map(({ rawKey: _omit, ...rest }) => rest),
      });
    }

    if (method === 'POST' && path === '/api/v1/api-keys') {
      if (principal.roleCode === 'VIEWER' || principal.roleCode === 'AUDITOR') {
        return jsonResponse({ ok: false, code: 'AUTHZ_DENIED', message: 'Izin api_keys:manage ditolak.' }, 403);
      }
      const id = crypto.randomUUID();
      const rawKey = `ck_live_mock_${crypto.randomUUID().replace(/-/g, '')}`;
      const entry: MockApiKeyEntry = {
        id,
        organizationId: principal.organizationId,
        label: String(body.label ?? 'Mock Integration'),
        keyPrefix: `${rawKey.slice(0, 15)}••••`,
        rawKey,
        roleCode: (body.roleCode as RoleCode) || 'DATA_API_MANAGER',
        createdBy: principal.userId,
        createdAt: new Date().toISOString(),
        expiresAt: null,
        lastUsedAt: null,
        revokedAt: null,
        active: true,
      };
      mockState.apiKeys.unshift(entry);
      recordAudit(principal, 'api_key.create', 'api_keys', id);
      const { rawKey: _omit, ...publicRecord } = entry;
      return jsonResponse({ ok: true, apiKey: publicRecord, rawKey }, 201);
    }

    const deleteKeyMatch = path.match(/^\/api\/v1\/api-keys\/([^/]+)$/);
    if (method === 'DELETE' && deleteKeyMatch) {
      if (principal.roleCode === 'VIEWER' || principal.roleCode === 'AUDITOR') {
        return jsonResponse({ ok: false, code: 'AUTHZ_DENIED', message: 'Izin api_keys:manage ditolak.' }, 403);
      }
      const target = mockState.apiKeys.find((k) => k.id === deleteKeyMatch[1]);
      if (!target) {
        return jsonResponse({ ok: false, code: 'NOT_FOUND', message: 'API key tidak ditemukan.' }, 404);
      }
      target.revokedAt = new Date().toISOString();
      target.active = false;
      const { rawKey: _omit, ...publicRecord } = target;
      return jsonResponse({ ok: true, apiKey: publicRecord });
    }

    // Master Data
    if (method === 'GET' && path === '/api/v1/master-data') {
      return jsonResponse({
        ok: true,
        data: {
          organizationId: DEFAULT_ORG_ID,
          functionalCurrency: 'IDR',
          periods: [
            {
              id: DEFAULT_PERIOD_ID,
              name: '2026-11 (Open)',
              startDate: '2026-11-01',
              endDate: '2026-11-30',
              status: 'OPEN',
            },
          ],
          classifications: STANDARD_TRANSACTION_CLASSIFICATIONS,
        },
      });
    }

    // Transactions
    if (method === 'GET' && path === '/api/v1/transactions') {
      const limit = Math.min(Number(urlObj.searchParams.get('limit')) || 50, 200);
      const status = urlObj.searchParams.get('status')?.toUpperCase();
      const items = mockState.transactions.filter((t) => !status || t.status === status);
      return jsonResponse({
        ok: true,
        organizationId: principal.organizationId,
        total: items.length,
        limit,
        offset: 0,
        items: items.slice(0, limit),
      });
    }

    if (method === 'POST' && path === '/api/v1/transactions') {
      if (principal.roleCode === 'VIEWER' || principal.roleCode === 'AUDITOR') {
        return jsonResponse({ ok: false, code: 'AUTHZ_DENIED', message: 'Izin financial:write ditolak.' }, 403);
      }
      const idemKey = resolveHeader(init?.headers, 'idempotency-key') || String(body.idempotencyKey ?? '');
      if (idemKey) {
        const existing = mockState.transactions.find((t) => t.idempotencyKey === idemKey);
        if (existing) {
          return jsonResponse({ ok: true, idempotentReplay: true, transaction: existing }, 200);
        }
      }

      const netAmt = roundAmount(String(body.originalAmount ?? body.grossAmount ?? '0'));
      const rate = String(body.exchangeRate ?? '1');
      const functionalAmt = roundAmount(d(netAmt).times(d(rate)));
      const now = new Date().toISOString();
      const created: MockTransactionRecord = {
        id: crypto.randomUUID(),
        organizationId: principal.organizationId,
        accountingPeriodId: String(body.accountingPeriodId ?? DEFAULT_PERIOD_ID),
        transactionNumber: String(body.transactionNumber ?? `TRX-MOCK-${Date.now()}`),
        transactionType: String(body.transactionType ?? 'EXPENSE'),
        classificationCode: String(body.classificationCode ?? 'OPERATING_EXPENSE'),
        transactionDate: String(body.transactionDate ?? '2026-11-20'),
        currencyCode: String(body.currencyCode ?? 'IDR'),
        functionalCurrencyCode: 'IDR',
        grossAmount: roundAmount(String(body.grossAmount ?? netAmt)),
        discountAmount: roundAmount(String(body.discountAmount ?? '0')),
        taxAmount: roundAmount(String(body.taxAmount ?? '0')),
        netAmount: netAmt,
        exchangeRate: rate,
        functionalAmount: functionalAmt,
        paymentStatus: String(body.paymentStatus ?? 'UNPAID'),
        approvalStatus: 'PENDING',
        description: String(body.description ?? 'Mock API Transaction'),
        sourceChannel: 'INTERNAL_API',
        status: 'DRAFT',
        version: 1,
        idempotencyKey: idemKey || undefined,
        createdBy: principal.userId,
        createdAt: now,
        updatedAt: now,
        lines: [],
      };
      mockState.transactions.unshift(created);
      recordAudit(principal, 'transaction.create', 'transactions', created.id, {
        transactionNumber: created.transactionNumber,
      });
      return jsonResponse({ ok: true, idempotentReplay: false, transaction: created }, 201);
    }

    const txActionMatch = path.match(/^\/api\/v1\/transactions\/([^/]+)\/(submit|approve|post)$/);
    if (method === 'POST' && txActionMatch) {
      if (principal.roleCode === 'VIEWER' || principal.roleCode === 'AUDITOR') {
        return jsonResponse({ ok: false, code: 'AUTHZ_DENIED', message: 'Izin workflow transaksi ditolak.' }, 403);
      }
      const [, txId, action] = txActionMatch;
      const tx = mockState.transactions.find((t) => t.id === txId);
      if (!tx) {
        return jsonResponse({ ok: false, code: 'NOT_FOUND', message: 'Transaksi tidak ditemukan.' }, 404);
      }
      if (tx.status === 'POSTED') {
        return jsonResponse({ ok: false, code: 'VAL_POSTED_IMMUTABLE', message: 'Transaksi POSTED immutable.' }, 409);
      }
      if (action === 'approve' && tx.createdBy === principal.userId) {
        return jsonResponse({ ok: false, code: 'AUTHZ_SOD_VIOLATION', message: 'SoD melarang self-approval.' }, 403);
      }
      tx.status = action === 'submit' ? 'SUBMITTED' : action === 'approve' ? 'APPROVED' : 'POSTED';
      tx.version += 1;
      tx.updatedAt = new Date().toISOString();
      recordAudit(principal, `transaction.${action}`, 'transactions', tx.id);
      return jsonResponse({ ok: true, transaction: tx });
    }

    if (method === 'POST' && path === '/api/v1/transactions/import') {
      if (principal.roleCode === 'VIEWER' || principal.roleCode === 'AUDITOR') {
        return jsonResponse({ ok: false, code: 'AUTHZ_DENIED', message: 'Izin financial:write ditolak.' }, 403);
      }
      const rows = Array.isArray(body.transactions) ? (body.transactions as Record<string, unknown>[]) : [];
      const imported: MockTransactionRecord[] = rows.map((row, idx) => {
        const amt = roundAmount(String(row.originalAmount ?? row.grossAmount ?? '0'));
        const now = new Date().toISOString();
        const rec: MockTransactionRecord = {
          id: crypto.randomUUID(),
          organizationId: principal.organizationId,
          accountingPeriodId: String(row.accountingPeriodId ?? DEFAULT_PERIOD_ID),
          transactionNumber: String(row.transactionNumber ?? `TRX-IMP-${Date.now()}-${idx + 1}`),
          transactionType: String(row.transactionType ?? 'EXPENSE'),
          classificationCode: String(row.classificationCode ?? 'OPERATING_EXPENSE'),
          transactionDate: String(row.transactionDate ?? '2026-11-20'),
          currencyCode: String(row.currencyCode ?? 'IDR'),
          functionalCurrencyCode: 'IDR',
          grossAmount: amt,
          discountAmount: '0.000000',
          taxAmount: '0.000000',
          netAmount: amt,
          exchangeRate: String(row.exchangeRate ?? '1'),
          functionalAmount: amt,
          paymentStatus: 'UNPAID',
          approvalStatus: 'PENDING',
          description: String(row.description ?? 'Imported via Mock API'),
          sourceChannel: 'BATCH_IMPORT',
          status: 'DRAFT',
          version: 1,
          createdBy: principal.userId,
          createdAt: now,
          updatedAt: now,
          lines: [],
        };
        mockState.transactions.unshift(rec);
        return rec;
      });
      recordAudit(principal, 'transaction.batch_import', 'transactions', null, { count: imported.length });
      return jsonResponse({ ok: true, importedCount: imported.length, items: imported }, 201);
    }

    // Reports & KPIs
    if (method === 'GET' && path === '/api/v1/reports/pnl') {
      return jsonResponse({ ok: true, report: computeMockPnl() });
    }

    if (method === 'GET' && path === '/api/v1/kpis') {
      const pnl = computeMockPnl();
      return jsonResponse({
        ok: true,
        scorecard: {
          organizationId: DEFAULT_ORG_ID,
          periodId: 'MOCK_ALL_POSTED',
          currency: 'IDR',
          summary: {
            netRevenue: pnl.netRevenue,
            totalCosts: pnl.totalCosts,
            operatingProfitEbit: pnl.operatingProfitEbit,
          },
          kpis: CENTRAL_KPI_DICTIONARY.map((def) => ({
            kpiCode: def.kpiCode,
            kpiName: def.kpiName,
            domainGroup: def.domainGroup,
            unit: def.unit,
            value:
              def.kpiCode === 'GROSS_MARGIN_PCT'
                ? pnl.grossMarginPct
                : def.kpiCode === 'OPERATING_MARGIN_PCT'
                  ? pnl.operatingMarginPct
                  : null,
          })),
          generatedAt: new Date().toISOString(),
        },
      });
    }

    // Costing & Allocations
    if (method === 'POST' && path === '/api/v1/costing/calculate') {
      const agg = computeCostAggregation({
        currency: String(body.currency ?? 'IDR'),
        directMaterial: String(body.directMaterial ?? '0'),
        directLabor: String(body.directLabor ?? '0'),
        directExpenses: String(body.directExpenses ?? '0'),
        indirectMaterial: String(body.indirectMaterial ?? '0'),
        indirectLabor: String(body.indirectLabor ?? '0'),
        otherManufacturingOverhead: String(body.otherManufacturingOverhead ?? '0'),
        unitsProduced: body.unitsProduced !== undefined ? String(body.unitsProduced) : undefined,
      });
      return jsonResponse({ ok: true, formulaVersion: 'COST-MOCK-1.0', costAggregation: agg });
    }

    if (method === 'POST' && path === '/api/v1/allocations/run') {
      const receivers = Array.isArray(body.receivers)
        ? (body.receivers as Array<{ receiverId: string; driverQuantity: string }>)
        : [];
      const result = allocateDirect({
        poolId: String(body.poolId ?? 'POOL-MOCK-01'),
        poolAmount: String(body.poolAmount ?? '0'),
        currency: String(body.currency ?? 'IDR'),
        receivers,
      });
      return jsonResponse({ ok: true, allocationRun: result });
    }

    // Budgets, Forecasts, Scenarios
    if (method === 'GET' && path === '/api/v1/budgets') {
      return jsonResponse({ ok: true, items: mockState.budgets });
    }

    if (method === 'POST' && path === '/api/v1/budgets') {
      const created = {
        id: crypto.randomUUID(),
        organizationId: principal.organizationId,
        code: String(body.code ?? `BDG-MOCK-${Date.now()}`),
        name: String(body.name ?? 'Mock Budget'),
        budgetType: String(body.budgetType ?? 'OPEX'),
        method: String(body.method ?? 'DRIVER_BASED'),
        periodId: DEFAULT_PERIOD_ID,
        currencyCode: String(body.currencyCode ?? 'IDR'),
        amount: roundAmount(String(body.amount ?? '0')),
        status: 'DRAFT',
        createdBy: principal.userId,
        createdAt: new Date().toISOString(),
      };
      mockState.budgets.unshift(created);
      return jsonResponse({ ok: true, budget: created }, 201);
    }

    if (method === 'POST' && path === '/api/v1/forecasts/run') {
      const forecastRun = computeForecastSeries({
        historicalActuals: Array.isArray(body.historicalActuals)
          ? (body.historicalActuals as string[])
          : ['100', '110', '120'],
        horizonMonths: Number(body.horizonMonths ?? 6),
        method: (body.method as ForecastMethod) ?? 'MOVING_AVERAGE',
        alpha: body.alpha !== undefined ? String(body.alpha) : undefined,
      });
      return jsonResponse({ ok: true, forecastRun });
    }

    if (method === 'POST' && path === '/api/v1/scenarios/run') {
      const projection = runDeterministicScenario({
        currency: String(body.currency ?? 'IDR'),
        baselineVolume: String(body.baselineVolume ?? '1000'),
        baselinePrice: String(body.baselinePrice ?? '100000'),
        baselineVariableCostPerUnit: String(body.baselineVariableCostPerUnit ?? '50000'),
        baselineFixedCost: String(body.baselineFixedCost ?? '10000000'),
        baselineOpex: String(body.baselineOpex ?? '15000000'),
        baselineDepreciationAmortization: String(body.baselineDepreciationAmortization ?? '0'),
        baselineInterestExpense: String(body.baselineInterestExpense ?? '0'),
        taxRatePct: String(body.taxRatePct ?? '22'),
        openingCash: String(body.openingCash ?? '0'),
        capex: String(body.capex ?? '0'),
        workingCapitalDelta: String(body.workingCapitalDelta ?? '0'),
        volumeChangePct: String(body.volumeChangePct ?? '0'),
        priceChangePct: String(body.priceChangePct ?? '0'),
        materialCostChangePct: String(body.materialCostChangePct ?? '0'),
        opexChangePct: String(body.opexChangePct ?? '0'),
        fxShockPct: String(body.fxShockPct ?? '0'),
      });
      return jsonResponse({ ok: true, deterministicProjection: projection, monteCarlo: null });
    }

    // Offline Outbox Sync
    if (method === 'POST' && path === '/api/v1/sync/operations') {
      const ops = Array.isArray(body.operations) ? (body.operations as Array<Record<string, unknown>>) : [];
      const results = ops.map((op) => ({
        idempotencyKey: String(op.idempotencyKey ?? crypto.randomUUID()),
        entityType: String(op.entityType ?? 'unknown'),
        status: 'ACKED' as const,
        serverVersion: Number(op.baseVersion ?? 1) + 1,
      }));
      recordAudit(principal, 'sync.operations', 'outbox', null, { count: results.length });
      return jsonResponse({ ok: true, processed: results.length, results });
    }

    // AI Analyze Mock Fallback
    if (method === 'POST' && path === '/api/ai/analyze') {
      return jsonResponse({
        ok: true,
        result: {
          executiveSummary: 'Ringkasan mock layer: seluruh angka berasal dari data deterministik workspace.',
          keyFindings: ['Margin kotor dan biaya operasional telah dihitung menggunakan presisi desimal.'],
          recommendedActions: ['Verifikasi variabel input pada modul Costing dan Scenario Studio.'],
          riskFlags: [],
          confidenceNote: 'Mock API Layer Response (Deterministic)',
        },
      });
    }

    // Audit Logs
    if (method === 'GET' && path === '/api/v1/audit-logs') {
      return jsonResponse({ ok: true, organizationId: principal.organizationId, items: mockState.auditLogs });
    }

    return jsonResponse({ ok: false, code: 'NOT_FOUND', message: `Mock route ${method} ${path} belum terdaftar.` }, 404);
  };
}
