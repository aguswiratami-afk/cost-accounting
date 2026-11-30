import test from 'node:test';
import assert from 'node:assert/strict';
import { createCostOsApi, resetMockApiState } from '../src/api/index.ts';
import { AppError } from '../src/lib/errors.ts';

test('src/api mock transport handles health, auth bootstrap, scoped API keys, and revocation', async () => {
  resetMockApiState();
  const api = createCostOsApi({ mode: 'mock' });

  const health = await api.health.check();
  assert.equal(health.ok, true);
  assert.equal(health.service, 'cost-intelligence-os-mock');

  const discovery = await api.health.getDiscovery();
  assert.equal(discovery.ok, true);
  assert.ok(discovery.endpoints.includes('/api/v1/transactions'));

  const initialStatus = await api.auth.getStatus();
  assert.equal(initialStatus.bootstrapRequired, true);

  const claimed = await api.auth.claimAdmin({
    passcode: 'MockSecret123!',
    actorUserId: 'maker-user',
    roleCode: 'ORGANIZATION_OWNER',
  });
  assert.equal(claimed.ok, true);
  assert.ok(claimed.token.startsWith('mock_tok_'));

  const afterStatus = await api.auth.getStatus();
  assert.equal(afterStatus.bootstrapRequired, false);

  const createdKey = await api.apiKeys.create({
    label: 'Mock ERP Connector',
    roleCode: 'DATA_API_MANAGER',
  });
  assert.equal(createdKey.ok, true);
  assert.ok(createdKey.rawKey.startsWith('ck_live_mock_'));

  const keysList = await api.apiKeys.list();
  assert.equal(keysList.keys.length, 1);
  assert.equal(keysList.keys[0].active, true);

  const keyClient = createCostOsApi({ mode: 'mock' });
  keyClient.setApiKey(createdKey.rawKey);
  const masterData = await keyClient.masterData.getCatalog();
  assert.equal(masterData.ok, true);

  await api.apiKeys.revoke(createdKey.apiKey.id);
  await assert.rejects(
    () => keyClient.masterData.getCatalog(),
    (err: unknown) => err instanceof AppError && err.category === 'AUTHENTICATION'
  );
});

