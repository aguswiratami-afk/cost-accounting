import { d, roundAmount } from '../calculation/precision.ts';
import type { TransactionClassification } from '../../services/domain/transactionClassifications.ts';
import type { DomainTransactionRecord } from '../../services/domain/transactionService.ts';

export interface DashboardExpenseAnalytics {
  transactions: DomainTransactionRecord[];
  totalPostedOutflow: string;
  monthlySpend: Array<{ month: string; amount: string; transactionCount: number }>;
  categorySpend: Array<{
    code: string;
    label: string;
    amount: string;
    transactionCount: number;
  }>;
}

export function buildDashboardExpenseAnalytics(params: {
  transactions: readonly DomainTransactionRecord[];
  classifications: readonly TransactionClassification[];
  startDate?: string;
  endDate?: string;
  departmentId?: string;
}): DashboardExpenseAnalytics {
  const outflowClassifications = new Map(
    params.classifications
      .filter((classification) => classification.impactDirection === 'OUTFLOW')
      .map((classification) => [classification.code, classification.name])
  );
  const transactions = params.transactions
    .filter((transaction) => {
      if (transaction.status !== 'POSTED') return false;
      if (!outflowClassifications.has(transaction.classificationCode)) return false;
      if (params.startDate && transaction.transactionDate < params.startDate) return false;
      if (params.endDate && transaction.transactionDate > params.endDate) return false;
      if (params.departmentId && transaction.departmentId !== params.departmentId) return false;
      return true;
    })
    .sort((a, b) => b.transactionDate.localeCompare(a.transactionDate));

  const months = new Map<string, { amount: ReturnType<typeof d>; transactionCount: number }>();
  const categories = new Map<string, { amount: ReturnType<typeof d>; transactionCount: number }>();
  let total = d(0);

  for (const transaction of transactions) {
    const amount = d(transaction.functionalAmount);
    total = total.plus(amount);

    const month = transaction.transactionDate.slice(0, 7);
    const monthTotal = months.get(month) ?? { amount: d(0), transactionCount: 0 };
    monthTotal.amount = monthTotal.amount.plus(amount);
    monthTotal.transactionCount += 1;
    months.set(month, monthTotal);

    const categoryTotal = categories.get(transaction.classificationCode) ?? {
      amount: d(0),
      transactionCount: 0,
    };
    categoryTotal.amount = categoryTotal.amount.plus(amount);
    categoryTotal.transactionCount += 1;
    categories.set(transaction.classificationCode, categoryTotal);
  }

  return {
    transactions,
    totalPostedOutflow: roundAmount(total),
    monthlySpend: [...months.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, value]) => ({
        month,
        amount: roundAmount(value.amount),
        transactionCount: value.transactionCount,
      })),
    categorySpend: [...categories.entries()]
      .map(([code, value]) => ({
        code,
        label: outflowClassifications.get(code) ?? code,
        amount: roundAmount(value.amount),
        transactionCount: value.transactionCount,
      }))
      .sort((a, b) => d(b.amount).comparedTo(a.amount)),
  };
}
