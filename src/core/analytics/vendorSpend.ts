import { d, roundAmount, roundPercentage } from '../calculation/precision.ts';
import type { MasterOption } from '../../services/domain/transactionLedgerStore.ts';
import type { DomainTransactionRecord } from '../../services/domain/transactionService.ts';
import type { TransactionClassification } from '../../services/domain/transactionClassifications.ts';

export interface VendorSpendRow {
  id: string;
  code: string;
  name: string;
  transactionCount: number;
  postedSpend: string;
  averageTransactionValue: string;
  shareOfOutflowPct: string;
  invoicesToFollowUp: number;
}

export interface VendorSpendSummary {
  vendors: VendorSpendRow[];
  totalPostedOutflow: string;
  attributedSpend: string;
  unassignedSpend: string;
  unassignedTransactionCount: number;
  invoicesToFollowUp: number;
}

export function calculateVendorSpend(params: {
  vendors: readonly MasterOption[];
  transactions: readonly DomainTransactionRecord[];
  classifications: readonly TransactionClassification[];
}): VendorSpendSummary {
  const vendorMap = new Map(params.vendors.map((vendor) => [vendor.id, vendor]));
  const outflowCodes = new Set(
    params.classifications
      .filter((classification) => classification.impactDirection === 'OUTFLOW')
      .map((classification) => classification.code)
  );
  const totals = new Map<string, { amount: ReturnType<typeof d>; count: number; invoices: number }>();
  let totalPostedOutflow = d(0);
  let attributedSpend = d(0);
  let unassignedSpend = d(0);
  let unassignedTransactionCount = 0;
  let invoicesToFollowUp = 0;

  for (const transaction of params.transactions) {
    if (transaction.status !== 'POSTED' || !outflowCodes.has(transaction.classificationCode)) {
      continue;
    }

    const amount = d(transaction.functionalAmount);
    totalPostedOutflow = totalPostedOutflow.plus(amount);
    if (transaction.paymentStatus !== 'PAID') invoicesToFollowUp += 1;

    const vendorId = transaction.vendorId;
    if (!vendorId || !vendorMap.has(vendorId)) {
      unassignedSpend = unassignedSpend.plus(amount);
      unassignedTransactionCount += 1;
      continue;
    }

    const current = totals.get(vendorId) ?? { amount: d(0), count: 0, invoices: 0 };
    current.amount = current.amount.plus(amount);
    current.count += 1;
    if (transaction.paymentStatus !== 'PAID') current.invoices += 1;
    totals.set(vendorId, current);
    attributedSpend = attributedSpend.plus(amount);
  }

  const vendors = params.vendors.map((vendor) => {
    const total = totals.get(vendor.id) ?? { amount: d(0), count: 0, invoices: 0 };
    return {
      id: vendor.id,
      code: vendor.code,
      name: vendor.name,
      transactionCount: total.count,
      postedSpend: roundAmount(total.amount),
      averageTransactionValue: total.count > 0
        ? roundAmount(total.amount.dividedBy(total.count))
        : '0.000000',
      shareOfOutflowPct: totalPostedOutflow.gt(0)
        ? roundPercentage(total.amount.dividedBy(totalPostedOutflow).times(100))
        : '0.0000',
      invoicesToFollowUp: total.invoices,
    };
  });

  vendors.sort((a, b) => d(b.postedSpend).comparedTo(a.postedSpend));

  return {
    vendors,
    totalPostedOutflow: roundAmount(totalPostedOutflow),
    attributedSpend: roundAmount(attributedSpend),
    unassignedSpend: roundAmount(unassignedSpend),
    unassignedTransactionCount,
    invoicesToFollowUp,
  };
}
