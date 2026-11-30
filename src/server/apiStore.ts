import crypto from 'node:crypto';
import { d, roundAmount, roundPercentage, sumDecimals } from '../core/calculation/precision.ts';
import {
  allocateDirect,
  allocateStepDown,
  computeCostAggregation,
} from '../core/calculation/costing/costEngine.ts';
import {
  calcBreakEvenAnalysis,
  calcContributionMargin,
  calcContributionMarginRatioPct,
  calcCostRatioPct,
  calcGrossMarginPct,
  calcGrossProfit,
  calcNetProfitMarginPct,
  calcOperatingProfit,
} from '../core/calculation/formulas/financialFormulas.ts';
import {
  calcBudgetAllocation,
  calcBudgetVsActual,
  computeForecastSeries,
  type BudgetAllocationBasis,
  type ForecastMethod,
} from '../core/calculation/planning/budgetForecastEngine.ts';
import {
  CENTRAL_KPI_DICTIONARY,
  runDeterministicScenario,
  runMonteCarloSimulation,
} from '../core/calculation/intelligence/biIntelligenceEngine.ts';
import {
  transactionService,
  type DomainTransactionRecord,
  type TransactionStatus,
} from '../services/domain/transactionService.ts';
import {
  STANDARD_TRANSACTION_CLASSIFICATIONS,
} from '../services/domain/transactionClassifications.ts';
import type { ServiceContext } from '../services/domain/schemas.ts';
import type { RoleCode } from '../types/domain.ts';

export interface ServerPeriod {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: 'OPEN' | 'SOFT_CLOSED' | 'CLOSED';
}

export interface ServerMasterCatalog {
  organizationId: string;
  functionalCurrency: string;
  enforceSegregationOfDuties: boolean;
  periods: ServerPeriod[];
  accounts: Array<{ id: string; code: string; name: string }>;
  branches: Array<{ id: string; code: string; name: string }>;
  departments: Array<{ id: string; code: string; name: string }>;
  costCenters: Array<{ id: string; code: string; name: string }>;
  fxRatesToFunctional: Record<string, string>;
  classifications: typeof STANDARD_TRANSACTION_CLASSIFICATIONS;
}

export interface ServerBudgetRecord {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  budgetType: string;
  method: string;
  periodId: string;
  currencyCode: string;
  amount: string;
  status: 'DRAFT' | 'SUBMITTED' | 'APPROVED';
  createdBy: string;
  createdAt: string;
}

export interface ServerAuditLogRecord {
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
}

export interface ServerTenantState {
  catalog: ServerMasterCatalog;
  transactions: DomainTransactionRecord[];
  budgets: ServerBudgetRecord[];
  idempotencyCache: Map<string, { statusCode: number; body: unknown; createdAt: string }>;
  auditLogs: ServerAuditLogRecord[];
}

export const DEFAULT_API_ORG_ID = '22222222-2222-4222-8222-222222222222';
const PERIOD_OPEN_ID = '44444444-4444-4444-8444-444444444444';
const PERIOD_CLOSED_ID = '44444444-4444-4444-8444-444444444445';
const ACCT_REV_ID = '55555555-5555-4555-8555-555555555501';
const ACCT_DM_ID = '55555555-5555-4555-8555-555555555502';
const ACCT_DL_ID = '55555555-5555-4555-8555-555555555503';
const ACCT_MOH_ID = '55555555-5555-4555-8555-555555555504';
const ACCT_OPEX_ID = '55555555-5555-4555-8555-555555555505';
const BRANCH_JKT_ID = '66666666-6666-4666-8666-666666666601';
const BRANCH_SBY_ID = '66666666-6666-4666-8666-666666666602';
const DEPT_PROD_ID = '77777777-7777-4777-8777-777777777701';
const DEPT_COMM_ID = '77777777-7777-4777-8777-777777777702';
const DEPT_FIN_ID = '77777777-7777-4777-8777-777777777703';
const CC_PLANT_ID = '88888888-8888-4888-8888-888888888801';
const CC_MKT_ID = '88888888-8888-4888-8888-888888888802';
const CC_CORP_ID = '88888888-8888-4888-8888-888888888803';
const CREATOR_ANALYST_ID = '11111111-1111-4111-8111-111111111199';

const tenantStores = new Map<string, ServerTenantState>();

