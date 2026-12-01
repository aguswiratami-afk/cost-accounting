import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
import { z } from 'zod';
import { AppError } from '../lib/errors.ts';
import { ROLE_DEFINITIONS } from '../lib/rbac.ts';
import type { RoleCode } from '../types/domain.ts';
import {
  ApiAuthHttpError,
  checkAuthRateLimit,
  claimFirstRunApiPasscode,
  createTenantApiKey,
  getApiAuthBootstrapStatus,
  isApiSessionSigningSecretConfigured,
  issueSignedBearerToken,
  listTenantApiKeys,
  requireApiAuth,
  requireApiPermission,
  revokeTenantApiKey,
  verifyApiAdminPasscode,
  type AuthenticatedApiRequest,
} from './apiAuth.ts';
import { getModuleRegistry, detectCircularDependencies } from '../core/readiness/moduleRegistry.ts';
import { runRuntimeVerification } from '../core/readiness/verificationEngine.ts';
import {
  DEFAULT_API_ORG_ID,
  allocateDirect,
  allocateStepDown,
  appendServerAuditLog,
  calcBreakEvenAnalysis,
  calcBudgetAllocation,
  computeCostAggregation,
  computeForecastSeries,
  computeServerKpiReport,
  computeServerPnlReport,
  createServiceContextFromPrincipal,
  executeServerTransactionCreate,
  executeServerTransactionReversal,
  executeServerTransactionTransition,
  getTenantState,
  roundAmount,
  runDeterministicScenario,
  runMonteCarloSimulation,
  type BudgetAllocationBasis,
  type ForecastMethod,
} from './apiStore.ts';

const VALID_ROLES = Object.keys(ROLE_DEFINITIONS) as [RoleCode, ...RoleCode[]];

const ClaimAdminSchema = z.object({
  passcode: z.string().min(8).max(128),
  actorUserId: z.string().trim().min(2).max(80).optional(),
  roleCode: z.enum(VALID_ROLES).optional(),
});

const AuthTokenSchema = z.object({
  passcode: z.string().min(1).max(128),
  actorUserId: z.string().trim().min(2).max(80).optional(),
  roleCode: z.enum(VALID_ROLES).optional(),
  label: z.string().trim().min(1).max(80).optional(),
});

const CreateApiKeySchema = z.object({
  label: z.string().trim().min(2).max(80),
  roleCode: z.enum(VALID_ROLES).default('DATA_API_MANAGER'),
  expiresInDays: z.number().int().min(1).max(365).nullable().optional(),
});

const TransitionBodySchema = z.object({
  reason: z.string().trim().max(400).optional(),
});

const ReversalBodySchema = z.object({
  reversalNumber: z.string().trim().min(3).max(60),
  reversalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().trim().min(3).max(400),
  adjustmentAmount: z.string().trim().optional(),
});

const ImportTransactionsSchema = z.object({
  transactions: z.array(z.record(z.string(), z.unknown())).min(1).max(200),
});

const CostingCalcSchema = z.object({
  currency: z.string().trim().min(3).max(6).default('IDR'),
  directMaterial: z.union([z.string(), z.number()]),
  directLabor: z.union([z.string(), z.number()]),
  directExpenses: z.union([z.string(), z.number()]).default('0'),
  indirectMaterial: z.union([z.string(), z.number()]).default('0'),
  indirectLabor: z.union([z.string(), z.number()]).default('0'),
  otherManufacturingOverhead: z.union([z.string(), z.number()]).default('0'),
  unitsProduced: z.union([z.string(), z.number()]).optional(),
  sellingPricePerUnit: z.union([z.string(), z.number()]).optional(),
  fixedCostForBep: z.union([z.string(), z.number()]).optional(),
  variableCostPerUnitForBep: z.union([z.string(), z.number()]).optional(),
});

const AllocationRunSchema = z.object({
  method: z.enum(['DIRECT', 'STEP_DOWN']).default('DIRECT'),
  currency: z.string().trim().min(3).max(6).default('IDR'),
  poolId: z.string().trim().min(1).default('POOL-OVERHEAD-01'),
  poolAmount: z.union([z.string(), z.number()]).optional(),
  receivers: z
    .array(
      z.object({
        receiverId: z.string().trim().min(1),
        driverQuantity: z.union([z.string(), z.number()]),
      })
    )
    .optional(),
  servicePools: z
    .array(
      z.object({
        poolId: z.string().trim().min(1),
        poolAmount: z.union([z.string(), z.number()]),
        sequence: z.number().int().min(1),
        receivers: z.array(
          z.object({
            receiverId: z.string().trim().min(1),
            driverQuantity: z.union([z.string(), z.number()]),
          })
        ),
      })
    )
    .optional(),
});

const CreateBudgetSchema = z.object({
  code: z.string().trim().min(3).max(40),
  name: z.string().trim().min(3).max(120),
  budgetType: z.string().trim().min(2).max(50).default('OPEX'),
  method: z.string().trim().min(2).max(50).default('DRIVER_BASED'),
  periodId: z.string().trim().min(1).optional(),
  currencyCode: z.string().trim().min(3).max(6).default('IDR'),
  amount: z.union([z.string(), z.number()]),
  allocateTo: z
    .array(
      z.object({
        targetId: z.string().trim().min(1),
        targetName: z.string().trim().min(1),
        driverQuantity: z.union([z.string(), z.number()]),
      })
    )
    .optional(),
  allocationBasis: z.string().trim().default('HEADCOUNT'),
});