test('src/api mock transport enforces idempotency, SoD workflow, RBAC, and decimal financial engines', async () => {
  resetMockApiState();
  const makerApi = createCostOsApi({ mode: 'mock' });
  await makerApi.auth.claimAdmin({
    passcode: 'MockSecret123!',
    actorUserId: 'maker-user',
    roleCode: 'FINANCE_MANAGER',
  });

  const checkerApi = createCostOsApi({ mode: 'mock' });
  await checkerApi.auth.issueToken({
    passcode: 'MockSecret123!',
    actorUserId: 'checker-user',
    roleCode: 'CFO_FINANCE_DIRECTOR',
  });

  const viewerApi = createCostOsApi({ mode: 'mock' });
  await viewerApi.auth.issueToken({
    passcode: 'MockSecret123!',
    actorUserId: 'viewer-user',
    roleCode: 'VIEWER',
  });

  // RBAC: VIEWER cannot write transactions
  await assert.rejects(
    () =>
      viewerApi.transactions.create({
        transactionNumber: 'TRX-DENIED',
        transactionType: 'EXPENSE',
        classificationCode: 'OPERATING_EXPENSE',
        originalAmount: '500000',
      }),
    (err: unknown) => err instanceof AppError && err.category === 'AUTHORIZATION'
  );

  // Idempotent create
  const idemKey = 'idem-mock-tx-001';
  const create1 = await makerApi.transactions.create(
    {
      transactionNumber: 'TRX-MOCK-IDEM-1',
      transactionType: 'EXPENSE',
      classificationCode: 'OPERATING_EXPENSE',
      originalAmount: '15000000',
    },
    idemKey
  );
  assert.equal(create1.idempotentReplay, false);

  const create2 = await makerApi.transactions.create(
    {
      transactionNumber: 'TRX-MOCK-IDEM-1',
      transactionType: 'EXPENSE',
      classificationCode: 'OPERATING_EXPENSE',
      originalAmount: '15000000',
    },
    idemKey
  );
  assert.equal(create2.idempotentReplay, true);
  assert.equal(create2.transaction.id, create1.transaction.id);

  const txId = String(create1.transaction.id);
  await makerApi.transactions.submit(txId);

  // SoD: maker cannot approve own transaction
  await assert.rejects(
    () => makerApi.transactions.approve(txId),
    (err: unknown) => err instanceof AppError && err.code === 'AUTHZ_SOD_VIOLATION'
  );

  // Checker approves and posts
  await checkerApi.transactions.approve(txId);
  const posted = (await checkerApi.transactions.post(txId)) as {
    ok: boolean;
    transaction: { status: string };
  };
  assert.equal(posted.transaction.status, 'POSTED');

  // Costing, Allocations, Planning, Reports, KPIs, Sync, Audit, AI fallback
  const pnl = await makerApi.reports.getPnl();
  assert.equal(pnl.ok, true);
  assert.ok(Number(pnl.report.netRevenue) > 0);

  const kpis = await makerApi.kpis.getScorecard();
  assert.equal(kpis.ok, true);

  const costing = (await makerApi.costing.calculate({
    currency: 'IDR',
    directMaterial: '50000000',
    directLabor: '20000000',
    unitsProduced: '1000',
  })) as { ok: boolean; costAggregation: { costPerUnit: string } };
  assert.equal(costing.ok, true);
  assert.equal(Number(costing.costAggregation.costPerUnit), 70000);

  const alloc = (await makerApi.allocations.run({
    poolId: 'POOL-TEST',
    poolAmount: '10000000',
    currency: 'IDR',
    receivers: [
      { receiverId: 'CC-A', driverQuantity: '60' },
      { receiverId: 'CC-B', driverQuantity: '40' },
    ],
  })) as { ok: boolean; allocationRun: { reconciliationVariance: string; totalAllocatedAmount: string } };
  assert.equal(alloc.ok, true);
  assert.equal(alloc.allocationRun.reconciliationVariance, '0.000000');
  assert.equal(Number(alloc.allocationRun.totalAllocatedAmount), 10000000);

  const createdBudget = (await makerApi.planning.createBudget({
    code: 'BDG-TEST-01',
    name: 'Test Mock Budget',
    amount: '125000000',
  })) as { ok: boolean };
  assert.equal(createdBudget.ok, true);

  const budgets = await makerApi.planning.listBudgets();
  assert.ok(budgets.items.length >= 2);

  const forecast = (await makerApi.planning.runForecast({
    method: 'EXPONENTIAL_SMOOTHING',
    alpha: '0.4',
    horizonMonths: 3,
    historicalActuals: ['100', '110', '120'],
  })) as { ok: boolean; forecastRun: { predictions: string[] } };
  assert.equal(forecast.ok, true);
  assert.equal(forecast.forecastRun.predictions.length, 3);

  const scenario = (await makerApi.planning.runScenario({
    baselineVolume: '1000',
    baselinePrice: '200000',
    baselineVariableCostPerUnit: '100000',
    volumeChangePct: '10',
  })) as { ok: boolean; deterministicProjection: { revenue: string } };
  assert.equal(scenario.ok, true);
  assert.ok(Number(scenario.deterministicProjection.revenue) > 200000000);

  const syncRes = (await makerApi.sync.pushOperations([
    { idempotencyKey: 'sync-1', entityType: 'cost_center_draft', baseVersion: 1 },
  ])) as { ok: boolean; processed: number };
  assert.equal(syncRes.processed, 1);

  const logs = await makerApi.audit.listLogs();
  assert.ok(logs.items.length >= 3);
});

