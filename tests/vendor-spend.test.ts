import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateVendorSpend } from '../src/core/analytics/vendorSpend.ts';
import { STANDARD_TRANSACTION_CLASSIFICATIONS } from '../src/services/domain/transactionClassifications.ts';
import type { DomainTransactionRecord } from '../src/services/domain/transactionService.ts';

const vendor = { id: 'vendor-1', code: 'V-001', name: 'Vendor One' };

function transaction(overrides: Partial<DomainTransactionRecord>): DomainTransactionRecord {
  return {
    id: 'tx-1',
    organizationId: 'org-1',
    accountingPeriodId: 'period-1',
    transactionNumber: 'TX-001',
    transactionType: 'PURCHASE',
    classificationCode: 'DIRECT_MATERIAL_COST',
    transactionDate: '2026-01-01',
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
    description: 'test purchase',
    sourceChannel: 'MANUAL',
    status: 'POSTED',
    version: 1,
    ...overrides,
  };
}

test('vendor spend aggregates posted outflows with decimal-safe totals and invoice counts', () => {
  const result = calculateVendorSpend({
    vendors: [vendor],
    classifications: STANDARD_TRANSACTION_CLASSIFICATIONS,
    transactions: [
      transaction({ functionalAmount: '100000000.10', vendorId: vendor.id, paymentStatus: 'UNPAID' }),
      transaction({ id: 'tx-2', functionalAmount: '0.20', vendorId: vendor.id }),
      transaction({ id: 'tx-3', functionalAmount: '50', vendorId: null }),
      transaction({ id: 'tx-4', functionalAmount: '999999', status: 'DRAFT', vendorId: vendor.id }),
      transaction({ id: 'tx-5', functionalAmount: '999999', classificationCode: 'REVENUE', vendorId: vendor.id }),
    ],
  });

  assert.equal(result.totalPostedOutflow, '100000050.300000');
  assert.equal(result.attributedSpend, '100000000.300000');
  assert.equal(result.unassignedSpend, '50.000000');
  assert.equal(result.unassignedTransactionCount, 1);
  assert.equal(result.invoicesToFollowUp, 1);
  assert.equal(result.vendors[0].postedSpend, '100000000.300000');
  assert.equal(result.vendors[0].averageTransactionValue, '50000000.150000');
  assert.equal(result.vendors[0].shareOfOutflowPct, '100.0000');
});

test('vendor directory retains zero-spend entries and reports zero shares without divide-by-zero', () => {
  const result = calculateVendorSpend({
    vendors: [vendor],
    classifications: STANDARD_TRANSACTION_CLASSIFICATIONS,
    transactions: [],
  });

  assert.equal(result.vendors.length, 1);
  assert.equal(result.vendors[0].postedSpend, '0.000000');
  assert.equal(result.vendors[0].shareOfOutflowPct, '0.0000');
});