function createSeedTenantState(organizationId: string): ServerTenantState {
  const catalog: ServerMasterCatalog = {
    organizationId,
    functionalCurrency: 'IDR',
    enforceSegregationOfDuties: true,
    periods: [
      {
        id: PERIOD_OPEN_ID,
        name: '2026-11 (Open)',
        startDate: '2026-11-01',
        endDate: '2026-11-30',
        status: 'OPEN',
      },
      {
        id: PERIOD_CLOSED_ID,
        name: '2026-10 (Closed)',
        startDate: '2026-10-01',
        endDate: '2026-10-31',
        status: 'CLOSED',
      },
    ],
    accounts: [
      { id: ACCT_REV_ID, code: '4100', name: '4100 · Product & Service Revenue' },
      { id: ACCT_DM_ID, code: '5100', name: '5100 · Direct Material Consumption' },
      { id: ACCT_DL_ID, code: '5200', name: '5200 · Direct Production Labor' },
      { id: ACCT_MOH_ID, code: '5300', name: '5300 · Manufacturing Overhead Pool' },
      { id: ACCT_OPEX_ID, code: '6100', name: '6100 · Operating & Administrative Expense' },
    ],
    branches: [
      { id: BRANCH_JKT_ID, code: 'JKT-HQ', name: 'Jakarta HQ & Assembly' },
      { id: BRANCH_SBY_ID, code: 'SBY-PLANT', name: 'Surabaya Manufacturing Plant' },
    ],
    departments: [
      { id: DEPT_PROD_ID, code: 'OPS-MFG', name: 'Manufacturing Operations' },
      { id: DEPT_COMM_ID, code: 'COM-SLS', name: 'Commercial & Marketing' },
      { id: DEPT_FIN_ID, code: 'FIN-ADM', name: 'Finance & Corporate Admin' },
    ],
    costCenters: [
      { id: CC_PLANT_ID, code: 'CC-MFG-01', name: 'CC-MFG-01 · Assembly Line A' },
      { id: CC_MKT_ID, code: 'CC-COM-02', name: 'CC-COM-02 · Regional Growth' },
      { id: CC_CORP_ID, code: 'CC-ADM-01', name: 'CC-ADM-01 · Shared Corporate' },
    ],
    fxRatesToFunctional: {
      IDR: '1',
      USD: '16050.0000000000',
      SGD: '11980.0000000000',
      EUR: '17250.0000000000',
      JPY: '105.5000000000',
    },
    classifications: STANDARD_TRANSACTION_CLASSIFICATIONS,
  };

  const transactions: DomainTransactionRecord[] = [
    {
      id: '10000000-0000-4000-8000-000000000001',
      organizationId,
      accountingPeriodId: PERIOD_OPEN_ID,
      branchId: BRANCH_JKT_ID,
      departmentId: DEPT_COMM_ID,
      costCenterId: CC_MKT_ID,
      transactionNumber: 'TRX-202611-0001',
      transactionType: 'REVENUE',
      classificationCode: 'REVENUE',
      transactionDate: '2026-11-05',
      postingDate: '2026-11-05',
      currencyCode: 'IDR',
      functionalCurrencyCode: 'IDR',
      grossAmount: '450000000.000000',
      discountAmount: '15000000.000000',
      taxAmount: '47850000.000000',
      netAmount: '482850000.000000',
      originalAmount: '482850000.000000',
      exchangeRate: '1',
      functionalAmount: '482850000.000000',
      paymentStatus: 'PAID',
      approvalStatus: 'APPROVED',
      description: 'Enterprise Q4 wholesale contract batch #18',
      sourceChannel: 'MANUAL',
      status: 'POSTED',
      version: 4,
      createdBy: CREATOR_ANALYST_ID,
      approvedBy: '11111111-1111-4111-8111-111111111111',
      postedBy: '11111111-1111-4111-8111-111111111111',
      postedAt: '2026-11-05T11:20:00.000Z',
      createdAt: '2026-11-05T08:15:00.000Z',
      updatedAt: '2026-11-05T11:20:00.000Z',
      lines: [
        {
          lineNumber: 1,
          accountId: ACCT_REV_ID,
          accountLabel: '4100 · Product & Service Revenue',
          costCenterId: CC_MKT_ID,
          costCenterLabel: 'CC-COM-02 · Regional Growth',
          unitOfMeasure: 'UNIT',
          quantity: '1500',
          unitPrice: '300000.000000',
          discountAmount: '15000000.000000',
          taxAmount: '47850000.000000',
          originalLineAmount: '482850000.000000',
          functionalLineAmount: '482850000.000000',
          costBehaviorOverride: 'VARIABLE',
          directnessOverride: 'DIRECT',
          description: 'Wholesale industrial hardware shipment',
        },
      ],
    },
    {
      id: '10000000-0000-4000-8000-000000000002',
      organizationId,
      accountingPeriodId: PERIOD_OPEN_ID,
      branchId: BRANCH_SBY_ID,
      departmentId: DEPT_PROD_ID,
      costCenterId: CC_PLANT_ID,
      transactionNumber: 'TRX-202611-0002',
      transactionType: 'PURCHASE',
      classificationCode: 'DIRECT_MATERIAL_COST',
      transactionDate: '2026-11-08',
      postingDate: '2026-11-09',
      currencyCode: 'USD',
      functionalCurrencyCode: 'IDR',
      grossAmount: '12500.000000',
      discountAmount: '0.000000',
      taxAmount: '1375.000000',
      netAmount: '13875.000000',
      originalAmount: '13875.000000',
      exchangeRate: '16050.0000000000',
      functionalAmount: '222693750.000000',
      paymentStatus: 'PAID',
      approvalStatus: 'APPROVED',
      description: 'Imported alloy steel coils — Surabaya Plant',
      sourceChannel: 'MANUAL',
      status: 'POSTED',
      version: 4,
      createdBy: CREATOR_ANALYST_ID,
      approvedBy: '11111111-1111-4111-8111-111111111111',
      postedBy: '11111111-1111-4111-8111-111111111111',
      postedAt: '2026-11-09T10:00:00.000Z',
      createdAt: '2026-11-08T09:00:00.000Z',
      updatedAt: '2026-11-09T10:00:00.000Z',
      lines: [
        {
          lineNumber: 1,
          accountId: ACCT_DM_ID,
          accountLabel: '5100 · Direct Material Consumption',
          costCenterId: CC_PLANT_ID,
          costCenterLabel: 'CC-MFG-01 · Assembly Line A',
          unitOfMeasure: 'KG',
          quantity: '5000',
          unitPrice: '2.500000',
          discountAmount: '0.000000',
          taxAmount: '1375.000000',
          originalLineAmount: '13875.000000',
          functionalLineAmount: '222693750.000000',
          costBehaviorOverride: 'VARIABLE',
          directnessOverride: 'DIRECT',
          description: 'Alloy raw steel batch',
        },
      ],
    },
    {
      id: '10000000-0000-4000-8000-000000000003',
      organizationId,
      accountingPeriodId: PERIOD_OPEN_ID,
      branchId: BRANCH_JKT_ID,
      departmentId: DEPT_FIN_ID,
      costCenterId: CC_CORP_ID,
      transactionNumber: 'TRX-202611-0003',
      transactionType: 'EXPENSE',
      classificationCode: 'OPERATING_EXPENSE',
      transactionDate: '2026-11-12',
      postingDate: '2026-11-12',
      currencyCode: 'IDR',
      functionalCurrencyCode: 'IDR',
      grossAmount: '58000000.000000',
      discountAmount: '0.000000',
      taxAmount: '0.000000',
      netAmount: '58000000.000000',
      originalAmount: '58000000.000000',
      exchangeRate: '1',
      functionalAmount: '58000000.000000',
      paymentStatus: 'PAID',
      approvalStatus: 'APPROVED',
      description: 'Corporate shared infrastructure & ERP maintenance',
      sourceChannel: 'MANUAL',
      status: 'POSTED',
      version: 3,
      createdBy: CREATOR_ANALYST_ID,
      approvedBy: '11111111-1111-4111-8111-111111111111',
      postedBy: '11111111-1111-4111-8111-111111111111',
      postedAt: '2026-11-12T15:00:00.000Z',
      createdAt: '2026-11-12T08:30:00.000Z',
      updatedAt: '2026-11-12T15:00:00.000Z',
      lines: [
        {
          lineNumber: 1,
          accountId: ACCT_OPEX_ID,
          accountLabel: '6100 · Operating & Administrative Expense',
          costCenterId: CC_CORP_ID,
          costCenterLabel: 'CC-ADM-01 · Shared Corporate',
          unitOfMeasure: 'MONTH',
          quantity: '1',
          unitPrice: '58000000.000000',
          discountAmount: '0.000000',
          taxAmount: '0.000000',
          originalLineAmount: '58000000.000000',
          functionalLineAmount: '58000000.000000',
          costBehaviorOverride: 'FIXED',
          directnessOverride: 'INDIRECT',
          description: 'Shared corporate OpEx pool',
        },
      ],
    },
  ];

  const budgets: ServerBudgetRecord[] = [
    {
      id: '30000000-0000-4000-8000-000000000001',
      organizationId,
      code: 'BDG-202611-MFG',
      name: 'Budget Produksi & Bahan Baku Q4',
      budgetType: 'PRODUCTION_MATERIAL',
      method: 'DRIVER_BASED',
      periodId: PERIOD_OPEN_ID,
      currencyCode: 'IDR',
      amount: '240000000.000000',
      status: 'APPROVED',
      createdBy: CREATOR_ANALYST_ID,
      createdAt: '2026-11-01T07:00:00.000Z',
    },
    {
      id: '30000000-0000-4000-8000-000000000002',
      organizationId,
      code: 'BDG-202611-OPEX',
      name: 'Budget Operasional & Corporate',
      budgetType: 'OPEX',
      method: 'INCREMENTAL',
      periodId: PERIOD_OPEN_ID,
      currencyCode: 'IDR',
      amount: '65000000.000000',
      status: 'APPROVED',
      createdBy: CREATOR_ANALYST_ID,
      createdAt: '2026-11-01T07:05:00.000Z',
    },
  ];

  return {
    catalog,
    transactions,
    budgets,
    idempotencyCache: new Map(),
    auditLogs: [],
  };
}

