import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDashboardExpenseAnalytics } from '../src/core/analytics/dashboardExpenses.ts';
import { buildDashboardExpenseNarrative } from '../src/core/analytics/dashboardExpenseNarrative.ts';
import { STANDARD_TRANSACTION_CLASSIFICATIONS } from '../src/services/domain/transactionClassifications.ts';
import type { DomainTransactionRecord } from '../src/services/domain/transactionService.ts';

function transaction(overrides: Partial<DomainTransactionRecord>): DomainTransactionRecord {
  return {
    id: 'tx-1',
    organizationId: 'org-1',
    accountingPeriodId: 'period-1',
    transactionNumber: 'TX-001',
    transactionType: 'EXPENSE',
    classificationCode: 'OPERATING_EXPENSE',
    transactionDate: '2026-11-01',
    currencyCode: 'IDR',
    functionalCurrencyCode: 'IDR',
    grossAmount: '0',
    discountAmount: '0',
    taxAmount: '0',
    netAmount: '0',
    originalAmount: '0',
    exchangeRate: '1',
    functionalAmount: '0',
    paymentStatus: 'PAID',
    approvalStatus: 'APPROVED',
    description: 'test expense',
    sourceChannel: 'MANUAL',
    status: 'POSTED',
    version: 1,
    ...overrides,
  };
}

test('dashboard expense analytics only charts posted outflows in the selected date and department scope', () => {
  const analytics = buildDashboardExpenseAnalytics({
    classifications: STANDARD_TRANSACTION_CLASSIFICATIONS,
    startDate: '2026-11-01',
    endDate: '2026-11-30',
    departmentId: 'dept-1',
    transactions: [
      transaction({ functionalAmount: '100.25', departmentId: 'dept-1' }),
      transaction({ id: 'tx-2', transactionDate: '2026-11-20', functionalAmount: '40', classificationCode: 'MARKETING_EXPENSE', departmentId: 'dept-1' }),
      transaction({ id: 'tx-3', transactionDate: '2026-10-31', functionalAmount: '999', departmentId: 'dept-1' }),
      transaction({ id: 'tx-4', functionalAmount: '999', status: 'DRAFT', departmentId: 'dept-1' }),
      transaction({ id: 'tx-5', functionalAmount: '999', classificationCode: 'REVENUE', departmentId: 'dept-1' }),
      transaction({ id: 'tx-6', functionalAmount: '999', departmentId: 'dept-2' }),
    ],
  });

  assert.equal(analytics.totalPostedOutflow, '140.250000');
  assert.equal(analytics.transactions.length, 2);
  assert.deepEqual(analytics.monthlySpend, [
    { month: '2026-11', amount: '140.250000', transactionCount: 2 },
  ]);
  assert.deepEqual(analytics.categorySpend.map((row) => [row.label, row.amount]), [
    ['Operating Expense', '100.250000'],
    ['Marketing Expense', '40.000000'],
  ]);
});

test('dashboard expense analytics returns empty chart series rather than fabricated data', () => {
  const analytics = buildDashboardExpenseAnalytics({
    classifications: STANDARD_TRANSACTION_CLASSIFICATIONS,
    transactions: [],
  });

  assert.deepEqual(analytics.monthlySpend, []);
  assert.deepEqual(analytics.categorySpend, []);
  assert.deepEqual(analytics.departmentSpend, []);
  assert.equal(analytics.totalPostedOutflow, '0.000000');
});

test('dashboard analytics fills unrecorded months and groups outflow by known and missing department', () => {
  const analytics = buildDashboardExpenseAnalytics({
    classifications: STANDARD_TRANSACTION_CLASSIFICATIONS,
    departments: [{ id: 'dept-1', name: 'Manufacturing' }],
    transactions: [
      transaction({ transactionDate: '2026-10-12', functionalAmount: '25', departmentId: 'dept-1' }),
      transaction({ id: 'tx-2', transactionDate: '2026-12-03', functionalAmount: '75', departmentId: 'dept-2' }),
      transaction({ id: 'tx-3', transactionDate: '2026-12-08', functionalAmount: '10', departmentId: null }),
    ],
  });

  assert.deepEqual(analytics.monthlySpend.map(({ month, amount, transactionCount }) => [
    month,
    amount,
    transactionCount,
  ]), [
    ['2026-10', '25.000000', 1],
    ['2026-11', '0.000000', 0],
    ['2026-12', '85.000000', 2],
  ]);
  assert.deepEqual(analytics.departmentSpend.map(({ label, amount, transactionCount }) => [
    label,
    amount,
    transactionCount,
  ]), [
    ['Departemen tidak terpetakan', '75.000000', 1],
    ['Manufacturing', '25.000000', 1],
    ['Tidak ditentukan', '10.000000', 1],
  ]);
});

test('dashboard narrative states observed concentration without claiming its cause or invented savings', () => {
  const analytics = buildDashboardExpenseAnalytics({
    classifications: STANDARD_TRANSACTION_CLASSIFICATIONS,
    departments: [{ id: 'dept-1', name: 'Manufacturing' }],
    transactions: [
      transaction({ functionalAmount: '75', departmentId: 'dept-1' }),
      transaction({ id: 'tx-2', functionalAmount: '25', classificationCode: 'MARKETING_EXPENSE', departmentId: 'dept-1' }),
    ],
  });
  const stages = buildDashboardExpenseNarrative({
    analytics,
    currency: 'IDR',
    formatAmount: (amount) => amount,
  });

  assert.deepEqual(stages.map((stage) => stage.key), [
    'descriptive',
    'diagnostic',
    'predictive',
    'prescriptive',
  ]);
  assert.match(stages[0].summary, /100\.000000 IDR dari 2 transaksi/);
  assert.match(stages[1].summary, /Operating Expense \(75\.0%/);
  assert.match(stages[1].detail, /bukan bukti pemborosan/);
  assert.match(stages[2].summary, /Belum ada tiga bulan/);
  assert.match(stages[3].summary, /bukan pemotongan merata/);
  assert.match(stages[3].detail, /belum dikuantifikasi/);
});

test('dashboard narrative projects only a transparent three-month run-rate baseline', () => {
  const analytics = buildDashboardExpenseAnalytics({
    classifications: STANDARD_TRANSACTION_CLASSIFICATIONS,
    transactions: [
      transaction({ transactionDate: '2026-10-12', functionalAmount: '10' }),
      transaction({ id: 'tx-2', transactionDate: '2026-11-12', functionalAmount: '20' }),
      transaction({ id: 'tx-3', transactionDate: '2026-12-12', functionalAmount: '30' }),
    ],
  });
  const stages = buildDashboardExpenseNarrative({
    analytics,
    currency: 'IDR',
    formatAmount: (amount) => amount,
  });

  assert.match(stages[2].summary, /20\.000000 IDR/);
  assert.match(stages[2].detail, /bukan ramalan statistik/);
});

test('dashboard narrative does not treat an unobserved zero-filled month as a baseline observation', () => {
  const analytics = buildDashboardExpenseAnalytics({
    classifications: STANDARD_TRANSACTION_CLASSIFICATIONS,
    transactions: [
      transaction({ transactionDate: '2026-10-12', functionalAmount: '10' }),
      transaction({ id: 'tx-2', transactionDate: '2026-12-12', functionalAmount: '30' }),
    ],
  });
  const stages = buildDashboardExpenseNarrative({
    analytics,
    currency: 'IDR',
    formatAmount: (amount) => amount,
  });

  assert.equal(analytics.monthlySpend[1].transactionCount, 0);
  assert.match(stages[2].summary, /Belum ada tiga bulan/);
});
