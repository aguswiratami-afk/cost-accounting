import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDashboardExpenseAnalytics } from '../src/core/analytics/dashboardExpenses.ts';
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
  assert.equal(analytics.totalPostedOutflow, '0.000000');
});