const ForecastRunSchema = z.object({
  method: z
    .enum([
      'HISTORICAL_AVERAGE',
      'MOVING_AVERAGE',
      'WEIGHTED_MOVING_AVERAGE',
      'EXPONENTIAL_SMOOTHING',
      'LINEAR_TREND',
      'SEASONAL',
      'DRIVER_BASED',
      'MANAGEMENT_ASSUMPTION',
      'SCENARIO_BASED',
    ])
    .default('MOVING_AVERAGE'),
  horizonMonths: z.number().int().min(1).max(36).default(12),
  historicalActuals: z.array(z.union([z.string(), z.number()])).default([]),
  movingAverageWindow: z.number().int().min(1).max(12).optional(),
  alpha: z.union([z.string(), z.number()]).optional(),
  driverVolumeSeries: z.array(z.union([z.string(), z.number()])).optional(),
  driverUnitRate: z.union([z.string(), z.number()]).optional(),
  fixedBaseline: z.union([z.string(), z.number()]).optional(),
  managementGrowthPct: z.union([z.string(), z.number()]).optional(),
});

const ScenarioRunSchema = z.object({
  currency: z.string().trim().min(3).max(6).default('IDR'),
  baselineVolume: z.union([z.string(), z.number()]),
  baselinePrice: z.union([z.string(), z.number()]),
  baselineVariableCostPerUnit: z.union([z.string(), z.number()]),
  baselineFixedCost: z.union([z.string(), z.number()]),
  baselineOpex: z.union([z.string(), z.number()]),
  baselineDepreciationAmortization: z.union([z.string(), z.number()]).default('0'),
  baselineInterestExpense: z.union([z.string(), z.number()]).default('0'),
  taxRatePct: z.union([z.string(), z.number()]).default('22'),
  openingCash: z.union([z.string(), z.number()]).default('0'),
  capex: z.union([z.string(), z.number()]).default('0'),
  workingCapitalDelta: z.union([z.string(), z.number()]).default('0'),
  volumeChangePct: z.union([z.string(), z.number()]).default('0'),
  priceChangePct: z.union([z.string(), z.number()]).default('0'),
  materialCostChangePct: z.union([z.string(), z.number()]).default('0'),
  opexChangePct: z.union([z.string(), z.number()]).default('0'),
  fxShockPct: z.union([z.string(), z.number()]).default('0'),
  monteCarlo: z
    .object({
      seed: z.number().int().min(1).default(20261130),
      iterations: z.number().int().min(100).max(5000).default(500),
      demandGrowthTriangular: z.object({
        minPct: z.number(),
        modePct: z.number(),
        maxPct: z.number(),
      }),
      materialCostNormal: z.object({ meanPct: z.number(), stdDevPct: z.number() }),
      fxShockNormal: z.object({ meanPct: z.number(), stdDevPct: z.number() }),
    })
    .optional(),
});

const SyncOperationsSchema = z.object({
  operations: z
    .array(
      z.object({
        operationId: z.string().trim().min(1),
        idempotencyKey: z.string().trim().min(1),
        entityType: z.enum(['transaction']),
        entityId: z.string().trim().optional(),
        operation: z.enum(['CREATE', 'SUBMIT']),
        baseVersion: z.number().int().min(0).default(1),
        payload: z.record(z.string(), z.unknown()),
      })
    )
    .min(1)
    .max(100),
});

function handleDomainError(res: Response, err: unknown): void {
  if (err instanceof ApiAuthHttpError) {
    res.status(err.status).json({ ok: false, code: err.code, message: err.message });
    return;
  }
  if (err instanceof AppError) {
    const status =
      err.category === 'AUTHENTICATION'
        ? 401
        : err.category === 'AUTHORIZATION'
          ? 403
          : err.code === 'VAL_POSTED_IMMUTABLE'
            ? 409
            : 400;
    res.status(status).json({
      ok: false,
      code: err.code,
      message: err.userMessage,
    });
    return;
  }
  const message = err instanceof Error ? err.message : 'Permintaan gagal diproses.';
  const status = /not found/i.test(message) ? 404 : /already exists|immutable/i.test(message) ? 409 : 400;
  res.status(status).json({
    ok: false,
    code: status === 404 ? 'NOT_FOUND' : status === 409 ? 'CONFLICT' : 'BAD_REQUEST',
    message,
  });
}

