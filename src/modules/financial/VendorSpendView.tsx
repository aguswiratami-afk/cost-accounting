import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '../../components/ui/Button.tsx';
import { SurfacePanel } from '../../components/ui/Card.tsx';
import { DataTable, type DataColumn } from '../../components/ui/DataTable.tsx';
import { Alert } from '../../components/ui/Feedback.tsx';
import { SearchInput } from '../../components/ui/Input.tsx';
import { calculateVendorSpend, type VendorSpendRow } from '../../core/analytics/vendorSpend.ts';
import { formatTabularNumber } from '../../lib/decimal.ts';
import { toAppError } from '../../lib/errors.ts';
import { useAppSession } from '../../contexts/AppSessionContext.tsx';
import type { ServiceContext } from '../../services/domain/schemas.ts';
import {
  transactionLedgerStore,
  type LedgerMasterCatalog,
} from '../../services/domain/transactionLedgerStore.ts';
import {
  exportTransactionsToCsv,
  type DomainTransactionRecord,
} from '../../services/domain/transactionService.ts';
import { auditService } from '../../services/domain/syncAuditService.ts';

export function VendorSpendView() {
  const { activeUserId, activeMembership, effectiveRole } = useAppSession();
  const [catalog, setCatalog] = useState<LedgerMasterCatalog | null>(null);
  const [transactions, setTransactions] = useState<DomainTransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [selectedVendorId, setSelectedVendorId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const bundle = await transactionLedgerStore.loadLedgerBundle(
        activeUserId,
        activeMembership?.organizationId
      );
      setCatalog(bundle.catalog);
      setTransactions(bundle.transactions);
    } catch (error) {
      setErrorMessage(toAppError(error, 'DATABASE').userMessage);
    } finally {
      setLoading(false);
    }
  }, [activeUserId, activeMembership?.organizationId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const summary = useMemo(
    () =>
      calculateVendorSpend({
        vendors: catalog?.vendors ?? [],
        transactions,
        classifications: catalog?.classifications ?? [],
      }),
    [catalog, transactions]
  );
  const filteredVendors = useMemo(() => {
    const query = search.trim().toLowerCase();
    return summary.vendors.filter(
      (vendor) =>
        !query ||
        vendor.name.toLowerCase().includes(query) ||
        vendor.code.toLowerCase().includes(query)
    );
  }, [search, summary.vendors]);
  const postedOutflows = useMemo(() => {
    const outflowCodes = new Set(
      (catalog?.classifications ?? [])
        .filter((classification) => classification.impactDirection === 'OUTFLOW')
        .map((classification) => classification.code)
    );
    const query = search.trim().toLowerCase();
    return transactions.filter(
      (transaction) =>
        transaction.status === 'POSTED' &&
        outflowCodes.has(transaction.classificationCode) &&
        (!selectedVendorId || transaction.vendorId === selectedVendorId) &&
        (!query ||
          transaction.transactionNumber.toLowerCase().includes(query) ||
          transaction.description.toLowerCase().includes(query))
    );
  }, [catalog?.classifications, search, selectedVendorId, transactions]);
  const serviceContext: ServiceContext = useMemo(
    () => ({
      userId: activeUserId,
      organizationId: catalog?.organizationId ?? activeMembership?.organizationId ?? '',
      roleCode: effectiveRole,
    }),
    [activeUserId, activeMembership?.organizationId, catalog?.organizationId, effectiveRole]
  );

  const exportCsv = () => {
    const csv = exportTransactionsToCsv(postedOutflows);
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    const fileName = `vendor-spend-${new Date().toISOString().slice(0, 10)}.csv`;
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
    auditService.recordAuditEvent(serviceContext, {
      module: 'financial',
      action: 'financial.vendor_spend.export_csv',
      entityType: 'vendors',
      resultStatus: 'SUCCESS',
      metadata: { fileName, exportedRows: postedOutflows.length, vendorId: selectedVendorId },
    });
  };

  const currency = catalog?.functionalCurrency ?? 'IDR';
  const scale = currency === 'IDR' || currency === 'JPY' ? 0 : 2;
  const vendorColumns: DataColumn<VendorSpendRow>[] = [
    {
      key: 'vendor',
      header: 'Vendor',
      render: (row) => (
        <button
          type="button"
          onClick={() => setSelectedVendorId((current) => current === row.id ? null : row.id)}
          aria-pressed={selectedVendorId === row.id}
          className="text-left font-medium text-ink-primary hover:text-accent"
        >
          {row.name} <span className="text-ink-muted">· {row.code}</span>
        </button>
      ),
    },
    { key: 'transactions', header: 'Transaksi', align: 'right', render: (row) => String(row.transactionCount) },
    {
      key: 'average',
      header: 'Rata-rata / Transaksi',
      align: 'right',
      render: (row) => formatTabularNumber(row.averageTransactionValue, scale),
    },
    {
      key: 'spend',
      header: `Belanja Tercatat (${currency})`,
      align: 'right',
      render: (row) => formatTabularNumber(row.postedSpend, scale),
    },
    {
      key: 'share',
      header: 'Porsi dari Arus Keluar',
      align: 'right',
      render: (row) => `${row.shareOfOutflowPct}%`,
    },
    { key: 'invoices', header: 'Invoice Belum Lunas', align: 'right', render: (row) => String(row.invoicesToFollowUp) },
  ];
  const transactionColumns: DataColumn<DomainTransactionRecord>[] = [
    { key: 'date', header: 'Tanggal', render: (row) => row.transactionDate },
    { key: 'number', header: 'Transaksi', render: (row) => row.transactionNumber },
    { key: 'description', header: 'Deskripsi', render: (row) => row.description },
    { key: 'payment', header: 'Pembayaran', render: (row) => row.paymentStatus },
    {
      key: 'amount',
      header: `Nilai Fungsional (${currency})`,
      align: 'right',
      render: (row) => formatTabularNumber(row.functionalAmount, scale),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-ink-primary tracking-tight">Analitik Belanja Vendor</h1>
          <p className="text-sm text-ink-secondary mt-1">
            Belanja diposting, konsentrasi pemasok, dan invoice yang memerlukan tindak lanjut.
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Sumber: {catalog?.mode === 'SUPABASE_LIVE' ? 'Supabase Live' : 'Ledger Lokal / Sandbox'} · Nilai disajikan dalam functional currency.
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={exportCsv} disabled={loading || postedOutflows.length === 0}>
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          Ekspor CSV
        </Button>
      </div>

      {catalog?.mode === 'LOCAL_SANDBOX' && (
        <Alert tone="warning" title="Data Ledger Lokal / Sandbox">
          Data yang ditampilkan berasal dari penyimpanan lokal sandbox, bukan riwayat aktual organisasi. Hubungkan Supabase untuk analisis ledger live.
        </Alert>
      )}
      {errorMessage && (
        <Alert tone="negative" title="Gagal memuat data vendor">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{errorMessage}</span>
            <Button size="sm" variant="secondary" onClick={() => void loadData()}>Coba lagi</Button>
          </div>
        </Alert>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <Metric label="Total Arus Keluar Diposting" value={`${currency} ${formatTabularNumber(summary.totalPostedOutflow, scale)}`} />
        <Metric label="Belanja Vendor Terpetakan" value={`${currency} ${formatTabularNumber(summary.attributedSpend, scale)}`} />
        <Metric label="Vendor Aktif di Ledger" value={String(summary.vendors.filter((vendor) => vendor.transactionCount > 0).length)} />
        <Metric label="Invoice Belum Lunas" value={String(summary.invoicesToFollowUp)} />
      </div>

      {summary.unassignedTransactionCount > 0 && (
        <Alert tone="info" title="Belanja belum terpetakan ke vendor">
          {summary.unassignedTransactionCount} transaksi diposting senilai {currency}{' '}
          {formatTabularNumber(summary.unassignedSpend, scale)} tidak memiliki vendor yang cocok di katalog.
        </Alert>
      )}

      <SurfacePanel
        title="Peringkat Belanja Vendor"
        subtitle="Nilai menggunakan functional currency dan hanya mencakup transaksi outflow berstatus POSTED."
        action={
          <div className="w-56">
            <SearchInput
              aria-label="Cari vendor atau transaksi"
              placeholder="Cari vendor, nomor, deskripsi..."
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setSelectedVendorId(null);
              }}
            />
          </div>
        }
      >
        <DataTable
          columns={vendorColumns}
          rows={filteredVendors}
          getRowKey={(row) => row.id}
          isLoading={loading}
          errorMessage={errorMessage}
          onRetry={() => void loadData()}
          emptyTitle="Belum ada data belanja vendor"
          emptyDescription="Vendor dan pengeluaran yang diposting akan muncul setelah tersedia pada ledger."
        />
        {!loading && summary.vendors.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2" aria-label="Perbandingan belanja vendor">
            {summary.vendors.slice(0, 5).map((vendor) => {
              const share = Math.max(0, Math.min(100, Number(vendor.shareOfOutflowPct)));
              return (
                <button
                  type="button"
                  key={vendor.id}
                  onClick={() => setSelectedVendorId((current) => current === vendor.id ? null : vendor.id)}
                  aria-pressed={selectedVendorId === vendor.id}
                  className="min-w-40 flex-1 text-left rounded-md border border-subtle bg-canvas p-3 hover:border-accent"
                >
                  <span className="block truncate text-xs text-ink-secondary">{vendor.name}</span>
                  <span className="mt-2 block h-1.5 overflow-hidden rounded bg-elevated">
                    <span className="block h-full bg-accent" style={{ width: `${share}%` }} />
                  </span>
                  <span className="mt-1 block text-right text-xs font-mono tabular-nums text-ink-muted">
                    {vendor.shareOfOutflowPct}%
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </SurfacePanel>

      <SurfacePanel
        title={selectedVendorId ? `Riwayat Vendor · ${summary.vendors.find((vendor) => vendor.id === selectedVendorId)?.name ?? ''}` : 'Riwayat Belanja Diposting'}
        subtitle="Klik satu vendor untuk membatasi riwayat; pencarian berlaku pada transaksi dan direktori."
        action={selectedVendorId ? <Button size="sm" variant="ghost" onClick={() => setSelectedVendorId(null)}>Hapus pilihan</Button> : undefined}
      >
        <DataTable
          columns={transactionColumns}
          rows={postedOutflows}
          getRowKey={(row) => row.id}
          isLoading={loading}
          errorMessage={errorMessage}
          onRetry={() => void loadData()}
          emptyTitle="Tidak ada transaksi yang cocok"
          emptyDescription="Sesuaikan pencarian atau pilih vendor dengan belanja diposting."
        />
      </SurfacePanel>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-subtle bg-surface p-4">
      <p className="text-xs text-ink-secondary">{label}</p>
      <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-ink-primary">{value}</p>
    </div>
  );
}
