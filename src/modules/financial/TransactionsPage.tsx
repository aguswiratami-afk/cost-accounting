import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Eye, Plus, RotateCcw, Upload } from 'lucide-react';
import { Button } from '../../components/ui/Button.tsx';
import { SurfacePanel } from '../../components/ui/Card.tsx';
import { DataTable, type DataColumn } from '../../components/ui/DataTable.tsx';
import { Alert } from '../../components/ui/Feedback.tsx';
import { SearchInput, SelectInput, TextInput } from '../../components/ui/Input.tsx';
import { d, roundAmount, sumDecimals } from '../../core/calculation/precision.ts';
import { formatTabularNumber } from '../../lib/decimal.ts';
import { toAppError } from '../../lib/errors.ts';
import { useAppSession } from '../../contexts/AppSessionContext.tsx';
import type { ServiceContext } from '../../services/domain/schemas.ts';
import {
  transactionLedgerStore,
  type ImportBatchSummary,
  type LedgerMasterCatalog,
  type SandboxOutboxItem,
  type TransactionStatusHistoryItem,
} from '../../services/domain/transactionLedgerStore.ts';
import {
  exportTransactionsToCsv,
  type DomainTransactionRecord,
} from '../../services/domain/transactionService.ts';
import { auditService } from '../../services/domain/syncAuditService.ts';
import { TransactionEntryDrawer } from './TransactionEntryDrawer.tsx';
import { TransactionImportModal } from './TransactionImportModal.tsx';
import { TransactionDetailModal } from './TransactionDetailModal.tsx';

type PageTab = 'ledger' | 'classifications' | 'batches';
export type ImpactDirectionFilter = 'ALL' | 'INFLOW' | 'OUTFLOW' | 'ADJUSTMENT';

const STATUS_TONE_CLASS: Record<string, string> = {
  POSTED: 'text-positive font-semibold',
  APPROVED: 'text-accent font-medium',
  SUBMITTED: 'text-warning font-medium',
  DRAFT: 'text-ink-secondary',
  REJECTED: 'text-negative font-medium',
  REVERSED: 'text-warning font-semibold',
  VOIDED: 'text-ink-muted line-through',
  CANCELLED: 'text-ink-muted',
};