function buildOpenApiSpec() {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Cost Intelligence OS REST API',
      version: '1.0.0',
      description:
        'Enterprise Cost Accounting, Transaction Lifecycle, Financial Planning, Business Intelligence, and Offline Sync API.',
    },
    servers: [{ url: '/api/v1', description: 'Primary Application REST API v1' }],
    components: {
      securitySchemes: {
        BearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'HMAC-SHA256 Token' },
        ApiKeyAuth: { type: 'apiKey', in: 'header', name: 'X-API-Key' },
      },
    },
    paths: {
      '/auth/status': { get: { summary: 'Check API auth bootstrap status' } },
      '/auth/claim-admin': { post: { summary: 'First-run setup to claim server API passcode' } },
      '/auth/token': { post: { summary: 'Issue Bearer token using server API passcode' } },
      '/api-keys': {
        get: { summary: 'List masked tenant API keys', security: [{ BearerAuth: [] }] },
        post: { summary: 'Issue scoped tenant X-API-Key (shown once)', security: [{ BearerAuth: [] }] },
      },
      '/api-keys/{id}': {
        delete: { summary: 'Revoke tenant API key', security: [{ BearerAuth: [] }] },
      },
      '/master-data': { get: { summary: 'Read COA, cost centers, periods, FX rates, classifications' } },
      '/transactions': {
        get: { summary: 'List paginated transactions with status/type/search filters' },
        post: { summary: 'Create validated transaction with Idempotency-Key & decimal precision' },
      },
      '/transactions/import': { post: { summary: 'Batch import and validate multiple transactions' } },
      '/transactions/{id}/submit': { post: { summary: 'Transition DRAFT -> SUBMITTED' } },
      '/transactions/{id}/approve': { post: { summary: 'Transition SUBMITTED -> APPROVED (SoD enforced)' } },
      '/transactions/{id}/post': { post: { summary: 'Transition APPROVED -> POSTED (immutable)' } },
      '/transactions/{id}/reverse': { post: { summary: 'Create linked reversal for POSTED transaction' } },
      '/costing/calculate': { post: { summary: 'Compute direct/prime/conversion/unit cost & BEP' } },
      '/allocations/run': { post: { summary: 'Run Direct or Step-Down cost pool allocation with reconciliation' } },
      '/reports/pnl': { get: { summary: 'Compute live Management P&L from posted ledger' } },
      '/kpis': { get: { summary: 'Compute Central KPI Dictionary metrics from ledger & budgets' } },
      '/budgets': {
        get: { summary: 'List organization budgets' },
        post: { summary: 'Create budget with optional driver-based allocation reconciliation' },
      },
      '/forecasts/run': { post: { summary: 'Execute 9-method rolling statistical/driver forecast' } },
      '/scenarios/run': { post: { summary: 'Run deterministic what-if & seeded Monte Carlo simulation' } },
      '/sync/operations': { post: { summary: 'Idempotent offline outbox sync (rejects stale versions)' } },
      '/audit-logs': { get: { summary: 'Read append-only API audit trail (audit:read)' } },
      '/system/modules': {
        get: { summary: 'Read the enterprise module registry catalog (audit:read)' },
      },
      '/system/readiness': {
        get: { summary: 'Read registry and dependency readiness summary (audit:read)' },
      },
      '/system/verify': {
        post: { summary: 'Run authenticated runtime readiness checks (audit:read)' },
      },
    },
  };
}

