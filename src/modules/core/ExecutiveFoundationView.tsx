import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, CalendarDays, TrendingUp } from 'lucide-react';
import { NAV_ITEMS, type NavItemConfig } from '../../app/config/navigation.ts';
import { clientEnv } from '../../app/config/env.ts';
import { toAppError } from '../../lib/errors.ts';
import { useAppSession } from '../../contexts/AppSessionContext.tsx';
import {
  calcContributionMargin,
  calcContributionMarginRatioPct,
  calcGrossMarginPct,
  calcGrossProfit,
  calcNetRevenue,
  calcOperatingProfit,
} from '../../core/calculation/formulas/financialFormulas.ts';
import { d, roundAmount, sumDecimals } from '../../core/calculation/precision.ts';
import { buildDashboardExpenseAnalytics } from '../../core/analytics/dashboardExpenses.ts';
import {
  convertCurrencyWithFx,
  createMonetaryAmount,
  formatMoney,
  formatTabularNumber,
} from '../../lib/decimal.ts';
import {
  transactionLedgerStore,
  type LedgerMasterCatalog,
  type SandboxOutboxItem,
} from '../../services/domain/transactionLedgerStore.ts';
import type { DomainTransactionRecord } from '../../services/domain/transactionService.ts';
import { SurfacePanel } from '../../components/ui/Card.tsx';
import { DataTable, type DataColumn } from '../../components/ui/DataTable.tsx';
import { CurrencyInput, SearchInput, SelectInput } from '../../components/ui/Input.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Alert, EmptyState } from '../../components/ui/Feedback.tsx';
import type { CurrencyCode, RouteId } from '../../types/domain.ts';

const CURRENCY_OPTIONS: { value: CurrencyCode; label: string }[] = [
  { value: 'IDR', label: 'IDR — Indonesian Rupiah' },
  { value: 'USD', label: 'USD — US Dollar' },
  { value: 'EUR', label: 'EUR — Euro' },
  { value: 'SGD', label: 'SGD — Singapore Dollar' },
  { value: 'JPY', label: 'JPY — Japanese Yen' },
];

