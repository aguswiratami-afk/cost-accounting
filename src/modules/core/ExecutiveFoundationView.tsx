import { useCallback, useEffect, useId, useMemo, useState } from 'react';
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
import { buildDashboardExpenseNarrative } from '../../core/analytics/dashboardExpenseNarrative.ts';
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

const CHART_COLORS = [
  'var(--ci-accent-gold)',
  'var(--ci-accent-cyan)',
  'var(--ci-accent-primary)',
  'var(--ci-accent-magenta)',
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
        departments: catalog?.departments ?? [],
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
              row.readiness === 'FOUNDATION_ACTIVE' ? 'text-warning font-medium' : 'text-ink-muted'
            }
          >
            {row.readiness === 'FOUNDATION_ACTIVE'
              ? 'Rute tersedia · belum diverifikasi'
              : 'Terjadwal'}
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

  const costNarrative = useMemo(
    () =>
      buildDashboardExpenseNarrative({
        analytics: expenseAnalytics,
        currency: funcCurrency,
        formatAmount: (amount) => formatTabularNumber(amount, funcScale),
      }),
    [expenseAnalytics, funcCurrency, funcScale]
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
                {loading || loadError ? '—' : formatTabularNumber(expenseAnalytics.totalPostedOutflow, funcScale)}
              </p>
            </div>
            <span className="text-[11px] text-ink-muted">
              {loading ? 'Memuat…' : loadError ? 'Data tidak tersedia' : `${expenseAnalytics.transactions.length} transaksi`}
            </span>
          </div>

          <section className="pt-3" aria-labelledby="expense-trend-heading">
            <div className="mb-2 flex items-center justify-between">
              <h3 id="expense-trend-heading" className="text-xs font-semibold text-ink-primary">Tren pengeluaran bulanan</h3>
              <TrendingUp className="h-3.5 w-3.5 text-cyan" aria-hidden="true" />
            </div>
            <MonthlySpendChart
              rows={expenseAnalytics.monthlySpend}
              currency={funcCurrency}
              scale={funcScale}
              loading={loading}
              error={loadError}
            />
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
            ) : loadError ? (
              <p className="text-xs text-ink-muted">Komposisi disembunyikan karena data ledger gagal dimuat.</p>
            ) : expenseAnalytics.categorySpend.length === 0 ? (
              <p className="text-xs text-ink-muted">Kategori biaya akan muncul ketika tersedia di ledger.</p>
            ) : (
              <CostCompositionChart
                rows={expenseAnalytics.categorySpend}
                total={expenseAnalytics.totalPostedOutflow}
                currency={funcCurrency}
                scale={funcScale}
              />
            )}
          </section>
        </SurfacePanel>
      </div>

      <SurfacePanel
        title="Analisis Biaya & Rekomendasi"
        subtitle="Narasi deskriptif → diagnostik → prediktif → preskriptif, dihitung dari transaksi POSTED sesuai filter."
        density="compact"
      >
        {loading ? (
          <div className="grid gap-3 xl:grid-cols-2" aria-label="Memuat analisis biaya">
            {[1, 2, 3, 4].map((item) => <div key={item} className="h-24 animate-pulse rounded-md bg-elevated" />)}
          </div>
        ) : loadError ? (
          <p className="text-sm text-ink-secondary">Analisis ditahan sampai data ledger berhasil dimuat. Gunakan “Coba lagi” di atas untuk memuat ulang.</p>
        ) : (
          <div className="grid gap-4 xl:grid-cols-12">
            <section className="min-w-0 xl:col-span-4" aria-labelledby="department-spend-heading">
              <h3 id="department-spend-heading" className="mb-2 text-xs font-semibold text-ink-primary">
                Outflow per departemen
              </h3>
              {expenseAnalytics.departmentSpend.length === 0 ? (
                <p className="rounded-md border border-subtle bg-elevated/40 p-3 text-xs text-ink-muted">
                  Belum ada transaksi POSTED untuk membandingkan departemen.
                </p>
              ) : (
                <DepartmentSpendChart
                  rows={expenseAnalytics.departmentSpend}
                  total={expenseAnalytics.totalPostedOutflow}
                  currency={funcCurrency}
                  scale={funcScale}
                />
              )}
            </section>
            <ol className="grid min-w-0 gap-2 md:grid-cols-2 xl:col-span-8">
              {costNarrative.map((stage, index) => (
                <li
                  key={stage.key}
                  className={`min-w-0 rounded-md border border-subtle bg-elevated/40 p-3 ${
                    stage.key === 'prescriptive' ? 'md:col-span-2' : ''
                  }`}
                >
                  <div className="mb-1.5 flex items-center gap-2">
                    <span
                      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-canvas"
                      style={{ backgroundColor: CHART_COLORS[index] }}
                      aria-hidden="true"
                    >
                      {index + 1}
                    </span>
                    <h3 className="text-xs font-semibold text-ink-primary">{stage.title}</h3>
                  </div>
                  <p className="text-xs leading-relaxed text-ink-primary">{stage.summary}</p>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-ink-secondary">{stage.detail}</p>
                  {stage.actions && (
                    <ul className="mt-2 space-y-1.5 border-t border-subtle pt-2 text-[11px] leading-relaxed text-ink-secondary">
                      {stage.actions.map((action) => (
                        <li key={action} className="flex gap-2">
                          <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-magenta" aria-hidden="true" />
                          <span>{action}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}
      </SurfacePanel>

      <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2 lg:grid-cols-4">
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

function MonthlySpendChart({
  rows,
  currency,
  scale,
  loading,
  error,
}: {
  rows: Array<{ month: string; amount: string; transactionCount: number }>;
  currency: string;
  scale: number;
  loading: boolean;
  error: string | null;
}) {
  const chartId = useId();
  const chartRows = rows.slice(-6);
  const maximum = chartRows.reduce(
    (max, row) => (d(row.amount).gt(max) ? d(row.amount) : max),
    d(0)
  );
  const points = chartRows.map((row, index) => {
    const ratio = maximum.gt(0) ? d(row.amount).dividedBy(maximum).toNumber() : 0;
    return {
      ...row,
      x: chartRows.length === 1 ? 320 : 38 + (index * 564) / (chartRows.length - 1),
      y: 145 - ratio * 104,
    };
  });
  const linePath = points.map((point, index) =>
    `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`
  ).join(' ');
  const areaPath = points.length > 1
    ? `${linePath} L ${points[points.length - 1].x} 154 L ${points[0].x} 154 Z`
    : '';
  const description = points.length
    ? points.map((point) =>
        `${point.month}: ${formatTabularNumber(point.amount, scale)} ${currency}, ${point.transactionCount} transaksi`
      ).join('; ')
    : 'Belum ada pengeluaran POSTED untuk ditampilkan.';

  if (loading) {
    return <div className="h-36 animate-pulse rounded-md bg-elevated" aria-label="Memuat tren pengeluaran" />;
  }
  if (error) {
    return <p className="py-4 text-xs text-ink-muted">Tren disembunyikan karena data ledger gagal dimuat.</p>;
  }
  if (rows.length === 0) {
    return <EmptyState title="Belum ada tren biaya" description="Grafik akan terisi dari transaksi outflow POSTED pada periode terpilih." />;
  }

  return (
    <figure>
      <svg
        className="h-36 w-full overflow-visible"
        viewBox="0 0 640 188"
        role="img"
        aria-labelledby={`${chartId}-title ${chartId}-description`}
      >
        <title id={`${chartId}-title`}>Tren pengeluaran bulanan</title>
        <desc id={`${chartId}-description`}>{description}</desc>
        {[41, 79, 117, 154].map((y) => (
          <line key={y} x1="30" x2="610" y1={y} y2={y} stroke="var(--ci-border-subtle)" strokeDasharray="3 5" />
        ))}
        {areaPath && <path d={areaPath} fill="var(--ci-accent-cyan)" fillOpacity="0.12" />}
        {points.length > 1 && (
          <path d={linePath} fill="none" stroke="var(--ci-accent-cyan)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        )}
        {points.map((point) => (
          <g key={point.month}>
            <circle cx={point.x} cy={point.y} r="5" fill="var(--ci-accent-gold)" stroke="var(--ci-bg-surface)" strokeWidth="2" />
            <text x={point.x} y="177" fill="var(--ci-text-muted)" fontSize="10" textAnchor="middle">
              {shortMonth(point.month)}
            </text>
          </g>
        ))}
      </svg>
      <figcaption className="mt-1 text-[10px] text-ink-muted">
        {points.length > 1 ? `Maksimal ${points.length} bulan terakhir · nilai ${currency} · hanya transaksi POSTED` : `1 bulan tersedia · nilai ${currency}`}
      </figcaption>
      <div className="sr-only">
        <table>
          <caption>Data tren pengeluaran bulanan dalam {currency}</caption>
          <thead>
            <tr><th scope="col">Bulan</th><th scope="col">Outflow</th><th scope="col">Transaksi</th></tr>
          </thead>
          <tbody>
            {points.map((point) => (
              <tr key={point.month}>
                <th scope="row">{point.month}</th>
                <td>{formatTabularNumber(point.amount, scale)} {currency}</td>
                <td>{point.transactionCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

function CostCompositionChart({
  rows,
  total,
  currency,
  scale,
}: {
  rows: Array<{ code: string; label: string; amount: string; transactionCount: number }>;
  total: string;
  currency: string;
  scale: number;
}) {
  const topRows = rows.slice(0, 3);
  const remainingRows = rows.slice(3);
  const slices = [
    ...topRows.map((row) => ({ label: row.label, amount: row.amount, key: row.code })),
    ...(remainingRows.length
      ? [{
          label: 'Kategori lainnya',
          amount: roundAmount(sumDecimals(remainingRows.map((row) => row.amount))),
          key: 'other',
        }]
      : []),
  ];
  const chartTotal = sumDecimals(slices.map((slice) => slice.amount));
  if (!chartTotal.gt(0)) {
    return <EmptyState title="Belum ada nilai biaya" description="Komposisi akan tersedia saat ledger memuat outflow POSTED bernilai positif." />;
  }

  let cursor = d(0);
  const gradient = slices.map((slice, index) => {
    const start = cursor.toDecimalPlaces(3).toNumber();
    cursor = cursor.plus(d(slice.amount).dividedBy(chartTotal).times(100));
    const end = index === slices.length - 1 ? 100 : cursor.toDecimalPlaces(3).toNumber();
    return `${CHART_COLORS[index % CHART_COLORS.length]} ${start}% ${end}%`;
  }).join(', ');

  return (
    <figure>
      <div className="flex items-center gap-3">
        <div
          className="relative h-28 w-28 shrink-0 rounded-full"
          style={{ backgroundImage: `conic-gradient(${gradient})` }}
          role="img"
          aria-label={`Komposisi outflow menurut kategori; total ${formatTabularNumber(total, scale)} ${currency}.`}
        >
          <div className="absolute inset-4 flex flex-col items-center justify-center rounded-full bg-surface">
            <span className="text-[9px] uppercase tracking-wide text-ink-muted">Total</span>
            <span className="max-w-full truncate px-1 font-mono text-[9px] font-semibold tabular-nums text-ink-primary">
              {formatTabularNumber(total, scale)}
            </span>
          </div>
        </div>
        <ul className="min-w-0 flex-1 space-y-1.5">
          {slices.map((slice, index) => {
            const share = chartTotal.gt(0)
              ? d(slice.amount).dividedBy(chartTotal).times(100).toDecimalPlaces(1).toFixed(1)
              : '0.0';
            return (
              <li key={slice.key} className="min-w-0 text-[10px]">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: CHART_COLORS[index % CHART_COLORS.length] }}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate text-ink-secondary">{slice.label}</span>
                  <span className="shrink-0 font-mono tabular-nums text-ink-primary">{share}%</span>
                </div>
                <p className="truncate pl-3.5 font-mono text-[9px] tabular-nums text-ink-muted">
                  {formatTabularNumber(slice.amount, scale)} {currency}
                </p>
              </li>
            );
          })}
        </ul>
      </div>
      <figcaption className="sr-only">Komposisi pengeluaran menurut kategori biaya, nilai dalam {currency}.</figcaption>
      <div className="sr-only">
        <table>
          <caption>Rincian komposisi pengeluaran dalam {currency}</caption>
          <thead><tr><th scope="col">Kategori</th><th scope="col">Outflow</th><th scope="col">Porsi</th></tr></thead>
          <tbody>
            {slices.map((slice) => (
              <tr key={slice.key}>
                <th scope="row">{slice.label}</th>
                <td>{formatTabularNumber(slice.amount, scale)} {currency}</td>
                <td>{chartTotal.gt(0) ? d(slice.amount).dividedBy(chartTotal).times(100).toDecimalPlaces(1).toFixed(1) : '0.0'}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

function DepartmentSpendChart({
  rows,
  total,
  currency,
  scale,
}: {
  rows: Array<{ departmentId: string | null; label: string; amount: string; transactionCount: number }>;
  total: string;
  currency: string;
  scale: number;
}) {
  const maximum = rows.reduce(
    (max, row) => (d(row.amount).gt(max) ? d(row.amount) : max),
    d(0)
  );

  return (
    <figure>
      <ul className="space-y-3">
        {rows.map((row, index) => {
          const width = maximum.gt(0) ? d(row.amount).dividedBy(maximum).times(100).toNumber() : 0;
          const share = d(total).gt(0) ? d(row.amount).dividedBy(d(total)).times(100).toDecimalPlaces(1).toFixed(1) : '0.0';
          return (
            <li key={row.departmentId ?? 'unassigned'}>
              <div className="mb-1 flex items-start justify-between gap-2 text-[10px]">
                <span className="min-w-0 truncate text-ink-secondary">{row.label}</span>
                <span className="shrink-0 font-mono tabular-nums text-ink-primary">{formatTabularNumber(row.amount, scale)} {currency}</span>
              </div>
              <div
                className="h-2 overflow-hidden rounded-full bg-elevated"
                role="img"
                aria-label={`${row.label}: ${formatTabularNumber(row.amount, scale)} ${currency}, ${share}% dari total`}
              >
                <div
                  className="h-full rounded-full"
                  style={{ width: `${width}%`, backgroundColor: CHART_COLORS[index % CHART_COLORS.length] }}
                />
              </div>
            </li>
          );
        })}
      </ul>
      <figcaption className="mt-3 text-[10px] text-ink-muted">
        Dibandingkan dengan transaksi POSTED dalam filter aktif.
      </figcaption>
      <div className="sr-only">
        <table>
          <caption>Outflow per departemen dalam {currency}</caption>
          <thead><tr><th scope="col">Departemen</th><th scope="col">Outflow</th><th scope="col">Jumlah transaksi</th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.departmentId ?? 'unassigned'}>
                <th scope="row">{row.label}</th>
                <td>{formatTabularNumber(row.amount, scale)} {currency}</td>
                <td>{row.transactionCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

function shortMonth(month: string): string {
  const [year, value] = month.split('-').map(Number);
  return new Intl.DateTimeFormat('id-ID', { month: 'short', year: '2-digit', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, value - 1, 1)))
    .replace('.', '');
}