test('src/api live transport injects headers, request IDs, and translates HTTP errors to AppError', async () => {
  const capturedCalls: Array<{ url: string; headers: Record<string, string> }> = [];

  const liveFetch: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const headers = (init?.headers ?? {}) as Record<string, string>;
    capturedCalls.push({ url, headers });

    if (url.endsWith('/api/v1/forbidden')) {
      return new Response(
        JSON.stringify({ ok: false, code: 'AUTHZ_DENIED', message: 'Forbidden action' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response(JSON.stringify({ ok: true, items: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const api = createCostOsApi({ mode: 'live', liveFetch });
  api.setSessionToken('live-secret-jwt');

  await api.transactions.create({ transactionNumber: 'TRX-1' }, 'idem-live-99');
  assert.equal(capturedCalls.length, 1);
  assert.equal(capturedCalls[0].headers.Authorization, 'Bearer live-secret-jwt');
  assert.equal(capturedCalls[0].headers['Idempotency-Key'], 'idem-live-99');
  assert.ok(capturedCalls[0].headers['X-Request-ID']);

  // Standard call throws AppError on 403
  await assert.rejects(
    () => api.client.request('/api/v1/forbidden'),
    (err: unknown) => err instanceof AppError && err.category === 'AUTHORIZATION' && err.code === 'AUTHZ_DENIED'
  );

  // rawRequest with throwOnHttpError: false returns envelope for API Explorer
  const raw403 = await api.rawRequest<{ code: string }>('/api/v1/forbidden', {
    throwOnHttpError: false,
  });
  assert.equal(raw403.status, 403);
  assert.equal(raw403.data.code, 'AUTHZ_DENIED');
});

test('src/api/client resolves env base URL, merges default headers, supports HTTP verbs, and notifies global error listeners', async () => {
  const {
    clearApiErrorListeners,
    createApiClient,
    resolveApiBaseUrl,
    subscribeToApiErrors,
  } = await import('../src/api/client.ts');

  const prevEnv = process.env.VITE_API_BASE_URL;
  try {
    process.env.VITE_API_BASE_URL = '111111';
    assert.equal(resolveApiBaseUrl(), '');
    assert.equal(createApiClient().getBaseUrl(), '');

    process.env.VITE_API_BASE_URL = 'https://gateway.cost-os.example/v2/';
    assert.equal(resolveApiBaseUrl(), 'https://gateway.cost-os.example/v2');
    assert.equal(resolveApiBaseUrl('/proxy/'), '/proxy');
    assert.throws(
      () => resolveApiBaseUrl('javascript:alert(1)'),
      (err: unknown) => err instanceof AppError && err.code === 'API_UNSAFE_BASE_URL_PROTOCOL'
    );

    const requests: Array<{ url: string; method: string; headers: Record<string, string> }> = [];
    const seenErrors: Array<{ status?: number; code: string; url: string }> = [];

    clearApiErrorListeners();
    const unsubscribe = subscribeToApiErrors((ctx) => {
      seenErrors.push({ status: ctx.status, code: ctx.error.code, url: ctx.url });
    });

    let appStateToken: string | null = 'app-state-jwt-001';
    const client = createApiClient({
      defaultHeaders: { 'X-Tenant-Env': 'production' },
      getAuthToken: () => appStateToken,
      liveFetch: async (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const headers = (init?.headers ?? {}) as Record<string, string>;
        const method = init?.method ?? 'GET';
        requests.push({ url, method, headers });

        if (url.includes('/fail-500')) {
          return new Response(
            JSON.stringify({ code: 'INTERNAL_FAILURE', message: 'Upstream down' }),
            { status: 500, headers: { 'Content-Type': 'application/json' } }
          );
        }

        return new Response(JSON.stringify({ ok: true, method }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    });

    assert.equal(client.getBaseUrl(), 'https://gateway.cost-os.example/v2');

    await client.get('/api/v1/kpis', { query: { periodId: '2026-11', active: true } });
    assert.equal(
      requests[0].url,
      'https://gateway.cost-os.example/v2/api/v1/kpis?periodId=2026-11&active=true'
    );
    assert.equal(requests[0].headers['Content-Type'], 'application/json');
    assert.equal(requests[0].headers['X-Client-App'], 'Cost-Intelligence-OS');
    assert.equal(requests[0].headers['X-Tenant-Env'], 'production');
    assert.equal(requests[0].headers.Authorization, 'Bearer app-state-jwt-001');

    appStateToken = null;
    await client.put('/api/v1/budgets/1', { amount: '750000' });
    assert.equal(requests[1].method, 'PUT');
    assert.equal(requests[1].headers.Authorization, undefined);

    await client.patch('/api/v1/budgets/1', { amount: '500000' });
    assert.equal(requests[2].method, 'PATCH');
    assert.equal(requests[2].headers['Content-Type'], 'application/json');

    await assert.rejects(
      () => client.delete('/api/v1/fail-500'),
      (err: unknown) => err instanceof AppError && err.code === 'INTERNAL_FAILURE'
    );
    assert.equal(seenErrors.length, 1);
    assert.equal(seenErrors[0].status, 500);
    assert.equal(seenErrors[0].code, 'INTERNAL_FAILURE');

    unsubscribe();
    clearApiErrorListeners();
  } finally {
    if (prevEnv === undefined) {
      delete process.env.VITE_API_BASE_URL;
    } else {
      process.env.VITE_API_BASE_URL = prevEnv;
    }
  }
});
