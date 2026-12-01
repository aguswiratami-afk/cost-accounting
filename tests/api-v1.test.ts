import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { createApiV1Router } from '../src/server/apiV1Router.ts';
import { resetApiAuthStateForTests } from '../src/server/apiAuth.ts';
import { resetApiStoresForTests } from '../src/server/apiStore.ts';

async function withApiServer(fn: (baseUrl: string) => Promise<void>) {
  resetApiAuthStateForTests();
  resetApiStoresForTests();

  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use('/api/v1', createApiV1Router());

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;

  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

test('API v1 public catalog, OpenAPI 3.1 spec, and 401 guard on protected endpoints', async () => {
  await withApiServer(async (baseUrl) => {
    const indexRes = await fetch(`${baseUrl}/`);
    assert.equal(indexRes.status, 200);
    const indexJson = (await indexRes.json()) as { ok: boolean; version: string; endpoints: string[] };
    assert.equal(indexJson.ok, true);
    assert.equal(indexJson.version, 'v1');
    assert.equal(indexJson.endpoints.includes('/api/v1/transactions'), true);

    const specRes = await fetch(`${baseUrl}/openapi.json`);
    assert.equal(specRes.status, 200);
    const specJson = (await specRes.json()) as { openapi: string; paths: Record<string, unknown> };
    assert.equal(specJson.openapi, '3.1.0');
    assert.ok(specJson.paths['/transactions']);

    const unauthRes = await fetch(`${baseUrl}/transactions`);
    assert.equal(unauthRes.status, 401);
  });
});

test('system readiness API is authenticated and does not claim untested infrastructure is verified', async () => {
  await withApiServer(async (baseUrl) => {
    const unauthenticated = await fetch(`${baseUrl}/system/modules`);
    assert.equal(unauthenticated.status, 401);

    const claimRes = await fetch(`${baseUrl}/auth/claim-admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        passcode: 'SystemReadinessPass123',
        actorUserId: 'readiness-admin',
        roleCode: 'ORGANIZATION_OWNER',
      }),
    });
    assert.equal(claimRes.status, 201);
    const { token } = (await claimRes.json()) as { token: string };
    const headers = { Authorization: `Bearer ${token}` };

    const registryRes = await fetch(`${baseUrl}/system/modules`, { headers });
    assert.equal(registryRes.status, 200);
    const registry = (await registryRes.json()) as {
      organizationId: string;
      modules: Array<{ moduleId: string; registered: boolean }>;
    };
    assert.ok(registry.organizationId);
    assert.ok(registry.modules.some((module) => module.moduleId === 'system-control-center'));

    const readinessRes = await fetch(`${baseUrl}/system/readiness`, { headers });
    assert.equal(readinessRes.status, 200);
    const readiness = (await readinessRes.json()) as {
      operationalStatus: string;
      evidencePersistence: string;
    };
    assert.equal(readiness.operationalStatus, 'NOT_TESTED');
    assert.equal(readiness.evidencePersistence, 'NOT_CONFIGURED');

    const verifyRes = await fetch(`${baseUrl}/system/verify`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(verifyRes.status, 200);
    const verification = (await verifyRes.json()) as {
      report: { checks: Array<{ checkId: string; status: string }> };
    };
    assert.ok(verification.report.checks.some((check) =>
      check.checkId === 'database.connection' && check.status === 'NOT_TESTED'
    ));
  });
});

test('API v1 auth bootstrap claim, lock, Bearer token, and scoped X-API-Key lifecycle', async () => {
  await withApiServer(async (baseUrl) => {
    const statusRes = await fetch(`${baseUrl}/auth/status`);
    const statusJson = (await statusRes.json()) as { bootstrapRequired: boolean };
    assert.equal(statusJson.bootstrapRequired, true);

    const claimRes = await fetch(`${baseUrl}/auth/claim-admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'SuperSecurePass123', actorUserId: 'admin' }),
    });
    assert.equal(claimRes.status, 201);
    const claimJson = (await claimRes.json()) as { ok: boolean; token: string };
    assert.equal(claimJson.ok, true);
    assert.ok(claimJson.token.includes('.'));

    // Second claim must be rejected (409)
    const secondClaim = await fetch(`${baseUrl}/auth/claim-admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'AnotherPass123' }),
    });
    assert.equal(secondClaim.status, 409);

    // Wrong passcode rejected (401)
    const badLogin = await fetch(`${baseUrl}/auth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'WrongPasscode' }),
    });
    assert.equal(badLogin.status, 401);

    // Issue scoped VIEWER API key
    const createKeyRes = await fetch(`${baseUrl}/api-keys`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${claimJson.token}`,
      },
      body: JSON.stringify({ label: 'BI Read Only', roleCode: 'VIEWER' }),
    });
    assert.equal(createKeyRes.status, 201);
    const keyJson = (await createKeyRes.json()) as {
      apiKey: { id: string; keyPrefix: string };
      rawKey: string;
    };
    assert.equal(keyJson.rawKey.startsWith('ck_live_'), true);

    // Listing keys must never expose rawKey
    const listKeysRes = await fetch(`${baseUrl}/api-keys`, {
      headers: { Authorization: `Bearer ${claimJson.token}` },
    });
    const listKeysText = await listKeysRes.text();
    assert.equal(listKeysText.includes(keyJson.rawKey), false);

    // VIEWER key can read KPIs but cannot write transactions (403)
    const kpiRes = await fetch(`${baseUrl}/kpis`, {
      headers: { 'X-API-Key': keyJson.rawKey },
    });
    assert.equal(kpiRes.status, 200);

    const deniedWriteRes = await fetch(`${baseUrl}/transactions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': keyJson.rawKey,
      },
      body: JSON.stringify({}),
    });
    assert.equal(deniedWriteRes.status, 403);

    // Revoke key -> 401
    const revokeRes = await fetch(`${baseUrl}/api-keys/${keyJson.apiKey.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${claimJson.token}` },
    });
    assert.equal(revokeRes.status, 200);

    const revokedUseRes = await fetch(`${baseUrl}/kpis`, {
      headers: { 'X-API-Key': keyJson.rawKey },
    });
    assert.equal(revokedUseRes.status, 401);
  });
});

