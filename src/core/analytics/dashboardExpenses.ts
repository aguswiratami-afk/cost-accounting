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
  departmentSpend: Array<{
    departmentId: string | null;
    label: string;
    amount: string;
    transactionCount: number;
  }>;
}

export function buildDashboardExpenseAnalytics(params: {
  transactions: readonly DomainTransactionRecord[];
  classifications: readonly TransactionClassification[];
  departments?: readonly { id: string; name: string }[];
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
  const departments = new Map<string, { amount: ReturnType<typeof d>; transactionCount: number }>();
  const departmentNames = new Map((params.departments ?? []).map(({ id, name }) => [id, name]));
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

    const departmentKey = transaction.departmentId ?? '';
    const departmentTotal = departments.get(departmentKey) ?? {
      amount: d(0),
      transactionCount: 0,
    };
    departmentTotal.amount = departmentTotal.amount.plus(amount);
    departmentTotal.transactionCount += 1;
    departments.set(departmentKey, departmentTotal);
  }

  const monthKeys = [...months.keys()].sort();
  const monthRange = monthKeys.length
    ? Array.from(
        { length: monthIndex(monthKeys[monthKeys.length - 1]) - monthIndex(monthKeys[0]) + 1 },
        (_, index) => monthKey(monthIndex(monthKeys[0]) + index)
      )
    : [];

  return {
    transactions,
    totalPostedOutflow: roundAmount(total),
    monthlySpend: monthRange.map((month) => {
      const value = months.get(month);
      return {
        month,
        amount: roundAmount(value?.amount ?? d(0)),
        transactionCount: value?.transactionCount ?? 0,
      };
    }),
    categorySpend: [...categories.entries()]
      .map(([code, value]) => ({
        code,
        label: outflowClassifications.get(code) ?? code,
        amount: roundAmount(value.amount),
        transactionCount: value.transactionCount,
      }))
      .sort((a, b) => d(b.amount).comparedTo(a.amount)),
    departmentSpend: [...departments.entries()]
      .map(([departmentId, value]) => ({
        departmentId: departmentId || null,
        label: departmentId
          ? departmentNames.get(departmentId) ?? 'Departemen tidak terpetakan'
          : 'Tidak ditentukan',
        amount: roundAmount(value.amount),
        transactionCount: value.transactionCount,
      }))
      .sort((a, b) => d(b.amount).comparedTo(a.amount)),
  };
}

function monthIndex(month: string): number {
  const [year, value] = month.split('-').map(Number);
  return year * 12 + value - 1;
}

function monthKey(index: number): string {
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${year}-${String(month).padStart(2, '0')}`;
}