export function getTenantState(organizationId: string): ServerTenantState {
  let state = tenantStores.get(organizationId);
  if (!state) {
    state = createSeedTenantState(organizationId);
    tenantStores.set(organizationId, state);
  }
  return state;
}

export function appendServerAuditLog(
  state: ServerTenantState,
  entry: Omit<ServerAuditLogRecord, 'id' | 'organizationId' | 'createdAt'>
): ServerAuditLogRecord {
  const record: ServerAuditLogRecord = {
    id: crypto.randomUUID(),
    organizationId: state.catalog.organizationId,
    createdAt: new Date().toISOString(),
    ...entry,
  };
  state.auditLogs.unshift(record);
  if (state.auditLogs.length > 500) {
    state.auditLogs.length = 500;
  }
  return record;
}

export function computeServerPnlReport(state: ServerTenantState, periodId?: string) {
  const activeTxs = state.transactions.filter(
    (tx) =>
      tx.status === 'POSTED' &&
      (!periodId || tx.accountingPeriodId === periodId)
  );

  const revenueTxs = activeTxs.filter((tx) => tx.transactionType === 'REVENUE');
  const cogsTxs = activeTxs.filter((tx) =>
    ['PURCHASE', 'DIRECT_LABOR', 'MANUFACTURING_OVERHEAD'].includes(tx.transactionType) ||
    ['DIRECT_MATERIAL_COST', 'DIRECT_LABOR_COST', 'MANUFACTURING_OVERHEAD'].includes(
      tx.classificationCode
    )
  );
  const opexTxs = activeTxs.filter(
    (tx) => !revenueTxs.includes(tx) && !cogsTxs.includes(tx)
  );

  const netRevenue = roundAmount(sumDecimals(revenueTxs.map((t) => t.functionalAmount)));
  const cogs = roundAmount(sumDecimals(cogsTxs.map((t) => t.functionalAmount)));
  const opex = roundAmount(sumDecimals(opexTxs.map((t) => t.functionalAmount)));

  let variableCostTotal = d(0);
  let fixedCostTotal = d(0);
  for (const tx of [...cogsTxs, ...opexTxs]) {
    const lines = tx.lines ?? [];
    if (lines.length === 0) {
      fixedCostTotal = fixedCostTotal.plus(d(tx.functionalAmount));
    } else {
      for (const line of lines) {
        if (line.costBehaviorOverride === 'VARIABLE') {
          variableCostTotal = variableCostTotal.plus(d(line.functionalLineAmount));
        } else {
          fixedCostTotal = fixedCostTotal.plus(d(line.functionalLineAmount));
        }
      }
    }
  }

  const grossProfit = calcGrossProfit(netRevenue, cogs);
  const operatingProfitEbit = calcOperatingProfit(grossProfit, opex);
  const contributionMargin = calcContributionMargin(netRevenue, variableCostTotal);
  const totalCosts = roundAmount(d(cogs).plus(d(opex)));

  const hasRevenue = d(netRevenue).gt(0);
  const grossMarginPct = hasRevenue ? calcGrossMarginPct(grossProfit, netRevenue) : null;
  const contributionMarginRatioPct = hasRevenue
    ? calcContributionMarginRatioPct(contributionMargin, netRevenue)
    : null;
  const operatingMarginPct = hasRevenue
    ? calcNetProfitMarginPct(operatingProfitEbit, netRevenue)
    : null;
  const costRatioPct = hasRevenue ? calcCostRatioPct(totalCosts, netRevenue) : null;

  return {
    organizationId: state.catalog.organizationId,
    periodId: periodId ?? 'ALL_POSTED',
    currency: state.catalog.functionalCurrency,
    postedTransactionCount: activeTxs.length,
    netRevenue,
    cogs,
    grossProfit,
    grossMarginPct,
    variableCost: roundAmount(variableCostTotal),
    fixedCost: roundAmount(fixedCostTotal),
    contributionMargin,
    contributionMarginRatioPct,
    operatingExpenses: opex,
    operatingProfitEbit,
    operatingMarginPct,
    totalCosts,
    costRatioPct,
    formulaVersion: 'PNL-STD-1.0',
    generatedAt: new Date().toISOString(),
  };
}