export function ExecutiveFoundationView({
  onNavigate,
}: {
  onNavigate: (routeId: RouteId) => void;
}) {
  const { supabaseConfigured, activeUserId, activeMembership, effectiveRole, canAccess } = useAppSession();

  const [catalog, setCatalog] = useState<LedgerMasterCatalog | null>(null);
  const [transactions, setTransactions] = useState<DomainTransactionRecord[]>([]);
  const [outbox, setOutbox] = useState<SandboxOutboxItem[]>([]);
  const [scope, setScope] = useState<'POSTED_ONLY' | 'INCLUDE_PENDING'>('INCLUDE_PENDING');
  const [selectedPeriodId, setSelectedPeriodId] = useState('ALL');
  const [selectedDepartmentId, setSelectedDepartmentId] = useState('ALL');
  const [transactionSearch, setTransactionSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Interactive Decimal.js & FX verification widget
  const [sourceAmount, setSourceAmount] = useState('125000000');
  const [sourceCurrency, setSourceCurrency] = useState<CurrencyCode>('IDR');
  const [targetCurrency, setTargetCurrency] = useState<CurrencyCode>('USD');
  const [fxRate, setFxRate] = useState('0.0000625');

  // Module readiness filter
  const [searchQuery, setSearchQuery] = useState('');
  const [phaseFilter, setPhaseFilter] = useState<'ALL' | 'Phase 1' | 'Phase 2' | 'Phase 3'>('ALL');

  const loadLedger = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const bundle = await transactionLedgerStore.loadLedgerBundle(
        activeUserId,
        activeMembership?.organizationId
      );
      setCatalog(bundle.catalog);
      setTransactions(bundle.transactions);
      setOutbox(bundle.outbox);
    } catch (error) {
      setLoadError(toAppError(error, 'DATABASE').userMessage);
    } finally {
      setLoading(false);
    }
  }, [activeUserId, activeMembership?.organizationId]);

  useEffect(() => {
    void loadLedger();
  }, [loadLedger]);

  const selectedPeriod = catalog?.periods.find((period) => period.id === selectedPeriodId);
  const scopedTransactions = useMemo(
    () =>
      transactions.filter((transaction) => {
        if (selectedPeriod && (
          transaction.transactionDate < selectedPeriod.startDate ||
          transaction.transactionDate > selectedPeriod.endDate
        )) return false;
        if (selectedDepartmentId !== 'ALL' && transaction.departmentId !== selectedDepartmentId) return false;
        return true;
      }),
    [transactions, selectedDepartmentId, selectedPeriod]
  );

  const executiveSummary = useMemo(() => {
    const activeRows = scopedTransactions.filter((t) => {
      if (t.status === 'VOIDED' || t.status === 'CANCELLED' || t.status === 'REVERSED') return false;
      if (scope === 'POSTED_ONLY') return t.status === 'POSTED';
      return true;
    });

    const grossRev = sumDecimals(
      activeRows
        .filter((t) => t.classificationCode === 'REVENUE' || t.classificationCode === 'OTHER_INCOME')
        .map((t) => t.functionalAmount)
    );
    const discountsReturns = sumDecimals(
      activeRows
        .filter((t) => t.classificationCode === 'DISCOUNT' || t.classificationCode === 'SALES_RETURN')
        .map((t) => t.functionalAmount)
    );
    const netRevenue = calcNetRevenue({
      grossRevenue: grossRev,
      discounts: discountsReturns,
    });

    const cogs = sumDecimals(
      activeRows
        .filter((t) =>
          ['DIRECT_MATERIAL_COST', 'DIRECT_LABOR_COST', 'MANUFACTURING_OVERHEAD', 'INVENTORY_PURCHASE'].includes(
            t.classificationCode
          )
        )
        .map((t) => t.functionalAmount)
    );
    const grossProfit = calcGrossProfit(netRevenue, cogs);
    const grossMarginPct = d(netRevenue).gt(0) ? calcGrossMarginPct(grossProfit, netRevenue) : null;

    const opex = sumDecimals(
      activeRows
        .filter((t) =>
          [
            'OPERATING_EXPENSE',
            'ADMINISTRATIVE_EXPENSE',
            'MARKETING_EXPENSE',
            'SELLING_EXPENSE',
            'GENERAL_EXPENSE',
          ].includes(t.classificationCode)
        )
        .map((t) => t.functionalAmount)
    );
    const ebit = calcOperatingProfit(grossProfit, opex);

    const variableCosts = sumDecimals(
      activeRows.flatMap((t) =>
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
    const contributionMargin = calcContributionMargin(netRevenue, variableCosts);
    const cmRatioPct = d(netRevenue).gt(0)
      ? calcContributionMarginRatioPct(contributionMargin, netRevenue)
      : null;

    const postedCount = scopedTransactions.filter((t) => t.status === 'POSTED').length;
    const unpostedCount = scopedTransactions.filter(
      (t) => t.status === 'DRAFT' || t.status === 'SUBMITTED' || t.status === 'APPROVED'
    ).length;

    return {
      netRevenue: roundAmount(netRevenue),
      cogs: roundAmount(cogs),
      grossProfit,
      grossMarginPct,
      opex: roundAmount(opex),
      ebit,
      contributionMargin,
      cmRatioPct,
      postedCount,
      unpostedCount,
      includedCount: activeRows.length,
    };
  }, [scopedTransactions, scope]);

  const expenseAnalytics = useMemo(
    () =>
      buildDashboardExpenseAnalytics({
        transactions: scopedTransactions,
        classifications: catalog?.classifications ?? [],
      }),
    [catalog?.classifications, scopedTransactions]
  );

  const visibleExpenseTransactions = useMemo(() => {
    const query = transactionSearch.trim().toLowerCase();
    return expenseAnalytics.transactions
      .filter((transaction) =>
        !query ||
        transaction.transactionNumber.toLowerCase().includes(query) ||
        transaction.description.toLowerCase().includes(query) ||
        transaction.classificationCode.toLowerCase().includes(query)
      )
      .slice(0, 7);
  }, [expenseAnalytics.transactions, transactionSearch]);

  const conversionResult = useMemo(() => {
    try {
      const src = createMonetaryAmount(sourceAmount || '0', sourceCurrency);
      const converted = convertCurrencyWithFx(src, targetCurrency, fxRate || '1');
      return {
        ok: true as const,
        sourceFormatted: formatMoney(src, sourceCurrency === 'IDR' ? 'id-ID' : 'en-US'),
        targetFormatted: formatMoney(converted, targetCurrency === 'IDR' ? 'id-ID' : 'en-US'),
        rawTarget: converted.amount,
      };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : 'Invalid numeric input',
      };
    }
  }, [sourceAmount, sourceCurrency, targetCurrency, fxRate]);

  const filteredModules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return NAV_ITEMS.filter((item) => {
      if (phaseFilter !== 'ALL' && item.phaseTarget !== phaseFilter) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.groupLabel.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, phaseFilter]);

  const funcCurrency = catalog?.functionalCurrency ?? 'IDR';
  const funcScale = funcCurrency === 'IDR' || funcCurrency === 'JPY' ? 0 : 2;
  const pendingOutboxCount = outbox.filter((o) => o.syncStatus === 'PENDING_SYNC').length;

  const columns: DataColumn<NavItemConfig>[] = [
    {
      key: 'module',
      header: 'Modul',
      render: (row) => (
        <button
          type="button"
          onClick={() => onNavigate(row.id)}
          className="text-left font-medium text-ink-primary hover:text-accent transition-colors"
        >
          {row.label}
        </button>
      ),
    },
    {
      key: 'domain',
      header: 'Domain',
      render: (row) => <span className="text-ink-secondary">{row.groupLabel}</span>,
    },
    {
      key: 'permission',
      header: 'Izin Akses (RBAC)',
      render: (row) => (
        <span className="font-mono text-xs text-ink-secondary">
          {row.requiredPermission}
          <span className="mx-1.5 text-ink-muted">/</span>
          <span className={canAccess(row.requiredPermission) ? 'text-positive' : 'text-warning'}>
            {canAccess(row.requiredPermission) ? 'Diizinkan' : 'Dibatasi'}
          </span>
        </span>
      ),
    },
    {
      key: 'phase',
      header: 'Fase & Status',
      align: 'right',
      render: (row) => (
        <span className="text-ink-secondary">
          {row.phaseTarget} ·{' '}
          <span
            className={
              row.readiness === 'FOUNDATION_ACTIVE' ? 'text-positive font-medium' : 'text-ink-muted'
            }
          >
            {row.readiness === 'FOUNDATION_ACTIVE' ? 'Aktif' : 'Terjadwal'}
          </span>
        </span>
      ),
    },
  ];

  const expenseColumns: DataColumn<DomainTransactionRecord>[] = [
    { key: 'date', header: 'Tanggal', render: (row) => row.transactionDate },
    { key: 'transaction', header: 'Transaksi', render: (row) => row.transactionNumber },
    {
      key: 'description',
      header: 'Deskripsi',
      render: (row) => <span className="block max-w-[260px] truncate">{row.description}</span>,
    },
    { key: 'category', header: 'Kategori', render: (row) => row.classificationCode.replaceAll('_', ' ') },
    {
      key: 'amount',
      header: `Nilai (${funcCurrency})`,
      align: 'right',
      render: (row) => formatTabularNumber(row.functionalAmount, funcScale),
    },
  ];

  const maxMonthlySpend = expenseAnalytics.monthlySpend.reduce(
    (max, row) => (d(row.amount).gt(max) ? d(row.amount) : max),
    d(0)
  );
  const maxCategorySpend = expenseAnalytics.categorySpend.reduce(
    (max, row) => (d(row.amount).gt(max) ? d(row.amount) : max),
    d(0)
  );
  const totalCost = roundAmount(sumDecimals([executiveSummary.cogs, executiveSummary.opex]));

  return (
    <div className="space-y-3">
      <header className="flex flex-col gap-3 border-b border-subtle pb-3 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-gold">
            <span className="h-1.5 w-1.5 rounded-full bg-gold" />
            Financial Intelligence
          </div>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-ink-primary">
            Executive Cost Dashboard
          </h1>
          <p className="mt-1 max-w-2xl text-xs text-ink-secondary">
            Snapshot biaya terposting, kinerja P&amp;L, dan aktivitas ledger organisasi.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-1.5 min-[360px]:grid-cols-2 xl:flex xl:items-end">
          <SelectInput
            id="dashboard-period"
            label="Periode"
            value={selectedPeriodId}
            onChange={(event) => setSelectedPeriodId(event.target.value)}
            options={[
              { value: 'ALL', label: 'Semua periode' },
              ...(catalog?.periods ?? []).map((period) => ({ value: period.id, label: period.name })),
            ]}
          />
          <SelectInput
            id="dashboard-department"
            label="Departemen"
            value={selectedDepartmentId}
            onChange={(event) => setSelectedDepartmentId(event.target.value)}
            options={[
              { value: 'ALL', label: 'Semua departemen' },
              ...(catalog?.departments ?? []).map((department) => ({
                value: department.id,
                label: department.name,
              })),
            ]}
          />
          <SelectInput
            aria-label="Cakupan ledger transaksi"
            value={scope}
            onChange={(event) => setScope(event.target.value as 'POSTED_ONLY' | 'INCLUDE_PENDING')}
            options={[
              { value: 'INCLUDE_PENDING', label: 'Posted + pending' },
              { value: 'POSTED_ONLY', label: 'Posted saja' },
            ]}
          />
          <Button size="sm" variant="secondary" onClick={() => onNavigate('financial-reports')}>
            Laporan P&amp;L <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      </header>

      {loadError && (
        <Alert tone="negative" title="Data dashboard tidak dapat dimuat">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{loadError}</span>
            <Button size="sm" variant="secondary" onClick={() => void loadLedger()}>Coba lagi</Button>
          </div>
        </Alert>
      )}

      {!supabaseConfigured && (
        <Alert tone="warning" title="Mode ledger lokal">
          Tidak terhubung ke Supabase. Angka pada halaman ini berasal dari IndexedDB lokal/sandbox, bukan histori aktual cloud ({effectiveRole} · {clientEnv.appMode}).
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 xl:grid-cols-4">
        <DashboardMetric
          label="Pendapatan Bersih"
          value={formatTabularNumber(executiveSummary.netRevenue, funcScale)}
          currency={funcCurrency}
          detail={`${executiveSummary.includedCount} transaksi dalam cakupan`}
          accent="gold"
          loading={loading}
        />
        <DashboardMetric
          label="Total Biaya"
          value={formatTabularNumber(totalCost, funcScale)}
          currency={funcCurrency}
          detail={`HPP ${formatTabularNumber(executiveSummary.cogs, funcScale)} · OpEx ${formatTabularNumber(executiveSummary.opex, funcScale)}`}
          accent="cyan"
          loading={loading}
        />
        <DashboardMetric
          label="Laba Kotor"
          value={formatTabularNumber(executiveSummary.grossProfit, funcScale)}
          currency={funcCurrency}
          detail={`Gross margin ${executiveSummary.grossMarginPct ?? '—'}%`}
          accent="green"
          loading={loading}
        />
        <DashboardMetric
          label="Laba Operasional · EBIT"
          value={formatTabularNumber(executiveSummary.ebit, funcScale)}
          currency={funcCurrency}
          detail={`Margin kontribusi ${executiveSummary.cmRatioPct ?? '—'}%`}
          accent={d(executiveSummary.ebit).gte(0) ? 'green' : 'red'}
          loading={loading}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
        <SurfacePanel
          title="Pengeluaran Terbaru"
          subtitle="Transaksi outflow berstatus POSTED · nilai dalam functional currency"
          density="compact"
          className="xl:col-span-7"
          action={
            <div className="flex flex-wrap items-center gap-2">
              <SearchInput
                aria-label="Cari transaksi pengeluaran"
                placeholder="Cari transaksi..."
                value={transactionSearch}
                onChange={(event) => setTransactionSearch(event.target.value)}
                className="w-44"
              />
              <Button size="sm" variant="ghost" onClick={() => onNavigate('expenses')}>
                Semua biaya <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          }
        >
          <DataTable
            columns={expenseColumns}
            rows={visibleExpenseTransactions}
            getRowKey={(row) => row.id}
            density="compact"
            caption="Pengeluaran terbaru"
            isLoading={loading}
            errorMessage={loadError}
            onRetry={() => void loadLedger()}
            emptyTitle="Belum ada biaya terposting"
            emptyDescription="Transaksi outflow berstatus POSTED akan tampil di sini setelah dicatat."
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-subtle pt-2 text-[11px] text-ink-muted">
            <span>{executiveSummary.postedCount} transaksi posted · {executiveSummary.unpostedCount} belum posting</span>
            <span>{pendingOutboxCount} antrean sinkronisasi</span>
          </div>
        </SurfacePanel>

        <SurfacePanel
          title="Cost Snapshot"
          subtitle={`Belanja aktual berdasarkan ledger · ${funcCurrency}`}
          density="compact"
          className="xl:col-span-5"
          action={<CalendarDays className="h-4 w-4 text-gold" aria-hidden="true" />}
        >
          <div className="flex items-end justify-between gap-3 border-b border-subtle pb-3">
            <div>
              <p className="text-[11px] text-ink-secondary">Total outflow terposting</p>
              <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-ink-primary">
                {formatTabularNumber(expenseAnalytics.totalPostedOutflow, funcScale)}
              </p>
            </div>
            <span className="text-[11px] text-ink-muted">{expenseAnalytics.transactions.length} transaksi</span>
          </div>

          <section className="pt-3" aria-labelledby="expense-trend-heading">
            <div className="mb-2 flex items-center justify-between">
              <h3 id="expense-trend-heading" className="text-xs font-semibold text-ink-primary">Tren pengeluaran bulanan</h3>
              <TrendingUp className="h-3.5 w-3.5 text-cyan" aria-hidden="true" />
            </div>
            {loading ? (
              <div className="h-32 animate-pulse rounded-md bg-elevated" aria-label="Memuat tren pengeluaran" />
            ) : expenseAnalytics.monthlySpend.length === 0 ? (
              <EmptyState
                title="Belum ada tren biaya"
                description="Grafik akan terisi dari transaksi outflow POSTED pada periode terpilih."
              />
            ) : (
              <div
                className="flex h-32 items-end gap-2 overflow-x-auto border-b border-subtle pb-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                role="region"
                aria-label="Grafik tren pengeluaran bulanan, dapat digulir horizontal"
                tabIndex={0}
              >
                {expenseAnalytics.monthlySpend.map((month) => {
                  const height = maxMonthlySpend.gt(0)
                    ? Math.max(5, d(month.amount).dividedBy(maxMonthlySpend).times(100).toNumber())
                    : 0;
                  return (
                    <div
                      key={month.month}
                      className="flex h-full min-w-12 flex-1 flex-col items-center justify-end gap-1"
                      title={`${month.month}: ${formatTabularNumber(month.amount, funcScale)} ${funcCurrency} · ${month.transactionCount} transaksi`}
                    >
                      <span className="max-w-full truncate text-[9px] font-mono tabular-nums text-ink-muted">
                        {formatTabularNumber(month.amount, funcScale)}
                      </span>
                      <div className="flex h-16 w-full max-w-10 items-end overflow-hidden rounded-t-sm bg-elevated">
                        <div className="w-full rounded-t-sm bg-gold" style={{ height: `${height}%` }} />
                      </div>
                      <span className="text-[10px] text-ink-secondary">{month.month}</span>
                      <span className="sr-only">{month.transactionCount} transaksi</span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="pt-3" aria-labelledby="expense-mix-heading">
            <div className="mb-2 flex items-center justify-between">
              <h3 id="expense-mix-heading" className="text-xs font-semibold text-ink-primary">Komposisi biaya</h3>
              <span className="text-[10px] uppercase tracking-wider text-ink-muted">Top categories</span>
            </div>
            {loading ? (
              <div className="space-y-3" aria-label="Memuat komposisi biaya">
                {[1, 2, 3].map((item) => <div key={item} className="h-5 animate-pulse rounded bg-elevated" />)}
              </div>
            ) : expenseAnalytics.categorySpend.length === 0 ? (
              <p className="text-xs text-ink-muted">Kategori biaya akan muncul ketika tersedia di ledger.</p>
            ) : (
              <ul className="space-y-2.5">
                {expenseAnalytics.categorySpend.slice(0, 5).map((category, index) => {
                  const width = maxCategorySpend.gt(0)
                    ? d(category.amount).dividedBy(maxCategorySpend).times(100).toNumber()
                    : 0;
                  return (
                    <li key={category.code}>
                      <div className="mb-0.5 flex justify-between gap-3 text-[10px]">
                        <span className="truncate text-ink-secondary">{category.label}</span>
                        <span className="shrink-0 font-mono tabular-nums text-ink-primary">
                          {formatTabularNumber(category.amount, funcScale)}
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-elevated">
                        <div
                          className={`h-full rounded-full ${index === 0 ? 'bg-gold' : index === 1 ? 'bg-cyan' : 'bg-accent'}`}
                          style={{ width: `${width}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </SurfacePanel>
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Button variant="secondary" onClick={() => onNavigate('transactions')}>Buku Besar Transaksi</Button>
        <Button variant="secondary" onClick={() => onNavigate('cost-structure')}>Struktur Biaya 11-Axis</Button>
        <Button variant="secondary" onClick={() => onNavigate('cost-allocation')}>Mesin Alokasi Biaya</Button>
        <Button variant="secondary" onClick={() => onNavigate('unit-economics')}>Unit Economics &amp; BEP</Button>
      </div>

      {/* Interactive Monetary & FX Precision Verifier */}
      <SurfacePanel
        title="Verifikator Presisi Moneter & Konversi FX (Decimal-Safe)"
        subtitle="Uji akurasi aritmetika 28-digit decimal.js serta aturan pemisahan mata uang ISO 4217 sebelum pencatatan ke ledger."
        density="compact"
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <CurrencyInput
            id="fx-source-amount"
            label="Nominal Awal"
            currency={sourceCurrency}
            value={sourceAmount}
            onChange={(e) => setSourceAmount(e.target.value)}
          />
          <SelectInput
            id="fx-source-currency"
            label="Mata Uang Asal"
            value={sourceCurrency}
            options={CURRENCY_OPTIONS}
            onChange={(e) => setSourceCurrency(e.target.value as CurrencyCode)}
          />
          <SelectInput
            id="fx-target-currency"
            label="Mata Uang Tujuan"
            value={targetCurrency}
            options={CURRENCY_OPTIONS}
            onChange={(e) => setTargetCurrency(e.target.value as CurrencyCode)}
          />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="fx-rate-input" className="text-xs font-medium text-ink-secondary">
              Pengali Kurs (FX Rate)
            </label>
            <input
              id="fx-rate-input"
              type="text"
              inputMode="decimal"
              value={fxRate}
              onChange={(e) => setFxRate(e.target.value)}
              className="w-full h-10 rounded-md bg-canvas border border-subtle px-3 text-right font-mono tabular-nums text-sm text-ink-primary focus-visible:outline-none focus-visible:border-accent focus-visible:ring-1 focus-visible:ring-accent"
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-subtle pt-3">
          {conversionResult.ok ? (
            <>
              <div className="text-xs text-ink-secondary">
                Input:{' '}
                <span className="font-mono tabular-nums text-ink-primary">
                  {conversionResult.sourceFormatted}
                </span>
                <span className="mx-2 text-ink-muted">·</span>
                Output Desimal Presisi:{' '}
                <span className="font-mono tabular-nums text-ink-primary">
                  {conversionResult.rawTarget} {targetCurrency}
                </span>
              </div>
              <div className="text-sm font-mono tabular-nums font-semibold text-accent">
                {conversionResult.targetFormatted}
              </div>
            </>
          ) : (
            <p className="text-xs text-negative">{conversionResult.error}</p>
          )}
        </div>
      </SurfacePanel>

      {/* Module Boundary & Phase Readiness Inventory */}
      <SurfacePanel
        title="Inventaris Modul & Kesiapan Sistem"
        subtitle="Arsitektur navigasi lengkap Cost Intelligence OS yang dipetakan ke fase implementasi dan kontrol akses RBAC."
        density="compact"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-elevated rounded-md border border-subtle">
              {(['ALL', 'Phase 1', 'Phase 2', 'Phase 3'] as const).map((phase) => (
                <button
                  key={phase}
                  type="button"
                  onClick={() => setPhaseFilter(phase)}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                    phaseFilter === phase
                      ? 'bg-surface text-ink-primary border border-subtle'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {phase === 'ALL' ? 'Semua' : phase}
                </button>
              ))}
            </div>
            <SearchInput
              aria-label="Filter modul"
              placeholder="Cari modul..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-48"
            />
          </div>
        }
      >
        <DataTable
          columns={columns}
          rows={filteredModules}
          getRowKey={(row) => row.id}
          density="compact"
          caption="Inventaris modul dan kesiapan sistem"
          emptyTitle="Tidak ada modul yang sesuai"
          emptyDescription="Sesuaikan kata kunci pencarian atau filter fase untuk menampilkan modul platform."
        />
      </SurfacePanel>
    </div>
  );
}

function DashboardMetric({
  label,
  value,
  currency,
  detail,
  accent,
  loading = false,
}: {
  label: string;
  value: string;
  currency: string;
  detail: string;
  accent: 'gold' | 'cyan' | 'green' | 'red';
  loading?: boolean;
}) {
  const accentClasses = {
    gold: 'text-gold',
    cyan: 'text-cyan',
    green: 'text-positive',
    red: 'text-negative',
  } as const;

  return (
    <article
      className="min-w-0 rounded-md border border-subtle bg-surface px-2.5 py-2.5 sm:px-3"
      aria-busy={loading}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-[10px] font-medium uppercase tracking-wide text-ink-secondary">{label}</p>
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${accent === 'gold' ? 'bg-gold' : accent === 'cyan' ? 'bg-cyan' : accent === 'green' ? 'bg-positive' : 'bg-negative'}`} />
      </div>
      {loading ? (
        <div className="mt-1.5 h-5 animate-pulse rounded bg-elevated" aria-label={`Memuat ${label}`} />
      ) : (
        <p className={`mt-1.5 truncate font-mono text-base font-semibold tabular-nums sm:text-lg ${accentClasses[accent]}`}>
          <span className="mr-1 text-[10px] font-medium text-ink-muted">{currency}</span>
          {value}
        </p>
      )}
      <p className="mt-0.5 truncate text-[10px] text-ink-muted">{loading ? 'Memuat data ledger…' : detail}</p>
    </article>
  );
}