export function createApiV1Router() {
  const router = express.Router();

  // Security headers for all v1 API responses
  router.use((_req: Request, res: Response, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Public API Discovery & OpenAPI Spec
  router.get('/', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      name: 'Cost Intelligence OS API',
      version: 'v1',
      openApiSpec: '/api/v1/openapi.json',
      auth: {
        bearerEndpoint: 'POST /api/v1/auth/token',
        headerOptions: ['Authorization: Bearer <token>', 'X-API-Key: <ck_live_...>'],
      },
      endpoints: Object.keys(buildOpenApiSpec().paths).map((p) => `/api/v1${p}`),
    });
  });

  router.get('/openapi.json', (_req: Request, res: Response) => {
    res.json(buildOpenApiSpec());
  });

  // Auth Bootstrap & Token Issuance (Rate-Limited)
  router.get('/auth/status', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      ...getApiAuthBootstrapStatus(),
    });
  });

  router.post('/auth/claim-admin', (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkAuthRateLimit(`claim:${clientIp}`)) {
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        message: 'Terlalu banyak percobaan. Coba lagi sebentar.',
      });
      return;
    }

    const parsed = ClaimAdminSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        code: 'VAL_INVALID_INPUT',
        message: 'Passcode minimal 8 karakter diperlukan.',
        details: parsed.error.issues.map((i) => i.message),
      });
      return;
    }

    try {
      const actorUserId = parsed.data.actorUserId ?? 'admin';
      const roleCode: RoleCode = parsed.data.roleCode ?? 'ORGANIZATION_OWNER';
      const claim = claimFirstRunApiPasscode(parsed.data.passcode, actorUserId);
      const issued = issueSignedBearerToken({
        userId: actorUserId,
        organizationId: DEFAULT_API_ORG_ID,
        roleCode,
        label: 'Initial Admin Session',
      });
      res.status(201).json({
        ok: true,
        ...claim,
        token: issued.token,
        tokenType: 'Bearer',
        expiresIn: issued.expiresIn,
        expiresAt: issued.expiresAt,
        organizationId: DEFAULT_API_ORG_ID,
        roleCode,
      });
    } catch (err) {
      handleDomainError(res, err);
    }
  });

  router.post('/auth/token', (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkAuthRateLimit(`token:${clientIp}`)) {
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        message: 'Terlalu banyak percobaan autentikasi. Tunggu 1 menit.',
      });
      return;
    }

    const parsed = AuthTokenSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        code: 'VAL_INVALID_INPUT',
        message: 'Passcode autentikasi diperlukan.',
      });
      return;
    }

    const status = getApiAuthBootstrapStatus();
    if (status.bootstrapRequired) {
      res.status(409).json({
        ok: false,
        code: 'API_BOOTSTRAP_REQUIRED',
        message:
          'Passcode admin API belum diklaim. Gunakan POST /api/v1/auth/claim-admin atau konfigurasi API_MASTER_KEY di server.',
      });
      return;
    }

    if (!verifyApiAdminPasscode(parsed.data.passcode)) {
      res.status(401).json({
        ok: false,
        code: 'AUTH_INVALID_PASSCODE',
        message: 'Passcode API tidak valid.',
      });
      return;
    }

    const actorUserId = parsed.data.actorUserId ?? 'admin';
    const roleCode: RoleCode = parsed.data.roleCode ?? 'ORGANIZATION_OWNER';
    const issued = issueSignedBearerToken({
      userId: actorUserId,
      organizationId: DEFAULT_API_ORG_ID,
      roleCode,
      label: parsed.data.label ?? `Session (${roleCode})`,
    });

    res.json({
      ok: true,
      token: issued.token,
      tokenType: 'Bearer',
      expiresIn: issued.expiresIn,
      expiresAt: issued.expiresAt,
      organizationId: DEFAULT_API_ORG_ID,
      roleCode,
    });
  });

  // All routes below require valid Bearer token or X-API-Key
  router.use(requireApiAuth);

  // Per-Tenant API Key Lifecycle (integrations:manage)
  router.get(
    '/api-keys',
    requireApiPermission('integrations:manage'),
    (req: AuthenticatedApiRequest, res: Response) => {
      const principal = req.apiPrincipal!;
      res.json({
        ok: true,
        organizationId: principal.organizationId,
        keys: listTenantApiKeys(principal.organizationId),
      });
    }
  );

  router.post(
    '/api-keys',
    requireApiPermission('integrations:manage'),
    (req: AuthenticatedApiRequest, res: Response) => {
      const principal = req.apiPrincipal!;
      const parsed = CreateApiKeySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          ok: false,
          code: 'VAL_INVALID_API_KEY_REQUEST',
          message: 'Parameter pembuatan API key tidak valid.',
          details: parsed.error.issues.map((i) => i.message),
        });
        return;
      }

      const { record, rawKey } = createTenantApiKey({
        organizationId: principal.organizationId,
        label: parsed.data.label,
        roleCode: parsed.data.roleCode,
        createdBy: principal.userId,
        expiresInDays: parsed.data.expiresInDays ?? null,
      });

      const state = getTenantState(principal.organizationId);
      appendServerAuditLog(state, {
        actorUserId: principal.userId,
        actorRole: principal.roleCode,
        action: 'api_key.create',
        resourceType: 'api_keys',
        resourceId: record.id,
        status: 'SUCCESS',
        metadata: { label: record.label, scopedRole: record.roleCode, keyPrefix: record.keyPrefix },
      });

      res.status(201).json({
        ok: true,
        apiKey: record,
        rawKey,
        warning:
          'Simpan rawKey ini sekarang. Nilai kunci rahasia hanya ditampilkan satu kali dan tidak dapat dibaca kembali.',
      });
    }
  );

  router.delete(
    '/api-keys/:id',
    requireApiPermission('integrations:manage'),
    (req: AuthenticatedApiRequest, res: Response) => {
      const principal = req.apiPrincipal!;
      const revoked = revokeTenantApiKey(principal.organizationId, String(req.params.id));
      if (!revoked) {
        res.status(404).json({
          ok: false,
          code: 'NOT_FOUND',
          message: 'API key tidak ditemukan pada organisasi ini.',
        });
        return;
      }

      const state = getTenantState(principal.organizationId);
      appendServerAuditLog(state, {
        actorUserId: principal.userId,
        actorRole: principal.roleCode,
        action: 'api_key.revoke',
        resourceType: 'api_keys',
        resourceId: revoked.id,
        status: 'SUCCESS',
        metadata: { keyPrefix: revoked.keyPrefix },
      });

      res.json({ ok: true, apiKey: revoked });
    }
  );

  // Master Data Catalog
  router.get(
    '/master-data',
    requireApiPermission('master_data:read'),
    (req: AuthenticatedApiRequest, res: Response) => {
      const principal = req.apiPrincipal!;
      const state = getTenantState(principal.organizationId);
      res.json({ ok: true, data: state.catalog });
    }
  );

  // Transactions Read + Filtering + Pagination
  router.get(
    '/transactions',
    requireApiPermission('financial:read'),
    (req: AuthenticatedApiRequest, res: Response) => {
      const principal = req.apiPrincipal!;
      const state = getTenantState(principal.organizationId);

      const statusFilter = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : '';
      const typeFilter = typeof req.query.type === 'string' ? req.query.type.toUpperCase() : '';
      const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
      const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
      const offset = Math.max(Number(req.query.offset) || 0, 0);

      const filtered = state.transactions.filter((tx) => {
        if (statusFilter && tx.status !== statusFilter) return false;
        if (typeFilter && tx.transactionType !== typeFilter && tx.classificationCode !== typeFilter) {
          return false;
        }
        if (
          search &&
          !tx.transactionNumber.toLowerCase().includes(search) &&
          !tx.description.toLowerCase().includes(search)
        ) {
          return false;
        }
        return true;
      });

      res.json({
        ok: true,
        organizationId: principal.organizationId,
        total: filtered.length,
        limit,
        offset,
        items: filtered.slice(offset, offset + limit),
      });
    }
  );

  // Create Transaction (with Idempotency-Key & decimal validation)
  router.post(
    '/transactions',
    requireApiPermission('financial:write'),
    (req: AuthenticatedApiRequest, res: Response) => {
      const principal = req.apiPrincipal!;
      const state = getTenantState(principal.organizationId);
      const ctx = createServiceContextFromPrincipal(principal);

      const headerIdempotency = req.header('idempotency-key')?.trim();
      const bodyPayload =
        typeof req.body === 'object' && req.body !== null && !Array.isArray(req.body)
          ? { ...(req.body as Record<string, unknown>) }
          : null;

      if (!bodyPayload) {
        res.status(400).json({
          ok: false,
          code: 'VAL_INVALID_JSON',
          message: 'Body JSON transaksi tidak valid.',
        });
        return;
      }

      if (headerIdempotency && !bodyPayload.idempotencyKey) {
        bodyPayload.idempotencyKey = headerIdempotency;
      }

      try {
        const result = executeServerTransactionCreate(state, ctx, bodyPayload);
        appendServerAuditLog(state, {
          actorUserId: principal.userId,
          actorRole: principal.roleCode,
          action: result.duplicate ? 'transaction.idempotent_replay' : 'transaction.create',
          resourceType: 'transactions',
          resourceId: result.record.id,
          status: 'SUCCESS',
          metadata: {
            transactionNumber: result.record.transactionNumber,
            netAmount: result.record.netAmount,
            currency: result.record.currencyCode,
            duplicate: result.duplicate,
          },
        });
        res.status(result.duplicate ? 200 : 201).json({
          ok: true,
          idempotentReplay: result.duplicate,
          transaction: result.record,
        });
      } catch (err) {
        handleDomainError(res, err);
      }
    }
  );

  // Batch Import Transactions
  router.post(
    '/transactions/import',
    requireApiPermission('financial:write'),
    (req: AuthenticatedApiRequest, res: Response) => {
      const principal = req.apiPrincipal!;
      const state = getTenantState(principal.organizationId);
      const ctx = createServiceContextFromPrincipal(principal);

      const parsed = ImportTransactionsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          ok: false,
          code: 'VAL_IMPORT_PAYLOAD',
          message: 'Payload import membutuhkan array "transactions" (1–200 baris).',
        });
        return;
      }

      const committed: unknown[] = [];
      const errors: Array<{ index: number; message: string }> = [];

      parsed.data.transactions.forEach((row, index) => {
        try {
          const out = executeServerTransactionCreate(state, ctx, row);
          committed.push(out.record);
        } catch (err) {
          errors.push({
            index,
            message: err instanceof Error ? err.message : 'Row validation failed',
          });
        }
      });

      appendServerAuditLog(state, {
        actorUserId: principal.userId,
        actorRole: principal.roleCode,
        action: 'transaction.batch_import',
        resourceType: 'transactions',
        resourceId: null,
        status: errors.length === 0 ? 'SUCCESS' : 'FAILED',
        metadata: { committedCount: committed.length, errorCount: errors.length },
      });

      res.status(errors.length > 0 && committed.length === 0 ? 400 : 201).json({
        ok: errors.length === 0 || committed.length > 0,
        committedCount: committed.length,
        errorCount: errors.length,
        committed,
        errors,
      });
    }
  );

  // Transaction Workflow Transitions (Submit / Approve / Post / Reverse)
  router.post(
    '/transactions/:id/submit',
    requireApiPermission('financial:write'),
    (req: AuthenticatedApiRequest, res: Response) => {
      const principal = req.apiPrincipal!;
      const state = getTenantState(principal.organizationId);
      const ctx = createServiceContextFromPrincipal(principal);
      const body = TransitionBodySchema.safeParse(req.body ?? {});
      try {
        const updated = executeServerTransactionTransition(
          state,
          ctx,
          String(req.params.id),
          'SUBMITTED',
          body.success ? body.data.reason : undefined
        );
        appendServerAuditLog(state, {
          actorUserId: principal.userId,
          actorRole: principal.roleCode,
          action: 'transaction.submit',
          resourceType: 'transactions',
          resourceId: updated.id,
          status: 'SUCCESS',
          metadata: { transactionNumber: updated.transactionNumber },
        });
        res.json({ ok: true, transaction: updated });
      } catch (err) {
        handleDomainError(res, err);
      }
    }
  );

  router.post(
    '/transactions/:id/approve',
    requireApiPermission('financial:approve'),
    (req: AuthenticatedApiRequest, res: Response) => {
      const principal = req.apiPrincipal!;
      const state = getTenantState(principal.organizationId);
      const ctx = createServiceContextFromPrincipal(principal);
      const body = TransitionBodySchema.safeParse(req.body ?? {});
      try {
        const updated = executeServerTransactionTransition(
          state,
          ctx,
          String(req.params.id),
          'APPROVED',
          body.success ? body.data.reason : undefined
        );
        appendServerAuditLog(state, {
          actorUserId: principal.userId,
          actorRole: principal.roleCode,
          action: 'transaction.approve',
          resourceType: 'transactions',
          resourceId: updated.id,
          status: 'SUCCESS',
          metadata: { transactionNumber: updated.transactionNumber },
        });
        res.json({ ok: true, transaction: updated });
      } catch (err) {
        handleDomainError(res, err);
      }
    }
  );

  router.post(
    '/transactions/:id/post',
    requireApiPermission('financial:approve'),
    (req: AuthenticatedApiRequest, res: Response) => {
      const principal = req.apiPrincipal!;
      const state = getTenantState(principal.organizationId);
      const ctx = createServiceContextFromPrincipal(principal);
      const body = TransitionBodySchema.safeParse(req.body ?? {});
      try {
        const updated = executeServerTransactionTransition(
          state,
          ctx,
          String(req.params.id),
          'POSTED',
          body.success ? body.data.reason : undefined
        );
        appendServerAuditLog(state, {
          actorUserId: principal.userId,
          actorRole: principal.roleCode,
          action: 'transaction.post',
          resourceType: 'transactions',
          resourceId: updated.id,
          status: 'SUCCESS',
          metadata: { transactionNumber: updated.transactionNumber },
        });
        res.json({ ok: true, transaction: updated });
      } catch (err) {
        handleDomainError(res, err);
      }
    }
  );

  router.post(
    '/transactions/:id/reverse',
    requireApiPermission('financial:approve'),
    (req: AuthenticatedApiRequest, res: Response) => {
      const principal = req.apiPrincipal!;
      const state = getTenantState(principal.organizationId);
      const ctx = createServiceContextFromPrincipal(principal);
      const parsed = ReversalBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          ok: false,
          code: 'VAL_REVERSAL_INVALID',
          message: 'Field reversalNumber, reversalDate (YYYY-MM-DD), dan reason wajib diisi.',
        });
        return;
      }

      try {
        const result = executeServerTransactionReversal(
          state,
          ctx,
          String(req.params.id),
          parsed.data
        );
        appendServerAuditLog(state, {
          actorUserId: principal.userId,
          actorRole: principal.roleCode,
          action: 'transaction.reverse',
          resourceType: 'transactions',
          resourceId: result.original.id,
          status: 'SUCCESS',
          metadata: {
            originalNumber: result.original.transactionNumber,
            reversalNumber: result.reversal.transactionNumber,
          },
        });
        res.status(201).json({ ok: true, ...result });
      } catch (err) {
        handleDomainError(res, err);
      }
    }
  );

  // Cost Accounting & BEP Calculation
  router.post(
    '/costing/calculate',
    requireApiPermission('costing:calculate'),
    (req: AuthenticatedApiRequest, res: Response) => {
      const principal = req.apiPrincipal!;
      const parsed = CostingCalcSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          ok: false,
          code: 'VAL_COSTING_INPUT',
          message: 'Input kalkulasi biaya tidak valid.',
          details: parsed.error.issues.map((i) => i.message),
        });
        return;
      }

      try {
        const agg = computeCostAggregation(parsed.data);
        let bep = null;
        if (
          parsed.data.sellingPricePerUnit !== undefined &&
          parsed.data.fixedCostForBep !== undefined &&
          parsed.data.variableCostPerUnitForBep !== undefined
        ) {
          bep = calcBreakEvenAnalysis({
            fixedCost: parsed.data.fixedCostForBep,
            sellingPricePerUnit: parsed.data.sellingPricePerUnit,
            variableCostPerUnit: parsed.data.variableCostPerUnitForBep,
            actualUnits: parsed.data.unitsProduced,
          });
        }

        const state = getTenantState(principal.organizationId);
        appendServerAuditLog(state, {
          actorUserId: principal.userId,
          actorRole: principal.roleCode,
          action: 'costing.calculate',
          resourceType: 'costing_runs',
          resourceId: null,
          status: 'SUCCESS',
          metadata: { totalCost: agg.totalCost, currency: agg.currency },
        });

        res.json({
          ok: true,
          formulaVersion: 'COST-AGG-1.0',
          costAggregation: agg,
          breakEvenAnalysis: bep,
        });
      } catch (err) {
        handleDomainError(res, err);
      }
    }
  );

  // Cost Pool Allocation & Reconciliation
  router.post(
    '/allocations/run',
    requireApiPermission('costing:calculate'),
    (req: AuthenticatedApiRequest, res: Response) => {
      const principal = req.apiPrincipal!;
      const parsed = AllocationRunSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          ok: false,
          code: 'VAL_ALLOCATION_INPUT',
          message: 'Input alokasi biaya tidak valid.',
          details: parsed.error.issues.map((i) => i.message),
        });
        return;
      }

      try {
        const result =
          parsed.data.method === 'STEP_DOWN'
            ? allocateStepDown({
                currency: parsed.data.currency,
                servicePools: parsed.data.servicePools ?? [],
              })
            : allocateDirect({
                poolId: parsed.data.poolId,
                poolAmount: parsed.data.poolAmount ?? '0',
                currency: parsed.data.currency,
                receivers: parsed.data.receivers ?? [],
              });

        const state = getTenantState(principal.organizationId);
        appendServerAuditLog(state, {
          actorUserId: principal.userId,
          actorRole: principal.roleCode,
          action: 'allocation.run',
          resourceType: 'allocations',
          resourceId: null,
          status: 'SUCCESS',
          metadata: {
            method: result.method,
            totalPoolAmount: result.totalPoolAmount,
            reconciliationVariance: result.reconciliationVariance,
          },
        });

        res.json({ ok: true, allocationRun: result });
      } catch (err) {
        handleDomainError(res, err);
      }
    }
  );

  // Live Management P&L Report
  router.get(
    '/reports/pnl',
    requireApiPermission('financial:read'),
    (req: AuthenticatedApiRequest, res: Response) => {
      const principal = req.apiPrincipal!;
      const state = getTenantState(principal.organizationId);
      const periodId = typeof req.query.periodId === 'string' ? req.query.periodId : undefined;
      const report = computeServerPnlReport(state, periodId);
      res.json({ ok: true, report });
    }
  );

  // Central KPI Dictionary & Live Scorecard
  router.get(
    '/kpis',
    requireApiPermission('intelligence:read'),
    (req: AuthenticatedApiRequest, res: Response) => {
      const principal = req.apiPrincipal!;
      const state = getTenantState(principal.organizationId);
      const periodId = typeof req.query.periodId === 'string' ? req.query.periodId : undefined;
      const scorecard = computeServerKpiReport(state, periodId);
      res.json({ ok: true, scorecard });
    }
  );

  // Budgets CRUD + Pool Allocation
  router.get(
    '/budgets',
    requireApiPermission('planning:read'),
    (req: AuthenticatedApiRequest, res: Response) => {
      const principal = req.apiPrincipal!;
      const state = getTenantState(principal.organizationId);
      res.json({ ok: true, items: state.budgets });
    }
  );

  router.post(
    '/budgets',
    requireApiPermission('planning:write'),
    (req: AuthenticatedApiRequest, res: Response) => {
      const principal = req.apiPrincipal!;
      const state = getTenantState(principal.organizationId);
      const parsed = CreateBudgetSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          ok: false,
          code: 'VAL_BUDGET_INPUT',
          message: 'Input pembuatan budget tidak valid.',
          details: parsed.error.issues.map((i) => i.message),
        });
        return;
      }

      try {
        const formattedAmount = roundAmount(parsed.data.amount);
        const allocation =
          parsed.data.allocateTo && parsed.data.allocateTo.length > 0
            ? calcBudgetAllocation({
                poolAmount: formattedAmount,
                basis: parsed.data.allocationBasis as BudgetAllocationBasis,
                targets: parsed.data.allocateTo,
                currency: parsed.data.currencyCode,
              })
            : null;

        const created = {
          id: crypto.randomUUID(),
          organizationId: principal.organizationId,
          code: parsed.data.code,
          name: parsed.data.name,
          budgetType: parsed.data.budgetType,
          method: parsed.data.method,
          periodId: parsed.data.periodId ?? state.catalog.periods[0].id,
          currencyCode: parsed.data.currencyCode.toUpperCase(),
          amount: formattedAmount,
          status: 'DRAFT' as const,
          createdBy: principal.userId,
          createdAt: new Date().toISOString(),
        };
        state.budgets.unshift(created);

        appendServerAuditLog(state, {
          actorUserId: principal.userId,
          actorRole: principal.roleCode,
          action: 'budget.create',
          resourceType: 'budgets',
          resourceId: created.id,
          status: 'SUCCESS',
          metadata: { code: created.code, amount: created.amount },
        });

        res.status(201).json({ ok: true, budget: created, allocation });
      } catch (err) {
        handleDomainError(res, err);
      }
    }
  );

  // Rolling Forecast Run
  router.post(
    '/forecasts/run',
    requireApiPermission('planning:write'),
    (req: AuthenticatedApiRequest, res: Response) => {
      const principal = req.apiPrincipal!;
      const parsed = ForecastRunSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          ok: false,
          code: 'VAL_FORECAST_INPUT',
          message: 'Parameter forecast tidak valid.',
          details: parsed.error.issues.map((i) => i.message),
        });
        return;
      }

      try {
        const result = computeForecastSeries({
          historicalActuals: parsed.data.historicalActuals,
          horizonMonths: parsed.data.horizonMonths,
          method: parsed.data.method as ForecastMethod,
          movingAverageWindow: parsed.data.movingAverageWindow,
          alpha: parsed.data.alpha,
          driverVolumeSeries: parsed.data.driverVolumeSeries,
          driverUnitRate: parsed.data.driverUnitRate,
          fixedBaseline: parsed.data.fixedBaseline,
          managementGrowthPct: parsed.data.managementGrowthPct,
        });

        const state = getTenantState(principal.organizationId);
        appendServerAuditLog(state, {
          actorUserId: principal.userId,
          actorRole: principal.roleCode,
          action: 'forecast.run',
          resourceType: 'forecasts',
          resourceId: null,
          status: 'SUCCESS',
          metadata: { method: result.method, horizonMonths: parsed.data.horizonMonths },
        });

        res.json({ ok: true, forecastRun: result });
      } catch (err) {
        handleDomainError(res, err);
      }
    }
  );

  // Deterministic Scenario + Seeded Monte Carlo
  router.post(
    '/scenarios/run',
    requireApiPermission('planning:write'),
    (req: AuthenticatedApiRequest, res: Response) => {
      const principal = req.apiPrincipal!;
      const parsed = ScenarioRunSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          ok: false,
          code: 'VAL_SCENARIO_INPUT',
          message: 'Parameter simulasi skenario tidak valid.',
          details: parsed.error.issues.map((i) => i.message),
        });
        return;
      }

      try {
        const { monteCarlo, ...driverInputs } = parsed.data;
        const projection = runDeterministicScenario(driverInputs);
        const monteCarloResult = monteCarlo
          ? runMonteCarloSimulation({
              baseInput: driverInputs,
              ...monteCarlo,
            })
          : null;

        const state = getTenantState(principal.organizationId);
        appendServerAuditLog(state, {
          actorUserId: principal.userId,
          actorRole: principal.roleCode,
          action: 'scenario.run',
          resourceType: 'scenarios',
          resourceId: null,
          status: 'SUCCESS',
          metadata: {
            netProfit: projection.netProfit,
            hasMonteCarlo: Boolean(monteCarloResult),
          },
        });

        res.json({
          ok: true,
          deterministicProjection: projection,
          monteCarlo: monteCarloResult,
        });
      } catch (err) {
        handleDomainError(res, err);
      }
    }
  );

  // Idempotent Offline Sync Endpoint (Anti-LWW / Optimistic Concurrency)
  router.post(
    '/sync/operations',
    requireApiPermission('financial:write'),
    (req: AuthenticatedApiRequest, res: Response) => {
      const principal = req.apiPrincipal!;
      const state = getTenantState(principal.organizationId);
      const ctx = createServiceContextFromPrincipal(principal);

      const parsed = SyncOperationsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          ok: false,
          code: 'VAL_SYNC_PAYLOAD',
          message: 'Payload sync operations tidak valid.',
        });
        return;
      }

      const results = parsed.data.operations.map((op) => {
        const cached = state.idempotencyCache.get(op.idempotencyKey);
        if (cached) {
          return {
            operationId: op.operationId,
            status: 'IDEMPOTENT_REPLAY',
            result: cached.body,
          };
        }

        try {
          if (op.operation === 'CREATE') {
            const created = executeServerTransactionCreate(state, ctx, {
              ...op.payload,
              idempotencyKey: op.idempotencyKey,
              sourceChannel: 'OFFLINE_SYNC',
            });
            state.idempotencyCache.set(op.idempotencyKey, {
              statusCode: 201,
              body: created.record,
              createdAt: new Date().toISOString(),
            });
            return {
              operationId: op.operationId,
              status: 'ACKED',
              entityId: created.record.id,
              version: created.record.version,
            };
          }

          const targetId = op.entityId ?? '';
          const existing = state.transactions.find((t) => t.id === targetId);
          if (!existing) {
            return {
              operationId: op.operationId,
              status: 'FAILED',
              code: 'NOT_FOUND',
              message: `Transaksi "${targetId}" tidak ditemukan.`,
            };
          }
          if (existing.status === 'POSTED') {
            return {
              operationId: op.operationId,
              status: 'CONFLICT',
              code: 'VAL_POSTED_IMMUTABLE',
              message: 'Transaksi POSTED bersifat immutable dan tidak dapat ditimpa.',
            };
          }
          if (existing.version !== op.baseVersion) {
            return {
              operationId: op.operationId,
              status: 'CONFLICT',
              code: 'SYNC_STALE_VERSION',
              message: `Versi konflik: client baseVersion=${op.baseVersion}, server version=${existing.version}.`,
            };
          }

          const updated = executeServerTransactionTransition(state, ctx, targetId, 'SUBMITTED');
          state.idempotencyCache.set(op.idempotencyKey, {
            statusCode: 200,
            body: updated,
            createdAt: new Date().toISOString(),
          });
          return {
            operationId: op.operationId,
            status: 'ACKED',
            entityId: updated.id,
            version: updated.version,
          };
        } catch (err) {
          return {
            operationId: op.operationId,
            status: 'FAILED',
            message: err instanceof Error ? err.message : 'Sync operation failed',
          };
        }
      });

      appendServerAuditLog(state, {
        actorUserId: principal.userId,
        actorRole: principal.roleCode,
        action: 'sync.operations',
        resourceType: 'sync_operations',
        resourceId: null,
        status: 'SUCCESS',
        metadata: { count: results.length },
      });

      res.json({ ok: true, results });
    }
  );

  // Append-Only Audit Logs Read (audit:read)
  router.get(
    '/audit-logs',
    requireApiPermission('audit:read'),
    (req: AuthenticatedApiRequest, res: Response) => {
      const principal = req.apiPrincipal!;
      const state = getTenantState(principal.organizationId);
      const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
      res.json({
        ok: true,
        organizationId: principal.organizationId,
        items: state.auditLogs.slice(0, limit),
      });
    }
  );

  router.get(
    '/system/modules',
    requireApiPermission('audit:read'),
    (req: AuthenticatedApiRequest, res: Response) => {
      const principal = req.apiPrincipal!;
      res.json({
        ok: true,
        organizationId: principal.organizationId,
        modules: getModuleRegistry(),
      });
    }
  );

  router.get(
    '/system/readiness',
    requireApiPermission('audit:read'),
    (req: AuthenticatedApiRequest, res: Response) => {
      const principal = req.apiPrincipal!;
      const modules = getModuleRegistry();
      const registeredIds = new Set(modules.map((module) => module.moduleId));
      const missingDependencies = modules.flatMap((module) =>
        module.dependencies
          .filter((dependency) => !registeredIds.has(dependency))
          .map((dependency) => ({
            moduleId: module.moduleId,
            dependency,
            status: 'MISSING' as const,
          }))
      );
      res.json({
        ok: true,
        organizationId: principal.organizationId,
        environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? 'unknown',
        moduleCount: modules.length,
        registeredModuleCount: modules.filter((module) => module.registered).length,
        missingDependencies,
        circularDependencies: detectCircularDependencies(modules),
        operationalStatus: 'NOT_TESTED',
        evidencePersistence: 'NOT_CONFIGURED',
      });
    }
  );

  router.post(
    '/system/verify',
    requireApiPermission('audit:read'),
    (req: AuthenticatedApiRequest, res: Response) => {
      const principal = req.apiPrincipal!;
      const clientIp = req.ip || 'unknown';
      if (!checkAuthRateLimit(`readiness:${principal.organizationId}:${clientIp}`)) {
        res.status(429).json({
          ok: false,
          code: 'RATE_LIMITED',
          message: 'Terlalu banyak pemeriksaan kesiapan. Coba lagi sebentar.',
        });
        return;
      }

      res.json({
        ok: true,
        report: runRuntimeVerification({
          organizationId: principal.organizationId,
          userId: principal.userId,
          roleCode: principal.roleCode,
          environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? 'unknown',
          sessionSigningSecretConfigured: isApiSessionSigningSecretConfigured(),
        }),
      });
    }
  );

  return router;
}