export function computeServerKpiReport(state: ServerTenantState, periodId?: string) {
  const pnl = computeServerPnlReport(state, periodId);
  const totalBudget = roundAmount(sumDecimals(state.budgets.map((b) => b.amount)));
  const budgetVsActual = calcBudgetVsActual({
    actualAmount: pnl.totalCosts,
    budgetAmount: totalBudget,
    accountNature: 'COST',
    currency: state.catalog.functionalCurrency,
    materialityThresholdPct: '5',
  });

  const valueMap: Record<string, string | null> = {
    GROSS_MARGIN_PCT: pnl.grossMarginPct,
    CONTRIBUTION_MARGIN_PCT: pnl.contributionMarginRatioPct,
    OPERATING_MARGIN_PCT: pnl.operatingMarginPct,
    COST_TO_REVENUE_PCT: pnl.costRatioPct,
    BUDGET_VARIANCE_PCT: budgetVsActual.variancePct,
  };

  const items = CENTRAL_KPI_DICTIONARY.map((def) => ({
    kpiCode: def.kpiCode,
    kpiName: def.kpiName,
    domainGroup: def.domainGroup,
    unit: def.unit,
    formulaExpression: def.formulaExpression,
    directionality: def.directionality,
    warningThreshold: def.warningThreshold,
    criticalThreshold: def.criticalThreshold,
    value: valueMap[def.kpiCode] ?? null,
    dataCompleteness: valueMap[def.kpiCode] !== null ? 'AVAILABLE' : 'INSUFFICIENT_DATA',
  }));

  return {
    organizationId: state.catalog.organizationId,
    periodId: periodId ?? 'ALL_POSTED',
    currency: state.catalog.functionalCurrency,
    summary: {
      netRevenue: pnl.netRevenue,
      totalCosts: pnl.totalCosts,
      operatingProfitEbit: pnl.operatingProfitEbit,
      budgetTotal: totalBudget,
      budgetUtilizationPct: budgetVsActual.utilizationPct,
    },
    kpis: items,
    generatedAt: new Date().toISOString(),
  };
}

