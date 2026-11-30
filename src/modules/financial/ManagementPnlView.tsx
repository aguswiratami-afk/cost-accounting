import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { SurfacePanel } from '../../components/ui/Card.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { DataTable, type DataColumn } from '../../components/ui/DataTable.tsx';
import { SelectInput } from '../../components/ui/Input.tsx';
import { Alert, Modal } from '../../components/ui/Feedback.tsx';
import {
  calcGrossMarginPct,
  calcGrossProfit,
  calcNetProfit,
  calcNetProfitMarginPct,
  calcNetRevenue,
  calcOperatingLeverage,
  calcOperatingProfit,
} from '../../core/calculation/formulas/financialFormulas.ts';
import { d, roundAmount, roundPercentage, sumDecimals } from '../../core/calculation/precision.ts';
import { formatTabularNumber } from '../../lib/decimal.ts';
import { useAppSession } from '../../contexts/AppSessionContext.tsx';
import { auditService } from '../../services/domain/syncAuditService.ts';
import type { ServiceContext } from '../../services/domain/schemas.ts';
import {
  transactionLedgerStore,
  type LedgerMasterCatalog,
} from '../../services/domain/transactionLedgerStore.ts';
import type { DomainTransactionRecord } from '../../services/domain/transactionService.ts';

interface PnlLineRow {
  id: string;
  label: string;
  section: 'REVENUE' | 'COGS' | 'OPEX' | 'OTHER' | 'SUMMARY';
  formulaTag: string;
  amount: string;
  marginPct: string | null;
  matchingTransactions: DomainTransactionRecord[];
  isSummary?: boolean;
}