export function TransactionsPage({
  initialImpactFilter = 'ALL',
  pageHeading = 'Buku Besar Transaksi Keuangan',
  pageSubtitle = 'Catat transaksi multi-mata uang, 18 klasifikasi lintas industri, batch import CSV, approval berjenjang, dan posting ledger yang immutable.',
}: {
  initialImpactFilter?: ImpactDirectionFilter;
  pageHeading?: string;
  pageSubtitle?: string;
}) {
  const { activeUserId, effectiveRole, activeMembership, canAccess } = useAppSession();
  const [activeTab, setActiveTab] = useState<PageTab>('ledger');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [catalog, setCatalog] = useState<LedgerMasterCatalog | null>(null);
  const [transactions, setTransactions] = useState<DomainTransactionRecord[]>([]);
  const [history, setHistory] = useState<TransactionStatusHistoryItem[]>([]);
  const [batches, setBatches] = useState<ImportBatchSummary[]>([]);
  const [outbox, setOutbox] = useState<SandboxOutboxItem[]>([]);

  // Filter & table state (Section 14.1)
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [impactFilter, setImpactFilter] = useState<ImpactDirectionFilter>(initialImpactFilter);
  const [classFilter, setClassFilter] = useState('ALL');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [costCenterFilter, setCostCenterFilter] = useState('ALL');
  const [currencyFilter, setCurrencyFilter] = useState('ALL');
  const [approvalFilter, setApprovalFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  useEffect(() => {
    setImpactFilter(initialImpactFilter);
    setPage(1);
  }, [initialImpactFilter]);

  const [sortKey, setSortKey] = useState<string>('transactionDate');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [hiddenColumns, setHiddenColumns] = useState<Set<string>>(() => new Set(['sourceChannel']));
  const [showColumnPicker, setShowColumnPicker] = useState(false);

  // Modals
  const [isEntryOpen, setIsEntryOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [selectedTx, setSelectedTx] = useState<DomainTransactionRecord | null>(null);
  const [syncingOutbox, setSyncingOutbox] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const bundle = await transactionLedgerStore.loadLedgerBundle(
        activeUserId,
        activeMembership?.organizationId
      );
      setCatalog(bundle.catalog);
      setTransactions(bundle.transactions);
      setHistory(bundle.history);
      setBatches(bundle.batches);
      setOutbox(bundle.outbox);
    } catch (err) {
      setErrorMsg(toAppError(err, 'DATABASE').userMessage);
    } finally {
      setLoading(false);
    }
  }, [activeUserId, activeMembership?.organizationId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const serviceCtx: ServiceContext = useMemo(
    () => ({
      userId: activeUserId,
      organizationId: catalog?.organizationId ?? '22222222-2222-4222-8222-222222222222',
      roleCode: effectiveRole,
    }),
    [activeUserId, catalog, effectiveRole]
  );

  const canWrite = canAccess('financial:write');

  const classificationImpactLookup = useMemo(
    () =>
      new Map(
        (catalog?.classifications ?? []).map((c) => [c.code.toUpperCase(), c.impactDirection])
      ),
    [catalog]
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = transactions.filter((tx) => {
      if (impactFilter !== 'ALL') {
        const dir =
          classificationImpactLookup.get(tx.classificationCode.toUpperCase()) ??
          (tx.transactionType === 'REVENUE' ? 'INFLOW' : 'OUTFLOW');
        if (dir !== impactFilter) return false;
      }
      if (
        q &&
        !tx.transactionNumber.toLowerCase().includes(q) &&
        !tx.description.toLowerCase().includes(q) &&
        !tx.classificationCode.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (dateFrom && tx.transactionDate < dateFrom) return false;
      if (dateTo && tx.transactionDate > dateTo) return false;
      if (classFilter !== 'ALL' && tx.classificationCode !== classFilter) return false;
      if (branchFilter !== 'ALL' && tx.branchId !== branchFilter) return false;
      if (deptFilter !== 'ALL' && tx.departmentId !== deptFilter) return false;
      if (costCenterFilter !== 'ALL' && tx.costCenterId !== costCenterFilter) return false;
      if (currencyFilter !== 'ALL' && tx.currencyCode !== currencyFilter) return false;
      if (approvalFilter !== 'ALL' && tx.approvalStatus !== approvalFilter) return false;
      if (statusFilter !== 'ALL' && tx.status !== statusFilter) return false;
      return true;
    });

    const sorted = [...list].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'transactionNumber':
          cmp = a.transactionNumber.localeCompare(b.transactionNumber);
          break;
        case 'classificationCode':
          cmp = a.classificationCode.localeCompare(b.classificationCode);
          break;
        case 'functionalAmount':
          cmp = d(a.functionalAmount).comparedTo(d(b.functionalAmount));
          break;
        case 'netAmount':
          cmp = d(a.netAmount).comparedTo(d(b.netAmount));
          break;
        case 'status':
          cmp = a.status.localeCompare(b.status);
          break;
        case 'transactionDate':
        default:
          cmp = a.transactionDate.localeCompare(b.transactionDate);
          break;
      }
      return sortDirection === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [
    transactions,
    impactFilter,
    classificationImpactLookup,
    search,
    dateFrom,
    dateTo,
    classFilter,
    branchFilter,
    deptFilter,
    costCenterFilter,
    currencyFilter,
    approvalFilter,
    statusFilter,
    sortKey,
    sortDirection,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const pagedRows = useMemo(() => {
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, page, totalPages]);

  const kpi = useMemo(() => {
    const postedTotal = sumDecimals(
      transactions.filter((t) => t.status === 'POSTED').map((t) => t.functionalAmount)
    );
    const pendingReviewCount = transactions.filter(
      (t) => t.status === 'SUBMITTED' || t.status === 'APPROVED'
    ).length;
    const draftCount = transactions.filter((t) => t.status === 'DRAFT').length;
    return {
      totalCount: transactions.length,
      postedBaseTotal: roundAmount(postedTotal),
      pendingReviewCount,
      draftCount,
    };
  }, [transactions]);

  const costCenterLookup = useMemo(
    () => new Map((catalog?.costCenters ?? []).map((cc) => [cc.id, cc.code])),
    [catalog]
  );

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDirection('asc');
    }
  };

  const toggleColumn = (key: string) => {
    setHiddenColumns((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleExportCsv = () => {
    const csv = exportTransactionsToCsv(filteredRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const fileName = `cost-os-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
    auditService.recordAuditEvent(serviceCtx, {
      module: 'financial',
      action: 'financial.transactions.export_csv',
      entityType: 'transactions',
      resultStatus: 'SUCCESS',
      metadata: {
        fileName,
        exportedRows: filteredRows.length,
        impactFilter,
      },
    });
  };

  const resetFilters = () => {
    setSearch('');
    setDateFrom('');
    setDateTo('');
    setImpactFilter(initialImpactFilter);
    setClassFilter('ALL');
    setBranchFilter('ALL');
    setDeptFilter('ALL');
    setCostCenterFilter('ALL');
    setCurrencyFilter('ALL');
    setApprovalFilter('ALL');
    setStatusFilter('ALL');
    setPage(1);
  };

  const funcCurrency = catalog?.functionalCurrency ?? 'IDR';
  const funcScale = funcCurrency === 'IDR' || funcCurrency === 'JPY' ? 0 : 2;

  const columns: DataColumn<DomainTransactionRecord>[] = [
    {
      key: 'transactionNumber',
      header: 'Nomor Transaksi',
      sortable: true,
      hidden: hiddenColumns.has('transactionNumber'),
      render: (row) => (
        <span className="font-mono font-medium text-ink-primary">{row.transactionNumber}</span>
      ),
    },
    {
      key: 'transactionDate',
      header: 'Tanggal',
      sortable: true,
      hidden: hiddenColumns.has('transactionDate'),
      render: (row) => (
        <span className="font-mono tabular-nums text-ink-secondary">{row.transactionDate}</span>
      ),
    },
    {
      key: 'classificationCode',
      header: 'Klasifikasi',
      sortable: true,
      hidden: hiddenColumns.has('classificationCode'),
      render: (row) => (
        <span className="text-ink-primary">{row.classificationCode.replace(/_/g, ' ')}</span>
      ),
    },
    {
      key: 'description',
      header: 'Deskripsi',
      hidden: hiddenColumns.has('description'),
      render: (row) => (
        <span className="text-ink-secondary max-w-[220px] truncate block" title={row.description}>
          {row.description}
        </span>
      ),
    },
    {
      key: 'costCenter',
      header: 'Cost Center',
      hidden: hiddenColumns.has('costCenter'),
      render: (row) => (
        <span className="font-mono text-ink-secondary">
          {row.costCenterId ? costCenterLookup.get(row.costCenterId) ?? 'Terpetakan' : '—'}
        </span>
      ),
    },
    {
      key: 'netAmount',
      header: 'Net Asal',
      align: 'right',
      sortable: true,
      hidden: hiddenColumns.has('netAmount'),
      render: (row) => {
        const s = row.currencyCode === 'IDR' || row.currencyCode === 'JPY' ? 0 : 2;
        return (
          <span>
            {row.currencyCode} {formatTabularNumber(row.netAmount, s)}
          </span>
        );
      },
    },
    {
      key: 'functionalAmount',
      header: `Nilai Dasar (${funcCurrency})`,
      align: 'right',
      sortable: true,
      hidden: hiddenColumns.has('functionalAmount'),
      render: (row) => (
        <span className="font-semibold text-ink-primary">
          {formatTabularNumber(row.functionalAmount, funcScale)}
        </span>
      ),
    },
    {
      key: 'approvalStatus',
      header: 'Approval · Pembayaran',
      hidden: hiddenColumns.has('approvalStatus'),
      render: (row) => (
        <span className="text-ink-secondary">
          {row.approvalStatus} · {row.paymentStatus}
        </span>
      ),
    },
    {
      key: 'sourceChannel',
      header: 'Kanal Sumber',
      hidden: hiddenColumns.has('sourceChannel'),
      render: (row) => <span className="font-mono text-ink-muted">{row.sourceChannel}</span>,
    },
    {
      key: 'status',
      header: 'Status Posting',
      sortable: true,
      hidden: hiddenColumns.has('status'),
      render: (row) => (
        <span className={STATUS_TONE_CLASS[row.status] ?? 'text-ink-primary'}>{row.status}</span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Mode & RBAC Banner */}
      {catalog?.mode === 'LOCAL_SANDBOX' ? (
        <Alert tone="warning" title="Mode Ledger Lokal (Offline IndexedDB) — Supabase Standby">
          Koneksi PostgreSQL cloud berada dalam posisi standby hingga <code>VITE_SUPABASE_URL</code> dan sesi aktif tersedia. Pencatatan transaksi, batch import CSV, dan workflow approval tetap berjalan penuh dengan validasi decimal.js &amp; Zod di penyimpanan lokal browser.
        </Alert>
      ) : (
        <Alert tone="positive" title="Supabase Live Ledger Aktif">
          Seluruh transaksi dan audit trail persetujuan tersimpan langsung ke PostgreSQL multi-tenant dengan perlindungan Row-Level Security (RLS).
        </Alert>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <SurfacePanel>
          <p className="text-xs text-ink-secondary">Total Transaksi Ledger</p>
          <p className="text-xl font-semibold font-mono tabular-nums text-ink-primary mt-1">
            {kpi.totalCount}
          </p>
          <p className="text-xs text-ink-muted mt-1">{kpi.draftCount} entri berstatus Draft</p>
        </SurfacePanel>

        <SurfacePanel>
          <p className="text-xs text-ink-secondary">Total Nilai Posted ({funcCurrency})</p>
          <p className="text-xl font-semibold font-mono tabular-nums text-positive mt-1">
            {formatTabularNumber(kpi.postedBaseTotal, funcScale)}
          </p>
          <p className="text-xs text-ink-muted mt-1">Saldo ledger posted yang immutable</p>
        </SurfacePanel>

        <SurfacePanel>
          <p className="text-xs text-ink-secondary">Menunggu Approval / Posting</p>
          <p className="text-xl font-semibold font-mono tabular-nums text-warning mt-1">
            {kpi.pendingReviewCount}
          </p>
          <p className="text-xs text-ink-muted mt-1">
            Kebijakan SoD: {catalog?.enforceSegregationOfDuties ? 'Wajib (Enforced)' : 'Fleksibel'}
          </p>
        </SurfacePanel>

        <SurfacePanel>
          <p className="text-xs text-ink-secondary">Antrean Offline Outbox</p>
          <p className="text-xl font-semibold font-mono tabular-nums text-accent mt-1">
            {outbox.filter((o) => o.syncStatus === 'PENDING_SYNC').length}
          </p>
          <p className="text-xs text-ink-muted mt-1">{batches.length} batch import CSV</p>
        </SurfacePanel>
      </div>

      {/* Main Workspace */}
      <SurfacePanel
        title={pageHeading}
        subtitle={pageSubtitle}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onClick={handleExportCsv}>
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export CSV
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={!canWrite || !catalog}
              onClick={() => setIsImportOpen(true)}
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              Import CSV
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={!canWrite || !catalog}
              onClick={() => setIsEntryOpen(true)}
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Catat Transaksi
            </Button>
          </div>
        }
      >
        {/* Tab Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-subtle pb-3 mb-4">
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant={activeTab === 'ledger' ? 'primary' : 'ghost'}
              onClick={() => setActiveTab('ledger')}
            >
              Daftar Transaksi ({filteredRows.length})
            </Button>
            <Button
              size="sm"
              variant={activeTab === 'classifications' ? 'primary' : 'ghost'}
              onClick={() => setActiveTab('classifications')}
            >
              18 Klasifikasi Biaya &amp; Pendapatan
            </Button>
            <Button
              size="sm"
              variant={activeTab === 'batches' ? 'primary' : 'ghost'}
              onClick={() => setActiveTab('batches')}
            >
              Batch Import &amp; Outbox ({batches.length + outbox.length})
            </Button>
          </div>

          {activeTab === 'ledger' && (
            <div className="flex items-center gap-2 relative">
              <Button size="sm" variant="secondary" onClick={resetFilters}>
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset Filter
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setShowColumnPicker((v) => !v)}
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                Kolom
              </Button>

              {showColumnPicker && (
                <div className="absolute right-0 top-10 z-20 w-52 rounded-md border border-subtle bg-surface p-2.5 shadow-lg space-y-1.5 text-xs">
                  {columns.map((col) => (
                    <label key={col.key} className="flex items-center gap-2 cursor-pointer text-ink-primary">
                      <input
                        type="checkbox"
                        checked={!hiddenColumns.has(col.key)}
                        onChange={() => toggleColumn(col.key)}
                      />
                      <span>{col.header}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {activeTab === 'ledger' && (
          <div className="space-y-4">
            {/* Multi-dimensional filter grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <SearchInput
                placeholder="Cari nomor, catatan, tipe..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
              <TextInput
                type="date"
                aria-label="Tanggal mulai"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPage(1);
                }}
              />
              <TextInput
                type="date"
                aria-label="Tanggal akhir"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(1);
                }}
              />
              <SelectInput
                aria-label="Filter klasifikasi"
                value={classFilter}
                onChange={(e) => {
                  setClassFilter(e.target.value);
                  setPage(1);
                }}
                options={[
                  { value: 'ALL', label: 'Semua Klasifikasi (18)' },
                  ...(catalog?.classifications ?? []).map((c) => ({
                    value: c.code,
                    label: c.name,
                  })),
                ]}
              />
              <SelectInput
                aria-label="Filter status posting"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                options={[
                  { value: 'ALL', label: 'Semua Status Posting' },
                  { value: 'DRAFT', label: 'Draf (Draft)' },
                  { value: 'SUBMITTED', label: 'Diajukan (Submitted)' },
                  { value: 'APPROVED', label: 'Disetujui (Approved)' },
                  { value: 'POSTED', label: 'Terposting (Posted)' },
                  { value: 'REVERSED', label: 'Dibalik (Reversed)' },
                  { value: 'REJECTED', label: 'Ditolak (Rejected)' },
                  { value: 'CANCELLED', label: 'Dibatalkan (Cancelled)' },
                ]}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <SelectInput
                aria-label="Filter cabang"
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                options={[
                  { value: 'ALL', label: 'Semua Cabang (Branch)' },
                  ...(catalog?.branches ?? []).map((b) => ({ value: b.id, label: b.name })),
                ]}
              />
              <SelectInput
                aria-label="Filter departemen"
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                options={[
                  { value: 'ALL', label: 'Semua Departemen' },
                  ...(catalog?.departments ?? []).map((dOpt) => ({
                    value: dOpt.id,
                    label: dOpt.name,
                  })),
                ]}
              />
              <SelectInput
                aria-label="Filter cost center"
                value={costCenterFilter}
                onChange={(e) => setCostCenterFilter(e.target.value)}
                options={[
                  { value: 'ALL', label: 'Semua Cost Center' },
                  ...(catalog?.costCenters ?? []).map((cc) => ({ value: cc.id, label: cc.name })),
                ]}
              />
              <SelectInput
                aria-label="Filter mata uang"
                value={currencyFilter}
                onChange={(e) => setCurrencyFilter(e.target.value)}
                options={[
                  { value: 'ALL', label: 'Semua Mata Uang' },
                  { value: 'IDR', label: 'IDR' },
                  { value: 'USD', label: 'USD' },
                  { value: 'SGD', label: 'SGD' },
                  { value: 'EUR', label: 'EUR' },
                  { value: 'JPY', label: 'JPY' },
                ]}
              />
              <SelectInput
                aria-label="Filter status approval"
                value={approvalFilter}
                onChange={(e) => setApprovalFilter(e.target.value)}
                options={[
                  { value: 'ALL', label: 'Semua Status Approval' },
                  { value: 'NOT_REQUIRED', label: 'Tidak Diperlukan (Not Required)' },
                  { value: 'PENDING', label: 'Menunggu (Pending)' },
                  { value: 'APPROVED', label: 'Disetujui (Approved)' },
                  { value: 'REJECTED', label: 'Ditolak (Rejected)' },
                ]}
              />
            </div>

            <DataTable
              columns={columns}
              rows={pagedRows}
              getRowKey={(row) => row.id}
              isLoading={loading}
              errorMessage={errorMsg}
              onRetry={loadData}
              emptyTitle="Tidak ada transaksi yang sesuai"
              emptyDescription="Sesuaikan filter pencarian atau buat entri transaksi manual / import CSV untuk mengisi ledger."
              page={page}
              totalPages={totalPages}
              onPageChange={setPage}
              sortKey={sortKey}
              sortDirection={sortDirection}
              onSort={handleSort}
              onRowClick={(row) => setSelectedTx(row)}
            />
          </div>
        )}

        {activeTab === 'classifications' && (
          <DataTable
            columns={[
              {
                key: 'code',
                header: 'Kode',
                render: (c) => <span className="font-mono text-accent">{c.code}</span>,
              },
              { key: 'name', header: 'Nama Klasifikasi', render: (c) => c.name },
              {
                key: 'baseType',
                header: 'Tipe Dasar',
                render: (c) => <span className="font-mono text-ink-secondary">{c.baseTransactionType}</span>,
              },
              {
                key: 'direction',
                header: 'Arah Dampak',
                render: (c) => c.impactDirection,
              },
              {
                key: 'defaults',
                header: 'Taksonomi Biaya Bawaan',
                render: (c) => `${c.defaultDirectness} · ${c.defaultCostBehavior}`,
              },
              {
                key: 'description',
                header: 'Panduan Penggunaan',
                render: (c) => <span className="text-ink-secondary">{c.description}</span>,
              },
            ]}
            rows={catalog?.classifications ?? []}
            getRowKey={(c) => c.code}
          />
        )}

        {activeTab === 'batches' && (
          <div className="space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-ink-primary">Riwayat Batch Import CSV</p>
              <DataTable
                columns={[
                  {
                    key: 'id',
                    header: 'Batch ID',
                    render: (b) => <span className="font-mono text-accent">{b.id}</span>,
                  },
                  { key: 'fileName', header: 'File Sumber', render: (b) => b.fileName },
                  {
                    key: 'counts',
                    header: 'Valid / Error / Total',
                    align: 'right',
                    render: (b) => `${b.validRows} / ${b.errorRows} / ${b.totalRows}`,
                  },
                  { key: 'status', header: 'Status Batch', render: (b) => b.status },
                  {
                    key: 'createdAt',
                    header: 'Waktu Unggah',
                    render: (b) => b.createdAt.slice(0, 19).replace('T', ' '),
                  },
                ]}
                rows={batches}
                getRowKey={(b) => b.id}
                emptyTitle="Belum ada batch import CSV"
                emptyDescription="Gunakan tombol Import CSV untuk memvalidasi, mencegah duplikasi, dan menyimpan transaksi secara massal."
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-ink-primary">
                  Antrean Offline Sync Outbox (Draft Idempoten)
                </p>
                {catalog?.mode === 'SUPABASE_LIVE' && (
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={syncingOutbox || outbox.filter((o) => o.syncStatus === 'PENDING_SYNC').length === 0}
                    onClick={async () => {
                      if (!catalog) return;
                      setSyncingOutbox(true);
                      try {
                        await transactionLedgerStore.syncOfflineOutboxToSupabase({
                          ctx: serviceCtx,
                          catalog,
                        });
                        await loadData();
                      } finally {
                        setSyncingOutbox(false);
                      }
                    }}
                  >
                    {syncingOutbox ? 'Menyinkronkan...' : 'Sinkronkan Outbox ke Supabase'}
                  </Button>
                )}
                {catalog?.mode === 'LOCAL_SANDBOX' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      await transactionLedgerStore.resetLocalSandbox(serviceCtx.userId);
                      void loadData();
                    }}
                  >
                    Reset Data Sandbox Lokal
                  </Button>
                )}
              </div>
              <DataTable
                columns={[
                  {
                    key: 'operationId',
                    header: 'Operation ID',
                    render: (o) => <span className="font-mono text-ink-primary">{o.operationId}</span>,
                  },
                  {
                    key: 'transactionNumber',
                    header: 'Nomor Transaksi',
                    render: (o) => <span className="font-mono">{o.transactionNumber}</span>,
                  },
                  { key: 'operationType', header: 'Operasi', render: (o) => o.operationType },
                  {
                    key: 'idempotencyKey',
                    header: 'Idempotency Key',
                    render: (o) => <span className="font-mono text-ink-muted">{o.idempotencyKey}</span>,
                  },
                  { key: 'syncStatus', header: 'Status Sinkronisasi', render: (o) => o.syncStatus },
                ]}
                rows={outbox}
                getRowKey={(o) => o.operationId}
                emptyTitle="Antrean Outbox kosong"
                emptyDescription="Seluruh entri offline telah tersinkronisasi dan terekonsiliasi dengan ledger utama."
              />
            </div>
          </div>
        )}
      </SurfacePanel>

      {/* Modals */}
      {catalog && (
        <>
          <TransactionEntryDrawer
            isOpen={isEntryOpen}
            onClose={() => setIsEntryOpen(false)}
            ctx={serviceCtx}
            catalog={catalog}
            onCreated={() => void loadData()}
          />
          <TransactionImportModal
            isOpen={isImportOpen}
            onClose={() => setIsImportOpen(false)}
            ctx={serviceCtx}
            catalog={catalog}
            existingTransactions={transactions}
            onCommitted={() => void loadData()}
          />
          <TransactionDetailModal
            tx={selectedTx}
            history={history}
            isOpen={Boolean(selectedTx)}
            onClose={() => setSelectedTx(null)}
            ctx={serviceCtx}
            catalog={catalog}
            onUpdated={() => void loadData()}
          />
        </>
      )}
    </div>
  );
}