export function createServiceContextFromPrincipal(params: {
  userId: string;
  organizationId: string;
  roleCode: RoleCode;
}): ServiceContext {
  return {
    userId: params.userId,
    organizationId: params.organizationId,
    roleCode: params.roleCode,
  };
}

export function executeServerTransactionCreate(
  state: ServerTenantState,
  ctx: ServiceContext,
  payload: Record<string, unknown>
): { record: DomainTransactionRecord; duplicate: boolean } {
  const idempotencyKey =
    typeof payload.idempotencyKey === 'string' && payload.idempotencyKey.trim()
      ? payload.idempotencyKey.trim()
      : undefined;

  if (idempotencyKey) {
    const existingByKey = state.transactions.find((t) => t.idempotencyKey === idempotencyKey);
    if (existingByKey) {
      return { record: existingByKey, duplicate: true };
    }
  }

  const periodId = String(payload.accountingPeriodId || state.catalog.periods[0].id);
  const period = state.catalog.periods.find((p) => p.id === periodId);
  if (!period) {
    throw new Error(`Accounting period "${periodId}" not found.`);
  }

  const prepared = transactionService.prepareValidatedTransaction(
    ctx,
    {
      ...payload,
      organizationId: state.catalog.organizationId,
      accountingPeriodId: period.id,
      functionalCurrencyCode:
        typeof payload.functionalCurrencyCode === 'string' && payload.functionalCurrencyCode
          ? payload.functionalCurrencyCode
          : state.catalog.functionalCurrency,
    },
    period,
    state.catalog.classifications
  );

  const duplicateNo = state.transactions.some(
    (t) => t.transactionNumber.toUpperCase() === prepared.transactionNumber.toUpperCase()
  );
  if (duplicateNo) {
    throw new Error(`Transaction number "${prepared.transactionNumber}" already exists.`);
  }

  const nowIso = new Date().toISOString();
  const created: DomainTransactionRecord = {
    ...prepared,
    id: crypto.randomUUID(),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  state.transactions.unshift(created);
  return { record: created, duplicate: false };
}

export function executeServerTransactionTransition(
  state: ServerTenantState,
  ctx: ServiceContext,
  transactionId: string,
  nextStatus: TransactionStatus,
  reason?: string
): DomainTransactionRecord {
  const idx = state.transactions.findIndex((t) => t.id === transactionId);
  if (idx < 0) {
    throw new Error(`Transaction "${transactionId}" not found.`);
  }
  const current = state.transactions[idx];
  const period = state.catalog.periods.find((p) => p.id === current.accountingPeriodId) ?? {
    status: 'OPEN' as const,
  };

  const updated = transactionService.transitionStatus(ctx, current, nextStatus, period.status, {
    enforceSegregationOfDuties: state.catalog.enforceSegregationOfDuties,
    reason,
  });

  state.transactions[idx] = updated;
  return updated;
}

export function executeServerTransactionReversal(
  state: ServerTenantState,
  ctx: ServiceContext,
  transactionId: string,
  params: { reversalNumber: string; reversalDate: string; reason: string; adjustmentAmount?: string }
): { original: DomainTransactionRecord; reversal: DomainTransactionRecord } {
  const idx = state.transactions.findIndex((t) => t.id === transactionId);
  if (idx < 0) {
    throw new Error(`Transaction "${transactionId}" not found.`);
  }
  const postedTx = state.transactions[idx];
  const period = state.catalog.periods.find((p) => p.id === postedTx.accountingPeriodId) ??
    state.catalog.periods[0];

  const reversalDraft = transactionService.createReversalTransaction(ctx, postedTx, {
    reversalNumber: params.reversalNumber,
    reversalDate: params.reversalDate,
    reason: params.reason,
    periodState: period,
    adjustmentAmount: params.adjustmentAmount,
    defaultAccountId: state.catalog.accounts[0].id,
  });

  const nowIso = new Date().toISOString();
  const reversalRecord: DomainTransactionRecord = {
    ...reversalDraft,
    id: crypto.randomUUID(),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  const updatedOriginal = transactionService.transitionStatus(
    ctx,
    postedTx,
    'REVERSED',
    period.status,
    { reason: params.reason }
  );

  state.transactions[idx] = updatedOriginal;
  state.transactions.unshift(reversalRecord);

  return { original: updatedOriginal, reversal: reversalRecord };
}

export {
  allocateDirect,
  allocateStepDown,
  calcBreakEvenAnalysis,
  calcBudgetAllocation,
  computeCostAggregation,
  computeForecastSeries,
  d,
  roundAmount,
  roundPercentage,
  runDeterministicScenario,
  runMonteCarloSimulation,
};
export type { BudgetAllocationBasis, ForecastMethod };

export function resetApiStoresForTests(): void {
  tenantStores.clear();
}
