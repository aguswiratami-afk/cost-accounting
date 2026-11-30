import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { SurfacePanel } from '../../components/ui/Card.tsx';
import { DataTable, type DataColumn } from '../../components/ui/DataTable.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { SelectInput, TextInput } from '../../components/ui/Input.tsx';
import { Alert } from '../../components/ui/Feedback.tsx';
import { useAppSession } from '../../contexts/AppSessionContext.tsx';
import { isSupabaseConfigured } from '../../services/supabase/client.ts';
import { auditService } from '../../services/domain/syncAuditService.ts';
import { toAppError } from '../../lib/errors.ts';
import {
  transactionLedgerStore,
  type LedgerMasterCatalog,
} from '../../services/domain/transactionLedgerStore.ts';

interface FoundationTableSpec {
  tableName: string;
  domain: string;
  tenantScope: string;
  rlsStatus: string;
}

const FOUNDATION_TABLES: FoundationTableSpec[] = [
  {
    tableName: 'organizations',
    domain: 'Akar Tenant',
    tenantScope: 'id (Primary Tenant Key)',
    rlsStatus: 'is_org_member + org:manage',
  },
  {
    tableName: 'user_profiles',
    domain: 'Identitas',
    tenantScope: 'auth.users 1:1',
    rlsStatus: 'Akses mandiri atau rekan organisasi aktif',
  },
  {
    tableName: 'roles / permissions / role_permissions',
    domain: 'Katalog RBAC',
    tenantScope: 'Katalog tingkat sistem',
    rlsStatus: 'Baca-saja untuk pengguna terautentikasi',
  },
  {
    tableName: 'organization_members',
    domain: 'IAM Tenant',
    tenantScope: 'organization_id',
    rlsStatus: 'is_org_member + iam:manage',
  },
  {
    tableName: 'branches',
    domain: 'Hierarki Organisasi',
    tenantScope: 'organization_id',
    rlsStatus: 'master_data:read / write',
  },
  {
    tableName: 'departments',
    domain: 'Hierarki Organisasi',
    tenantScope: 'organization_id',
    rlsStatus: 'master_data:read / write',
  },
  {
    tableName: 'cost_centers',
    domain: 'Basis Akuntansi Biaya',
    tenantScope: 'organization_id',
    rlsStatus: 'master_data:read / write',
  },
  {
    tableName: 'fx_rates',
    domain: 'Kurs Multi-Mata Uang',
    tenantScope: 'organization_id (nullable global)',
    rlsStatus: 'Baca anggota + financial:write',
  },
  {
    tableName: 'audit_logs',
    domain: 'Tata Kelola',
    tenantScope: 'organization_id',
    rlsStatus: 'Append-only + audit:read',
  },
];

const COLUMNS: DataColumn<FoundationTableSpec>[] = [
  {
    key: 'tableName',
    header: 'Nama Tabel',
    render: (r) => <span className="font-mono text-ink-primary">{r.tableName}</span>,
  },
  {
    key: 'domain',
    header: 'Domain',
    render: (r) => <span className="text-ink-secondary">{r.domain}</span>,
  },
  {
    key: 'tenantScope',
    header: 'Tenant Key',
    render: (r) => <span className="font-mono text-xs text-ink-secondary">{r.tenantScope}</span>,
  },
  {
    key: 'rlsStatus',
    header: 'Penegakan RLS Policy',
    align: 'right',
    render: (r) => <span className="text-positive font-medium">{r.rlsStatus}</span>,
  },
];