test('API v1 E2E Transaction Lifecycle, Idempotency, SoD, Reversal, Costing, Forecast, Scenario & Offline Sync', async () => {
  await withApiServer(async (baseUrl) => {
    const claimRes = await fetch(`${baseUrl}/auth/claim-admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        passcode: 'AdminApiPass999',
        actorUserId: 'analyst-maker',
        roleCode: 'ORGANIZATION_OWNER',
      }),
    });
    const { token: makerToken } = (await claimRes.json()) as { token: string };

    const checkerRes = await fetch(`${baseUrl}/auth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        passcode: 'AdminApiPass999',
        actorUserId: 'finance-checker',
        roleCode: 'FINANCE_MANAGER',
      }),
    });
    const { token: checkerToken } = (await checkerRes.json()) as { token: string };

    const txPayload = {
      accountingPeriodId: '44444444-4444-4444-8444-444444444444',
      transactionNumber: 'TRX-API-E2E-01',
      transactionType: 'EXPENSE',
      classificationCode: 'OPERATING_EXPENSE',
      transactionDate: '2026-11-22',
      currencyCode: 'IDR',
      exchangeRate: '1',
      grossAmount: '10000000',
      discountAmount: '0',
      taxAmount: '0',
      originalAmount: '10000000',
      paymentStatus: 'UNPAID',
      approvalStatus: 'PENDING',
      description: 'API E2E test transaction',
      sourceChannel: 'EXTERNAL_API',
      lines: [
        {
          lineNumber: 1,
          accountId: '55555555-5555-4555-8555-555555555505',
          quantity: '1',
          unitPrice: '10000000',
          discountAmount: '0',
          taxAmount: '0',
          originalLineAmount: '10000000',
        },
      ],
    };

    // Create with Idempotency-Key
    const create1 = await fetch(`${baseUrl}/transactions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${makerToken}`,
        'Idempotency-Key': 'idem-key-e2e-01',
      },
      body: JSON.stringify(txPayload),
    });
    assert.equal(create1.status, 201);
    const created1Json = (await create1.json()) as {
      idempotentReplay: boolean;
      transaction: { id: string; status: string };
    };
    assert.equal(created1Json.idempotentReplay, false);
    const txId = created1Json.transaction.id;

    // Replay with same Idempotency-Key -> 200 idempotentReplay: true
    const replay = await fetch(`${baseUrl}/transactions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${makerToken}`,
        'Idempotency-Key': 'idem-key-e2e-01',
      },
      body: JSON.stringify(txPayload),
    });
    assert.equal(replay.status, 200);
    const replayJson = (await replay.json()) as { idempotentReplay: boolean; transaction: { id: string } };
    assert.equal(replayJson.idempotentReplay, true);
    assert.equal(replayJson.transaction.id, txId);

    // Submit
    const subRes = await fetch(`${baseUrl}/transactions/${txId}/submit`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${makerToken}` },
    });
    assert.equal(subRes.status, 200);

    // Self-approve blocked by SoD (403)
    const selfApprove = await fetch(`${baseUrl}/transactions/${txId}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${makerToken}` },
    });
    assert.equal(selfApprove.status, 403);

    // Checker approves & posts
    const approveRes = await fetch(`${baseUrl}/transactions/${txId}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${checkerToken}` },
    });
    assert.equal(approveRes.status, 200);

    const postRes = await fetch(`${baseUrl}/transactions/${txId}/post`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${checkerToken}` },
    });
    assert.equal(postRes.status, 200);

    // Offline sync attempt on POSTED transaction must return CONFLICT (no LWW)
    const syncRes = await fetch(`${baseUrl}/sync/operations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${makerToken}`,
      },
      body: JSON.stringify({
        operations: [
          {
            operationId: 'op-1',
            idempotencyKey: 'sync-conflict-test',
            entityType: 'transaction',
            entityId: txId,
            operation: 'SUBMIT',
            baseVersion: 1,
            payload: {},
          },
        ],
      }),
    });
    assert.equal(syncRes.status, 200);
    const syncJson = (await syncRes.json()) as { results: Array<{ status: string; code: string }> };
    assert.equal(syncJson.results[0].status, 'CONFLICT');
    assert.equal(syncJson.results[0].code, 'VAL_POSTED_IMMUTABLE');

    // Reversal of POSTED transaction succeeds (201)
    const revRes = await fetch(`${baseUrl}/transactions/${txId}/reverse`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${checkerToken}`,
      },
      body: JSON.stringify({
        reversalNumber: 'REV-API-E2E-01',
        reversalDate: '2026-11-23',
        reason: 'Audit correction test',
      }),
    });
    assert.equal(revRes.status, 201);

    // P&L, Costing, Allocation, Forecast, Scenario & Audit Logs
    const pnlRes = await fetch(`${baseUrl}/reports/pnl`, {
      headers: { Authorization: `Bearer ${checkerToken}` },
    });
    assert.equal(pnlRes.status, 200);
    const pnlJson = (await pnlRes.json()) as { report: { netRevenue: string } };
    assert.equal(pnlJson.report.netRevenue, '482850000.000000');

    const allocRes = await fetch(`${baseUrl}/allocations/run`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${checkerToken}`,
      },
      body: JSON.stringify({
        method: 'DIRECT',
        currency: 'IDR',
        poolId: 'POOL-TEST',
        poolAmount: '10000000',
        receivers: [
          { receiverId: 'CC-1', driverQuantity: '3' },
          { receiverId: 'CC-2', driverQuantity: '7' },
        ],
      }),
    });
    assert.equal(allocRes.status, 200);
    const allocJson = (await allocRes.json()) as {
      allocationRun: { reconciliationVariance: string };
    };
    assert.equal(allocJson.allocationRun.reconciliationVariance, '0.000000');

    const forecastRes = await fetch(`${baseUrl}/forecasts/run`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${makerToken}`,
      },
      body: JSON.stringify({
        method: 'LINEAR_TREND',
        horizonMonths: 3,
        historicalActuals: ['100', '120', '140'],
      }),
    });
    assert.equal(forecastRes.status, 200);

    const scenarioRes = await fetch(`${baseUrl}/scenarios/run`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${makerToken}`,
      },
      body: JSON.stringify({
        currency: 'IDR',
        baselineVolume: '1000',
        baselinePrice: '200000',
        baselineVariableCostPerUnit: '100000',
        baselineFixedCost: '20000000',
        baselineOpex: '30000000',
        monteCarlo: {
          seed: 42,
          iterations: 200,
          demandGrowthTriangular: { minPct: -5, modePct: 5, maxPct: 15 },
          materialCostNormal: { meanPct: 2, stdDevPct: 3 },
          fxShockNormal: { meanPct: 0, stdDevPct: 2 },
        },
      }),
    });
    assert.equal(scenarioRes.status, 200);

    const auditRes = await fetch(`${baseUrl}/audit-logs`, {
      headers: { Authorization: `Bearer ${checkerToken}` },
    });
    assert.equal(auditRes.status, 200);
    const auditJson = (await auditRes.json()) as { items: unknown[] };
    assert.equal(auditJson.items.length > 0, true);
  });
});
