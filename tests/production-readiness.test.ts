import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { transactionLedgerStore } from '../src/services/domain/transactionLedgerStore.ts';
import { biIntelligenceService, clearBiMemoryStore } from '../src/services/domain/biIntelligenceService.ts';
import type { ServiceContext } from '../src/services/domain/schemas.ts';

test('Production Readiness: addCostCenter & publishFxRate persist per user and enforce RBAC/validation', async () => {
  const userId = `prod-cc-fx-${Date.now()}`;
  const otherUserId = `prod-cc-fx-other-${Date.now()}`;
  const adminCtx: ServiceContext = {
    userId,
    organizationId: '22222222-2222-4222-8222-222222222222',
    roleCode: 'FINANCE_MANAGER',
  };
  const viewerCtx: ServiceContext = {
    userId,
    organizationId: '22222222-2222-4222-8222-222222222222',
    roleCode: 'VIEWER',
  };

  const initial = await transactionLedgerStore.loadLedgerBundle(userId);

  // RBAC: VIEWER cannot add cost center or publish FX rate
  await assert.rejects(
    () =>
      transactionLedgerStore.addCostCenter({
        ctx: viewerCtx,
        catalog: initial.catalog,
        code: 'CC-DENY-01',
        name: 'Denied Center',
        costCenterType: 'SHARED',
      }),
    /lacks master_data:write/
  );

  await assert.rejects(
    () =>
      transactionLedgerStore.publishFxRate({
        ctx: viewerCtx,
        catalog: initial.catalog,
        sourceCurrency: 'GBP',
        rate: '20500',
      }),
    /lacks financial:write/
  );

  // Invalid FX rate or currency code rejected
  await assert.rejects(
    () =>
      transactionLedgerStore.publishFxRate({
        ctx: adminCtx,
        catalog: initial.catalog,
        sourceCurrency: 'US',
        rate: '16000',
      }),
    /Invalid sourceCurrency/
  );

  await assert.rejects(
    () =>
      transactionLedgerStore.publishFxRate({
        ctx: adminCtx,
        catalog: initial.catalog,
        sourceCurrency: 'GBP',
        rate: '-100',
      }),
    /Invalid rate/
  );

  // Valid Cost Center creation persists on reload
  const createdCc = await transactionLedgerStore.addCostCenter({
    ctx: adminCtx,
    catalog: initial.catalog,
    code: 'cc-rnd-99',
    name: 'Research & Tooling Lab',
    costCenterType: 'PRODUCTION',
  });
  assert.equal(createdCc.code, 'CC-RND-99');

  // Duplicate Cost Center code rejected
  await assert.rejects(
    () =>
      transactionLedgerStore.addCostCenter({
        ctx: adminCtx,
        catalog: initial.catalog,
        code: 'CC-RND-99',
        name: 'Duplicate R&D',
        costCenterType: 'PRODUCTION',
      }),
    /Duplicate cost center code/
  );

  // Valid FX Rate publish persists on reload
  const fx = await transactionLedgerStore.publishFxRate({
    ctx: adminCtx,
    catalog: initial.catalog,
    sourceCurrency: 'gbp',
    rate: '20450.75',
  });
  assert.equal(fx.sourceCurrency, 'GBP');
  assert.equal(fx.rate, '20450.7500000000');

  const reloaded = await transactionLedgerStore.loadLedgerBundle(userId);
  assert.equal(reloaded.catalog.costCenters.some((c) => c.code === 'CC-RND-99'), true);
  assert.equal(reloaded.catalog.fxRatesToFunctional.GBP, '20450.7500000000');

  // Other user partition does not leak userId's sandbox changes
  const otherUserBundle = await transactionLedgerStore.loadLedgerBundle(otherUserId);
  assert.equal(otherUserBundle.catalog.costCenters.some((c) => c.code === 'CC-RND-99'), false);
});

test('Production Readiness: updateWorkingCapital persists across loadBundle and updates Cash Conversion Cycle KPI', async () => {
  clearBiMemoryStore();
  const userId = `prod-wc-${Date.now()}`;
  const ctx: ServiceContext = {
    userId,
    organizationId: '22222222-2222-4222-8222-222222222222',
    roleCode: 'FINANCE_MANAGER',
  };
  const ledger = await transactionLedgerStore.loadLedgerBundle(userId);

  const updated = await biIntelligenceService.updateWorkingCapital({
    ctx,
    catalog: ledger.catalog,
    transactions: ledger.transactions,
    workingCapital: {
      averageAccountsReceivable: '240000000',
      averageInventory: '150000000',
      averageAccountsPayable: '90000000',
      periodDays: '30',
    },
  });
  assert.equal(updated.workingCapital.averageAccountsReceivable, '240000000');

  const reloaded = await biIntelligenceService.loadBundle(ctx, ledger.catalog, ledger.transactions);
  assert.equal(reloaded.workingCapital.averageAccountsReceivable, '240000000');
  assert.equal(reloaded.workingCapital.averageInventory, '150000000');
  assert.equal(reloaded.workingCapital.averageAccountsPayable, '90000000');

  const kpis = biIntelligenceService.computeCentralKpis({
    transactions: ledger.transactions,
    workingCapital: reloaded.workingCapital,
    catalog: ledger.catalog,
  });
  const ccc = kpis.find((k) => k.definition.kpiCode === 'CASH_CONVERSION_CYCLE_DAYS');
  assert.ok(ccc);
  assert.notEqual(ccc.numericValue, null);
});

test('Production Readiness: Server security headers, rate-limiting, error middleware, and UI route RBAC guards are enforced', () => {
  const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
  assert.equal(serverSrc.includes("app.set('trust proxy', 1)"), true);
  assert.equal(serverSrc.includes("app.disable('x-powered-by')"), true);
  assert.equal(serverSrc.includes("'X-Content-Type-Options', 'nosniff'"), true);
  assert.equal(serverSrc.includes("'Referrer-Policy', 'strict-origin-when-cross-origin'"), true);
  assert.equal(serverSrc.includes("'Permissions-Policy'"), true);
  assert.equal(serverSrc.includes("'Cache-Control', 'no-store'"), true);
  assert.equal(serverSrc.includes('X-Frame-Options'), false);
  assert.equal(serverSrc.includes('checkAuthRateLimit(`ai:${clientIp}`)'), true);
  assert.equal(serverSrc.includes('VAL_INVALID_JSON'), true);
  assert.equal(serverSrc.includes('INTERNAL_SERVER_ERROR'), true);

  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.equal(appSrc.includes('canAccess(navItem.requiredPermission)'), true);
});

test('Production Readiness: Vercel API routing and Supabase security hardening are present', () => {
  const vercelSrc = fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf8');
  assert.match(vercelSrc, /"framework": "vite"/);
  assert.match(vercelSrc, /\/api/);

  const apiSrc = fs.readFileSync(path.resolve(process.cwd(), 'api/index.ts'), 'utf8');
  assert.match(apiSrc, /createApiApp/);
  assert.doesNotMatch(apiSrc, /server\.ts/);

  const migrationSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/202611290017_security_hardening.sql'),
    'utf8'
  );
  assert.match(migrationSrc, /SET search_path/);
  assert.match(migrationSrc, /REVOKE ALL ON FUNCTION .* FROM anon/);
});