export function OrganizationFoundationView() {
  const { session, activeUserId, activeMembership, effectiveRole, canAccess } = useAppSession();
  const [catalog, setCatalog] = useState<LedgerMasterCatalog | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [ccCode, setCcCode] = useState('');
  const [ccName, setCcName] = useState('');
  const [ccType, setCcType] = useState<
    'PRODUCTION' | 'SERVICE' | 'ADMINISTRATIVE' | 'COMMERCIAL' | 'SHARED'
  >('PRODUCTION');

  const [fxSource, setFxSource] = useState('USD');
  const [fxRate, setFxRate] = useState('16050');

  const loadMasterCatalog = useCallback(async () => {
    const bundle = await transactionLedgerStore.loadLedgerBundle(
      activeUserId,
      activeMembership?.organizationId
    );
    setCatalog(bundle.catalog);
  }, [activeUserId, activeMembership?.organizationId]);

  useEffect(() => {
    void loadMasterCatalog();
  }, [loadMasterCatalog]);

  const canWriteMaster = canAccess('master_data:write');
  const canWriteFinance = canAccess('financial:write');
  const isLive = catalog?.mode === 'SUPABASE_LIVE' && isSupabaseConfigured() && Boolean(session);

  const masterSummaryRows = useMemo(() => {
    if (!catalog) return [];
    return [
      ...catalog.branches.map((b) => ({ id: b.id, entity: 'Cabang (Branch)', code: b.code, name: b.name })),
      ...catalog.departments.map((dept) => ({
        id: dept.id,
        entity: 'Departemen',
        code: dept.code,
        name: dept.name,
      })),
      ...catalog.costCenters.map((cc) => ({
        id: cc.id,
        entity: 'Cost Center',
        code: cc.code,
        name: cc.name,
      })),
      ...Object.entries(catalog.fxRatesToFunctional).map(([curr, rate]) => ({
        id: `fx-${curr}`,
        entity: 'Kurs FX',
        code: `${curr}/${catalog.functionalCurrency}`,
        name: rate,
      })),
    ];
  }, [catalog]);

  const handleCreateCostCenter = async (e: FormEvent) => {
    e.preventDefault();
    if (!catalog || !ccCode.trim() || !ccName.trim()) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setSaving(true);
    const ctx = {
      userId: activeUserId,
      organizationId: catalog.organizationId,
      roleCode: effectiveRole,
    };
    try {
      const created = await transactionLedgerStore.addCostCenter({
        ctx,
        catalog,
        code: ccCode.trim(),
        name: ccName.trim(),
        costCenterType: ccType,
        departmentId: catalog.departments[0]?.id ?? null,
      });
      auditService.recordAuditEvent(ctx, {
        module: 'administration',
        action: 'master_data.cost_center.create',
        entityType: 'cost_centers',
        entityId: created.id,
        resultStatus: 'SUCCESS',
        metadata: { code: created.code, mode: catalog.mode },
      });
      setCcCode('');
      setCcName('');
      setStatusMsg(
        isLive
          ? `Cost Center "${created.code}" berhasil dibuat di PostgreSQL.`
          : `Cost Center "${created.code}" tersimpan ke katalog workspace lokal.`
      );
      await loadMasterCatalog();
    } catch (err) {
      setErrorMsg(toAppError(err, 'DATABASE').userMessage);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateFxRate = async (e: FormEvent) => {
    e.preventDefault();
    if (!catalog || !fxSource.trim() || !fxRate.trim()) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setSaving(true);
    const ctx = {
      userId: activeUserId,
      organizationId: catalog.organizationId,
      roleCode: effectiveRole,
    };
    try {
      const saved = await transactionLedgerStore.publishFxRate({
        ctx,
        catalog,
        sourceCurrency: fxSource,
        rate: fxRate,
      });
      auditService.recordAuditEvent(ctx, {
        module: 'administration',
        action: 'master_data.fx_rate.publish',
        entityType: 'fx_rates',
        resultStatus: 'SUCCESS',
        metadata: {
          pair: `${saved.sourceCurrency}/${saved.targetCurrency}`,
          rate: saved.rate,
          mode: catalog.mode,
        },
      });
      setStatusMsg(
        isLive
          ? `Kurs FX 1 ${saved.sourceCurrency} = ${saved.rate} ${saved.targetCurrency} berhasil disimpan ke PostgreSQL.`
          : `Kurs FX 1 ${saved.sourceCurrency} = ${saved.rate} ${saved.targetCurrency} tersimpan di workspace lokal.`
      );
      await loadMasterCatalog();
    } catch (err) {
      setErrorMsg(toAppError(err, 'DATABASE').userMessage);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-ink-primary tracking-tight">
          Profil Organisasi &amp; Fondasi Database Multi-Tenant
        </h1>
        <p className="text-sm text-ink-secondary mt-1 max-w-3xl">
          Kelola struktur hierarki tenant aktif (Cabang, Departemen, Cost Center, dan Kurs FX) dengan isolasi keamanan PostgreSQL Row-Level Security (RLS).
        </p>
      </div>

      {errorMsg && (
        <Alert tone="negative" title="Operasi Gagal">
          {errorMsg}
        </Alert>
      )}
      {statusMsg && (
        <Alert tone="positive" title="Master Data Diperbarui">
          {statusMsg}
        </Alert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SurfacePanel
          title="Tambah Cost Center Baru"
          subtitle={
            isLive
              ? `Mode PostgreSQL Live · Org ${activeMembership?.organizationName ?? catalog?.organizationId}`
              : 'Mode Workspace Lokal · Aktifkan sesi Supabase Live untuk sinkronisasi database.'
          }
        >
          <form onSubmit={handleCreateCostCenter} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <TextInput
                label="Kode"
                placeholder="CC-MFG-02"
                value={ccCode}
                onChange={(e) => setCcCode(e.target.value)}
                required
              />
              <TextInput
                label="Nama Cost Center"
                placeholder="Packaging Line B"
                value={ccName}
                onChange={(e) => setCcName(e.target.value)}
                required
              />
              <SelectInput
                label="Tipe"
                value={ccType}
                onChange={(e) =>
                  setCcType(
                    e.target.value as
                      | 'PRODUCTION'
                      | 'SERVICE'
                      | 'ADMINISTRATIVE'
                      | 'COMMERCIAL'
                      | 'SHARED'
                  )
                }
                options={[
                  { value: 'PRODUCTION', label: 'Production' },
                  { value: 'SERVICE', label: 'Service' },
                  { value: 'ADMINISTRATIVE', label: 'Administrative' },
                  { value: 'COMMERCIAL', label: 'Commercial' },
                  { value: 'SHARED', label: 'Shared' },
                ]}
              />
            </div>
            <Button type="submit" size="sm" disabled={!canWriteMaster || saving}>
              {saving ? 'Menyimpan...' : 'Simpan Cost Center'}
            </Button>
          </form>
        </SurfacePanel>

        <SurfacePanel
          title="Publikasi Kurs FX Organisasi"
          subtitle={`Mencatat kurs spot ke public.fx_rates dengan target mata uang dasar ${catalog?.functionalCurrency ?? 'IDR'}.`}
        >
          <form onSubmit={handleCreateFxRate} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <SelectInput
                label="Mata Uang Asal"
                value={fxSource}
                onChange={(e) => setFxSource(e.target.value)}
                options={['USD', 'SGD', 'EUR', 'JPY', 'GBP', 'AUD'].map((c) => ({
                  value: c,
                  label: c,
                }))}
              />
              <TextInput
                label={`Kurs ke ${catalog?.functionalCurrency ?? 'IDR'}`}
                value={fxRate}
                onChange={(e) => setFxRate(e.target.value)}
                className="text-right font-mono tabular-nums"
                required
              />
            </div>
            <Button type="submit" size="sm" variant="secondary" disabled={!canWriteFinance || saving}>
              {saving ? 'Menyimpan...' : 'Publikasikan Kurs Spot FX'}
            </Button>
          </form>
        </SurfacePanel>
      </div>

      <SurfacePanel
        title="Katalog Hierarki Tenant Aktif"
        subtitle={`${masterSummaryRows.length} entitas aktif (Branch, Department, Cost Center, FX) dimuat dari ${catalog?.mode === 'SUPABASE_LIVE' ? 'PostgreSQL RLS' : 'penyimpanan lokal IndexedDB'}.`}
      >
        <DataTable
          columns={[
            {
              key: 'entity',
              header: 'Dimensi',
              render: (r) => <span className="text-ink-secondary">{r.entity}</span>,
            },
            {
              key: 'code',
              header: 'Kode',
              render: (r) => <span className="font-mono text-accent">{r.code}</span>,
            },
            {
              key: 'name',
              header: 'Nama / Nilai',
              render: (r) => <span className="text-ink-primary">{r.name}</span>,
            },
          ]}
          rows={masterSummaryRows}
          getRowKey={(r) => `${r.entity}-${r.id}`}
        />
      </SurfacePanel>

      <SurfacePanel
        title="Fondasi Skema Database & Registry RLS"
        subtitle="Setiap tabel tenant wajib menerapkan isolasi organization_id, standar mata uang ISO 4217, serta perlindungan soft-deletion."
      >
        <DataTable
          columns={COLUMNS}
          rows={FOUNDATION_TABLES}
          getRowKey={(r) => r.tableName}
        />
      </SurfacePanel>
    </div>
  );
}