export function ManagementPnlView() {
  const { activeUserId, activeMembership, effectiveRole } = useAppSession();
  const [catalog, setCatalog] = useState<LedgerMasterCatalog | null>(null);
  const [transactions, setTransactions] = useState<DomainTransactionRecord[]>([]);
  const [periodId, setPeriodId] = useState('ALL');
  const [postingScope, setPostingScope] = useState<'POSTED_ONLY' | 'INCLUDE_PENDING'>(
    'INCLUDE_PENDING'
  );
  const [drilldownRow, setDrilldownRow] = useState<PnlLineRow | null>(null);

  const loadData = useCallback(async () => {
    const bundle = await transactionLedgerStore.loadLedgerBundle(
      activeUserId,
      activeMembership?.organizationId
    );
    setCatalog(bundle.catalog);
    setTransactions(bundle.transactions);
  }, [activeUserId, activeMembership?.organizationId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const serviceCtx: ServiceContext = useMemo(
    () => ({
      userId: activeUserId,
      organizationId:
        activeMembership?.organizationId ??
        catalog?.organizationId ??
        '22222222-2222-4222-8222-222222222222',
      roleCode: effectiveRole,
    }),
    [activeUserId, activeMembership?.organizationId, catalog?.organizationId, effectiveRole]
  );

  const scopedTransactions = useMemo(
    () =>
      transactions.filter((tx) => {
        if (periodId !== 'ALL' && tx.accountingPeriodId !== periodId) return false;
        if (tx.status === 'VOIDED' || tx.status === 'CANCELLED' || tx.status === 'REVERSED') {
          return false;
        }
        if (postingScope === 'POSTED_ONLY' && tx.status !== 'POSTED') return false;
        return true;
      }),
    [transactions, periodId, postingScope]
  );

  const unpostedCount = useMemo(
    () =>
      transactions.filter(
        (tx) =>
          (periodId === 'ALL' || tx.accountingPeriodId === periodId) &&
          (tx.status === 'DRAFT' || tx.status === 'SUBMITTED' || tx.status === 'APPROVED')
      ).length,
    [transactions, periodId]
  );

  const { rows, dolInfo } = useMemo(() => {
    const pick = (codes: string[]) =>
      scopedTransactions.filter((t) => codes.includes(t.classificationCode));
    const sumOf = (list: DomainTransactionRecord[]) =>
      roundAmount(sumDecimals(list.map((t) => t.functionalAmount)));

    const grossRevTxs = pick(['REVENUE', 'OTHER_INCOME']);
    const discRetTxs = pick(['DISCOUNT', 'SALES_RETURN']);
    const dmTxs = pick(['DIRECT_MATERIAL_COST', 'INVENTORY_PURCHASE']);
    const dlTxs = pick(['DIRECT_LABOR_COST']);
    const mohTxs = pick(['MANUFACTURING_OVERHEAD']);
    const opexTxs = pick([
      'OPERATING_EXPENSE',
      'ADMINISTRATIVE_EXPENSE',
      'MARKETING_EXPENSE',
      'SELLING_EXPENSE',
      'GENERAL_EXPENSE',
    ]);
    const finTaxTxs = pick(['FINANCIAL_EXPENSE', 'TAX', 'OTHER_EXPENSE']);

    const grossRev = sumOf(grossRevTxs);
    const discRet = sumOf(discRetTxs);
    const netRev = calcNetRevenue({ grossRevenue: grossRev, discounts: discRet });

    const dmAmt = sumOf(dmTxs);
    const dlAmt = sumOf(dlTxs);
    const mohAmt = sumOf(mohTxs);
    const totalCogs = roundAmount(d(dmAmt).plus(dlAmt).plus(mohAmt));

    const grossProfit = calcGrossProfit(netRev, totalCogs);
    const grossMarginPct = d(netRev).gt(0) ? calcGrossMarginPct(grossProfit, netRev) : null;

    const opexAmt = sumOf(opexTxs);
    const ebit = calcOperatingProfit(grossProfit, opexAmt);
    const finTaxAmt = sumOf(finTaxTxs);
    const netProfit = calcNetProfit(ebit, finTaxAmt);
    const netMarginPct = d(netRev).gt(0) ? calcNetProfitMarginPct(netProfit, netRev) : null;

    const variableOutflows = sumDecimals(
      scopedTransactions.flatMap((t) =>
        (t.lines ?? []).length > 0
          ? (t.lines ?? [])
              .filter((l) => l.costBehaviorOverride === 'VARIABLE')
              .map((l) => l.functionalLineAmount)
          : t.classificationCode === 'DIRECT_MATERIAL_COST' ||
              t.classificationCode === 'DIRECT_LABOR_COST'
            ? [t.functionalAmount]
            : []
      )
    );
    const cm = d(netRev).minus(variableOutflows);
    const dol = calcOperatingLeverage({ contributionMargin: cm, operatingProfitEbit: ebit });

    const shareOfRev = (amt: string): string | null =>
      d(netRev).gt(0) ? roundPercentage(d(amt).dividedBy(netRev).times(100)) : null;

    const pnlRows: PnlLineRow[] = [
      {
        id: 'gross-rev',
        label: 'Pendapatan Kotor & Pendapatan Lain (Gross Revenue)',
        section: 'REVENUE',
        formulaTag: 'SUM(REVENUE + OTHER_INCOME)',
        amount: grossRev,
        marginPct: shareOfRev(grossRev),
        matchingTransactions: grossRevTxs,
      },
      {
        id: 'discounts',
        label: 'Dikurangi: Retur Penjualan & Diskon Dagang',
        section: 'REVENUE',
        formulaTag: 'SUM(DISCOUNT + SALES_RETURN)',
        amount: roundAmount(d(discRet).negated()),
        marginPct: shareOfRev(discRet),
        matchingTransactions: discRetTxs,
      },
      {
        id: 'net-rev',
        label: 'Pendapatan Bersih (Net Revenue)',
        section: 'SUMMARY',
        formulaTag: 'NET_REVENUE@1.0.0',
        amount: netRev,
        marginPct: d(netRev).gt(0) ? '100.0000' : null,
        matchingTransactions: [...grossRevTxs, ...discRetTxs],
        isSummary: true,
      },
      {
        id: 'dm',
        label: 'Biaya Bahan Baku Langsung (Direct Material)',
        section: 'COGS',
        formulaTag: 'DIRECT_MATERIAL_COST',
        amount: dmAmt,
        marginPct: shareOfRev(dmAmt),
        matchingTransactions: dmTxs,
      },
      {
        id: 'dl',
        label: 'Biaya Tenaga Kerja Langsung (Direct Labor)',
        section: 'COGS',
        formulaTag: 'DIRECT_LABOR_COST',
        amount: dlAmt,
        marginPct: shareOfRev(dlAmt),
        matchingTransactions: dlTxs,
      },
      {
        id: 'moh',
        label: 'Overhead Pabrik (Manufacturing Overhead)',
        section: 'COGS',
        formulaTag: 'MANUFACTURING_OVERHEAD',
        amount: mohAmt,
        marginPct: shareOfRev(mohAmt),
        matchingTransactions: mohTxs,
      },
      {
        id: 'gross-profit',
        label: 'Laba Kotor (Gross Profit)',
        section: 'SUMMARY',
        formulaTag: 'GROSS_PROFIT@1.0.0',
        amount: grossProfit,
        marginPct: grossMarginPct,
        matchingTransactions: [...grossRevTxs, ...discRetTxs, ...dmTxs, ...dlTxs, ...mohTxs],
        isSummary: true,
      },
      {
        id: 'opex',
        label: 'Beban Operasional, Administrasi, Penjualan & Pemasaran (OpEx)',
        section: 'OPEX',
        formulaTag: 'SUM(OPEX_CLASSES)',
        amount: opexAmt,
        marginPct: shareOfRev(opexAmt),
        matchingTransactions: opexTxs,
      },
      {
        id: 'ebit',
        label: 'Laba Operasional (Operating Profit / EBIT)',
        section: 'SUMMARY',
        formulaTag: 'OPERATING_PROFIT@1.0.0',
        amount: ebit,
        marginPct: shareOfRev(ebit),
        matchingTransactions: scopedTransactions.filter(
          (t) => !['FINANCIAL_EXPENSE', 'TAX', 'OTHER_EXPENSE'].includes(t.classificationCode)
        ),
        isSummary: true,
      },
      {
        id: 'fin-tax',
        label: 'Beban Keuangan, Pajak & Beban Non-Operasional',
        section: 'OTHER',
        formulaTag: 'FIN + TAX + OTHER_EXP',
        amount: finTaxAmt,
        marginPct: shareOfRev(finTaxAmt),
        matchingTransactions: finTaxTxs,
      },
      {
        id: 'net-profit',
        label: 'Laba / (Rugi) Bersih (Net Profit / Loss)',
        section: 'SUMMARY',
        formulaTag: 'EBIT - NON_OPERATING_AND_TAX',
        amount: netProfit,
        marginPct: netMarginPct,
        matchingTransactions: scopedTransactions,
        isSummary: true,
      },
    ];

    return { rows: pnlRows, dolInfo: dol };
  }, [scopedTransactions]);

  const funcCurrency = catalog?.functionalCurrency ?? 'IDR';
  const scale = funcCurrency === 'IDR' || funcCurrency === 'JPY' ? 0 : 2;

  const handleExportCsv = () => {
    const csvLines = [
      ['Line Item', 'Formula Lineage', `Amount (${funcCurrency})`, '% of Net Revenue', 'Source Tx Count'].join(','),
      ...rows.map((r) =>
        [
          `"${r.label}"`,
          r.formulaTag,
          r.amount,
          r.marginPct ? `${r.marginPct}%` : 'N/A',
          String(r.matchingTransactions.length),
        ].join(',')
      ),
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const fileName = `management-pnl-${new Date().toISOString().slice(0, 10)}.csv`;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);

    auditService.recordAuditEvent(serviceCtx, {
      module: 'financial',
      action: 'financial.pnl.export_csv',
      entityType: 'reports',
      resultStatus: 'SUCCESS',
      metadata: { fileName, periodId, postingScope },
    });
  };

  const columns: DataColumn<PnlLineRow>[] = [
    {
      key: 'label',
      header: 'Pos Laporan Management P&L',
      render: (r) => (
        <span className={r.isSummary ? 'font-semibold text-ink-primary' : 'text-ink-secondary pl-3'}>
          {r.label}
        </span>
      ),
    },
    {
      key: 'formulaTag',
      header: 'Formula Lineage',
      render: (r) => <span className="font-mono text-xs text-ink-muted">{r.formulaTag}</span>,
    },
    {
      key: 'amount',
      header: `Nominal (${funcCurrency})`,
      align: 'right',
      render: (r) => (
        <span
          className={`font-mono tabular-nums ${
            r.isSummary
              ? d(r.amount).gte(0)
                ? 'font-semibold text-positive'
                : 'font-semibold text-negative'
              : 'text-ink-primary'
          }`}
        >
          {formatTabularNumber(r.amount, scale)}
        </span>
      ),
    },
    {
      key: 'marginPct',
      header: '% Net Revenue',
      align: 'right',
      render: (r) => (
        <span className="font-mono tabular-nums text-ink-secondary">
          {r.marginPct ? `${r.marginPct}%` : 'N/A'}
        </span>
      ),
    },
    {
      key: 'drill',
      header: 'Ketertelusuran',
      align: 'right',
      render: (r) => (
        <button
          type="button"
          onClick={() => setDrilldownRow(r)}
          className="text-xs font-mono text-accent hover:underline"
        >
          {r.matchingTransactions.length} tx · Lihat Transaksi
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-ink-primary tracking-tight">
            Laporan Laba Rugi Manajemen (Management P&amp;L)
          </h1>
          <p className="text-sm text-ink-secondary mt-1 max-w-3xl">
            Laporan profitabilitas kontribusi dan absorpsi yang dihitung dengan presisi 28-digit desimal, lengkap dengan audit drill-down langsung ke sumber transaksi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-44">
            <SelectInput
              aria-label="Filter periode P&L"
              value={periodId}
              onChange={(e) => setPeriodId(e.target.value)}
              options={[
                { value: 'ALL', label: 'Semua Periode' },
                ...(catalog?.periods ?? []).map((p) => ({ value: p.id, label: p.name })),
              ]}
            />
          </div>
          <div className="w-56">
            <SelectInput
              aria-label="Cakupan status posting"
              value={postingScope}
              onChange={(e) =>
                setPostingScope(e.target.value as 'POSTED_ONLY' | 'INCLUDE_PENDING')
              }
              options={[
                { value: 'INCLUDE_PENDING', label: 'Posted + Pratinjau Unposted' },
                { value: 'POSTED_ONLY', label: 'Hanya Posted Teraudit' },
              ]}
            />
          </div>
          <Button size="sm" variant="secondary" onClick={handleExportCsv}>
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export P&amp;L CSV
          </Button>
        </div>
      </div>

      {unpostedCount > 0 && (
        <Alert tone="warning" title="Keterbukaan Kelengkapan Data (Data Completeness)">
          Terdapat {unpostedCount} transaksi belum posting (DRAFT / SUBMITTED / APPROVED) pada periode terpilih. Ubah cakupan antara &ldquo;Hanya Posted Teraudit&rdquo; dan &ldquo;Posted + Pratinjau Unposted&rdquo; untuk mengevaluasi dampak operasional berjalan.
        </Alert>
      )}

      <SurfacePanel
        title="Laporan Laba Rugi (Management View)"
        subtitle={`Mata Uang Dasar: ${funcCurrency} · Operating Leverage (DOL): ${
          dolInfo.feasible
            ? `${dolInfo.degreeOfOperatingLeverage}x`
            : dolInfo.warning ?? 'N/A'
        }`}
      >
        <DataTable
          columns={columns}
          rows={rows}
          getRowKey={(r) => r.id}
        />
      </SurfacePanel>

      <Modal
        isOpen={Boolean(drilldownRow)}
        title={drilldownRow ? `Drill-Down · ${drilldownRow.label}` : 'Drill-Down'}
        onClose={() => setDrilldownRow(null)}
      >
        {drilldownRow && (
          <div className="space-y-3">
            <p className="text-xs text-ink-secondary">
              Formula Pos: <span className="font-mono text-ink-primary">{drilldownRow.formulaTag}</span> ·
              Total: <span className="font-mono font-semibold text-ink-primary">{funcCurrency} {formatTabularNumber(drilldownRow.amount, scale)}</span>
            </p>
            <DataTable
              columns={[
                {
                  key: 'num',
                  header: 'No. Tx',
                  render: (tx) => <span className="font-mono text-accent">{tx.transactionNumber}</span>,
                },
                { key: 'date', header: 'Tanggal', render: (tx) => tx.transactionDate },
                { key: 'cls', header: 'Klasifikasi', render: (tx) => tx.classificationCode },
                { key: 'status', header: 'Status', render: (tx) => tx.status },
                {
                  key: 'amt',
                  header: `Dasar (${funcCurrency})`,
                  align: 'right',
                  render: (tx) => formatTabularNumber(tx.functionalAmount, scale),
                },
              ]}
              rows={drilldownRow.matchingTransactions}
              getRowKey={(tx) => tx.id}
              emptyTitle="Tidak ada transaksi sumber"
              emptyDescription="Tidak ditemukan transaksi pada filter periode dan status posting aktif yang membentuk pos P&L ini."
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
