import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownToLine,
  Boxes,
  CheckCircle2,
  CircleHelp,
  Database,
  GitBranch,
  RefreshCw,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { Alert } from '../../components/ui/Feedback.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { SurfacePanel } from '../../components/ui/Card.tsx';
import { costOsApi } from '../../api/index.ts';
import { useAppSession } from '../../contexts/AppSessionContext.tsx';
import {
  assessModuleReadiness,
  detectCircularDependencies,
  getModuleRegistry,
  type EvidenceStatus,
  type ModuleEvidence,
} from '../../core/readiness/moduleRegistry.ts';
import {
  ModuleDiscoveryReportSchema,
  type ModuleDiscoveryReport,
} from '../../core/readiness/moduleDiscovery.ts';
import { detectBrowserStorageReady } from '../../services/system/webHealthMonitor.ts';
import { verifySupabaseConnection } from '../../services/supabase/client.ts';
import {
  loadOrganizationModuleRegistry,
  syncOrganizationModuleRegistry,
} from '../../services/domain/moduleRegistryService.ts';

type CenterTab = 'overview' | 'registry' | 'discovery' | 'dependencies' | 'verification' | 'reports';
type ProbeStatus = EvidenceStatus | 'NOT_AVAILABLE';

interface ProbeResult {
  id: string;
  name: string;
  status: ProbeStatus;
  detail: string;
  checkedAt: string;
}

const TABS: Array<{ id: CenterTab; label: string }> = [
  { id: 'overview', label: 'Ikhtisar' },
  { id: 'registry', label: 'Registry Modul' },
  { id: 'discovery', label: 'Discovery' },
  { id: 'dependencies', label: 'Dependensi' },
  { id: 'verification', label: 'Verifikasi' },
  { id: 'reports', label: 'Laporan' },
];

function statusStyle(status: string): string {
  if (['PASS', 'VERIFIED', 'OPERATIONAL', 'COMPLETED'].includes(status)) {
    return 'border-positive/40 bg-positive/10 text-positive';
  }
  if (['FAIL', 'FAILED', 'TEST_FAILED', 'BLOCKED', 'DEGRADED'].includes(status)) {
    return 'border-negative/40 bg-negative/10 text-negative';
  }
  if (['PARTIAL', 'PARTIALLY_IMPLEMENTED', 'DISCOVERED', 'TESTING', 'IN_DEVELOPMENT'].includes(status)) {
    return 'border-warning/40 bg-warning/10 text-warning';
  }
  return 'border-subtle bg-elevated text-ink-secondary';
}

function statusLabel(status: string): string {
  return status.replaceAll('_', ' ').toLowerCase().replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
}

function formatTime(value: string | null): string {
  if (!value) return 'Belum ada pemeriksaan';
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function createEvidence(params: {
  checkId: string;
  dimension: ModuleEvidence['dimension'];
  checkName: string;
  expected: string;
  actual: string;
  status: ModuleEvidence['status'];
  reference: string;
  error?: string | null;
  executedAt: string;
  executedBy: string;
}): ModuleEvidence {
  return {
    checkId: params.checkId,
    moduleId: 'system-control-center',
    dimension: params.dimension,
    checkName: params.checkName,
    expectedResult: params.expected,
    actualResult: params.actual,
    status: params.status,
    evidenceReference: params.reference,
    errorMessage: params.error ?? null,
    environment: import.meta.env.MODE ?? 'development',
    executedBy: params.executedBy,
    executedAt: params.executedAt,
  };
}

function csvCell(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

export function SystemControlCenterView() {
  const { activeMembership, canAccess, effectiveRole, session } = useAppSession();
  const [activeTab, setActiveTab] = useState<CenterTab>('overview');
  const [selectedModuleId, setSelectedModuleId] = useState<string>('budget');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [discovery, setDiscovery] = useState<ModuleDiscoveryReport | null>(null);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);
  const [discoveryLoading, setDiscoveryLoading] = useState(true);
  const [evidence, setEvidence] = useState<ModuleEvidence[]>([]);
  const [probes, setProbes] = useState<ProbeResult[]>([]);
  const [verificationBusy, setVerificationBusy] = useState(false);
  const [verificationError, setVerificationError] = useState<string | null>(null);
  const [storedModules, setStoredModules] = useState<Array<{ module_code: string; module_name: string }>>([]);
  const [storedRegistryError, setStoredRegistryError] = useState<string | null>(null);
  const [registrySyncMessage, setRegistrySyncMessage] = useState<string | null>(null);
  const [registrySyncBusy, setRegistrySyncBusy] = useState(false);

  const modules = useMemo(() => getModuleRegistry(), []);
  const registryContext = useMemo(() => {
    if (!session?.user.id || !activeMembership) return null;
    return {
      userId: session.user.id,
      organizationId: activeMembership.organizationId,
      roleCode: activeMembership.roleCode,
    };
  }, [activeMembership, session?.user.id]);
  const canSyncRegistry = Boolean(
    registryContext && canAccess('org:manage') && activeMembership
  );

  const loadDiscovery = useCallback(async () => {
    setDiscoveryLoading(true);
    setDiscoveryError(null);
    try {
      const response = await fetch('/generated/module-discovery.json', { cache: 'no-store' });
      if (!response.ok) {
        throw new Error(`Discovery artifact request failed with HTTP ${response.status}.`);
      }
      const parsed = ModuleDiscoveryReportSchema.safeParse(await response.json());
      if (!parsed.success) {
        throw new Error('Discovery artifact schema is invalid; regenerate it with the repository discovery script.');
      }
      setDiscovery(parsed.data);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Discovery artifact could not be loaded.';
      setDiscoveryError(message);
      setDiscovery(null);
    } finally {
      setDiscoveryLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDiscovery();
  }, [loadDiscovery]);

  useEffect(() => {
    if (!registryContext) {
      setStoredModules([]);
      setStoredRegistryError(null);
      return;
    }
    let active = true;
    void loadOrganizationModuleRegistry(registryContext.organizationId)
      .then((rows) => {
        if (active) {
          setStoredModules(rows.map((row) => ({
            module_code: row.module_code,
            module_name: row.module_name,
          })));
          setStoredRegistryError(null);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setStoredRegistryError(
            error instanceof Error ? error.message : 'Registry database read failed.'
          );
        }
      });
    return () => {
      active = false;
    };
  }, [registryContext]);

  const assessments = useMemo(
    () => modules.map((module) => assessModuleReadiness(
      module,
      evidence,
      discovery?.environment ?? 'unknown'
    )),
    [discovery?.environment, evidence, modules]
  );
  const assessmentById = useMemo(
    () => new Map(assessments.map((assessment) => [assessment.moduleId, assessment])),
    [assessments]
  );
  const moduleById = useMemo(
    () => new Map(modules.map((module) => [module.moduleId, module])),
    [modules]
  );
  const selectedModule = moduleById.get(selectedModuleId) ?? modules[0];
  const selectedDiscovery = discovery?.modules.find((module) => module.moduleId === selectedModule?.moduleId);

  const categories = useMemo(
    () => [...new Set(modules.map((module) => module.category))].sort(),
    [modules]
  );
  const filteredModules = useMemo(() => {
    const query = search.trim().toLowerCase();
    return modules.filter((module) => {
      const assessment = assessmentById.get(module.moduleId);
      const matchesSearch = !query ||
        `${module.moduleName} ${module.moduleId} ${module.category}`.toLowerCase().includes(query);
      const matchesCategory = categoryFilter === 'ALL' || module.category === categoryFilter;
      const matchesStatus = statusFilter === 'ALL' ||
        assessment?.completionStatus === statusFilter ||
        assessment?.operationalStatus === statusFilter;
      return matchesSearch && matchesCategory && matchesStatus;
    });
  }, [assessmentById, categoryFilter, modules, search, statusFilter]);

  const dependencyMap = useMemo(() => {
    const ids = new Set(modules.map((module) => module.moduleId));
    const missing = modules.flatMap((module) => module.dependencies
      .filter((dependency) => !ids.has(dependency))
      .map((dependency) => ({ moduleId: module.moduleId, dependency })));
    return {
      missing,
      cycles: detectCircularDependencies(modules),
      linked: modules.reduce((count, module) => count + module.dependencies.length, 0),
    };
  }, [modules]);

  const counts = useMemo(() => ({
    total: modules.length,
    notStarted: assessments.filter((item) => item.developmentStatus === 'NOT_STARTED').length,
    inDevelopment: assessments.filter((item) => item.developmentStatus === 'IN_DEVELOPMENT').length,
    partial: assessments.filter((item) => item.developmentStatus === 'PARTIAL').length,
    verified: assessments.filter((item) => item.operationalStatus === 'VERIFIED').length,
    operational: assessments.filter((item) => item.operationalStatus === 'OPERATIONAL').length,
    failed: assessments.filter((item) => item.operationalStatus === 'FAILED').length,
    blocked: assessments.filter((item) => item.operationalStatus === 'BLOCKED').length,
    averageScore: assessments.length
      ? Math.round(assessments.reduce((total, item) => total + item.readinessScore, 0) / assessments.length)
      : 0,
  }), [assessments, modules.length]);

  const runVerification = async () => {
    setVerificationBusy(true);
    setVerificationError(null);
    setRegistrySyncMessage(null);
    const timestamp = new Date().toISOString();
    const actor = session?.user.id ?? `pin:${effectiveRole}`;
    const nextEvidence: ModuleEvidence[] = [];
    const nextProbes: ProbeResult[] = [];

    const runProbe = async (
      id: string,
      name: string,
      dimension: ModuleEvidence['dimension'],
      reference: string,
      operation: () => Promise<string>
    ) => {
      try {
        const detail = await operation();
        nextEvidence.push(createEvidence({
          checkId: id,
          dimension,
          checkName: name,
          expected: 'Endpoint or capability responds with a valid contract.',
          actual: detail,
          status: 'PASS',
          reference,
          executedAt: timestamp,
          executedBy: actor,
        }));
        nextProbes.push({ id, name, status: 'PASS', detail, checkedAt: timestamp });
      } catch (error: unknown) {
        const detail = error instanceof Error ? error.message : 'Probe failed with an unknown error.';
        nextEvidence.push(createEvidence({
          checkId: id,
          dimension,
          checkName: name,
          expected: 'Endpoint or capability responds with a valid contract.',
          actual: detail,
          status: 'FAIL',
          reference,
          error: detail,
          executedAt: timestamp,
          executedBy: actor,
        }));
        nextProbes.push({ id, name, status: 'FAIL', detail, checkedAt: timestamp });
      }
    };

    try {
      await Promise.all([
        runProbe('api.health', 'API health endpoint', 'backend', 'GET /api/health', async () => {
          const result = await costOsApi.health.check();
          if (result.ok !== true) throw new Error('Health response did not report ok=true.');
          return `HTTP 200 · ${result.status ?? 'ACTIVE'} · ${result.service}`;
        }),
        runProbe('api.discovery', 'API endpoint discovery', 'backend', 'GET /api/v1', async () => {
          const result = await costOsApi.health.getDiscovery();
          if (!result.endpoints.includes('/api/v1/system/modules')) {
            throw new Error('System registry endpoint is not listed by the API discovery response.');
          }
          return `HTTP 200 · ${result.endpoints.length} discovered endpoint paths`;
        }),
        runProbe('api.openapi', 'OpenAPI registry contract', 'backend', 'GET /api/v1/openapi.json', async () => {
          const spec = await costOsApi.health.getOpenApiSpec();
          const paths = spec.paths;
          if (typeof paths !== 'object' || paths === null ||
              !('/system/modules' in paths) || !('/system/verify' in paths)) {
            throw new Error('OpenAPI spec is missing required system readiness paths.');
          }
          return 'HTTP 200 · system registry and verification paths are documented';
        }),
        runProbe('api.auth-bootstrap', 'API authentication bootstrap status', 'backend', 'GET /api/v1/auth/status', async () => {
          const status = await costOsApi.auth.getStatus();
          if (typeof status.bootstrapRequired !== 'boolean') {
            throw new Error('Authentication status response is missing bootstrapRequired.');
          }
          return `HTTP 200 · bootstrap ${status.bootstrapRequired ? 'required' : 'configured'}`;
        }),
      ]);

      const storageReady = detectBrowserStorageReady();
      nextEvidence.push(createEvidence({
        checkId: 'browser.storage',
        dimension: 'frontend',
        checkName: 'Browser local storage',
        expected: 'The current browser can write, read, and remove a temporary storage probe.',
        actual: storageReady ? 'Temporary storage read/write/remove succeeded.' : 'Temporary storage probe failed.',
        status: storageReady ? 'PASS' : 'FAIL',
        reference: 'detectBrowserStorageReady()',
        error: storageReady ? null : 'Browser storage is unavailable or blocked.',
        executedAt: timestamp,
        executedBy: actor,
      }));
      nextProbes.push({
        id: 'browser.storage',
        name: 'Browser local storage',
        status: storageReady ? 'PASS' : 'FAIL',
        detail: storageReady ? 'Read/write/remove probe passed.' : 'Browser storage is unavailable or blocked.',
        checkedAt: timestamp,
      });

      if (session && activeMembership) {
        const supabase = await verifySupabaseConnection();
        const databaseStatus = supabase.databaseReachable ? 'PASS' : 'FAIL';
        const storageStatus = supabase.storageReachable === null ? 'NOT_TESTED' :
          supabase.storageReachable ? 'PASS' : 'FAIL';
        const dbDetail = supabase.databaseReachable
          ? `Database probe succeeded in organization context (${supabase.latencyMs} ms).`
          : supabase.issues.join(' ') || 'Database probe failed.';
        nextEvidence.push(createEvidence({
          checkId: 'supabase.database',
          dimension: 'database',
          checkName: 'Supabase database connectivity',
          expected: 'Authenticated RLS-scoped database probe succeeds.',
          actual: dbDetail,
          status: databaseStatus,
          reference: 'verifySupabaseConnection(): roles SELECT under current session',
          error: supabase.databaseReachable ? null : dbDetail,
          executedAt: timestamp,
          executedBy: actor,
        }));
        nextProbes.push({
          id: 'supabase.database',
          name: 'Supabase database connectivity',
          status: databaseStatus,
          detail: dbDetail,
          checkedAt: timestamp,
        });
        if (storageStatus !== 'NOT_TESTED') {
          const detail = supabase.storageReachable
            ? 'Private transaction-attachments bucket list probe succeeded.'
            : 'Storage bucket probe failed.';
          nextEvidence.push(createEvidence({
            checkId: 'supabase.storage',
            dimension: 'integration',
            checkName: 'Supabase Storage connectivity',
            expected: 'Private attachment storage can be accessed by the authenticated user.',
            actual: detail,
            status: storageStatus,
            reference: 'verifySupabaseConnection(): transaction-attachments list',
            error: supabase.storageReachable ? null : detail,
            executedAt: timestamp,
            executedBy: actor,
          }));
          nextProbes.push({
            id: 'supabase.storage',
            name: 'Supabase Storage connectivity',
            status: storageStatus,
            detail,
            checkedAt: timestamp,
          });
        }
      } else {
        nextProbes.push({
          id: 'supabase.database',
          name: 'Supabase database connectivity',
          status: 'NOT_TESTED',
          detail: 'Requires an authenticated Supabase session and active organization membership; PIN-only sandbox is not a database test.',
          checkedAt: timestamp,
        });
      }

      const apiToken = costOsApi.getSessionToken();
      if (apiToken) {
        try {
          costOsApi.setSessionToken(apiToken);
          const apiReport = await costOsApi.system.verify();
          nextEvidence.push(...apiReport.report.checks);
          nextProbes.push(...apiReport.report.checks.map((item) => ({
            id: item.checkId,
            name: item.checkName,
            status: item.status,
            detail: item.actualResult,
            checkedAt: item.executedAt,
          })));
        } catch (error: unknown) {
          const detail = error instanceof Error ? error.message : 'Authenticated API verification failed.';
          nextProbes.push({
            id: 'api.authenticated-verification',
            name: 'Authenticated server verification',
            status: 'FAIL',
            detail,
            checkedAt: timestamp,
          });
        }
      } else {
        nextProbes.push({
          id: 'api.authenticated-verification',
          name: 'Authenticated server verification',
          status: 'NOT_TESTED',
          detail: 'No API Bearer session is available in this browser session; open Integrations to authenticate before server-side checks.',
          checkedAt: timestamp,
        });
      }

      setEvidence(nextEvidence);
      setProbes(nextProbes);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'System verification failed.';
      setVerificationError(message);
      setEvidence(nextEvidence);
      setProbes(nextProbes);
    } finally {
      setVerificationBusy(false);
    }
  };

  const handleSyncRegistry = async () => {
    if (!registryContext || !canSyncRegistry) return;
    setRegistrySyncBusy(true);
    setRegistrySyncMessage(null);
    setStoredRegistryError(null);
    try {
      const count = await syncOrganizationModuleRegistry(registryContext, modules);
      setRegistrySyncMessage(`${count} metadata modul di-upsert ke organisasi aktif. Status verifikasi tidak ditulis atau diubah oleh sinkronisasi.`);
      const rows = await loadOrganizationModuleRegistry(registryContext.organizationId);
      setStoredModules(rows.map((row) => ({
        module_code: row.module_code,
        module_name: row.module_name,
      })));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Registry database sync failed.';
      setStoredRegistryError(message);
    } finally {
      setRegistrySyncBusy(false);
    }
  };

  const downloadReport = () => {
    const lines = [
      ['module_id', 'module_name', 'category', 'priority', 'development_status', 'operational_status', 'readiness_score', 'dependencies'].join(','),
      ...modules.map((module) => {
        const assessment = assessmentById.get(module.moduleId);
        return [
          module.moduleId,
          module.moduleName,
          module.category,
          module.priority,
          assessment?.developmentStatus ?? 'NOT_TESTED',
          assessment?.operationalStatus ?? 'NOT_TESTED',
          String(assessment?.readinessScore ?? 0),
          module.dependencies.join('; '),
        ].map(csvCell).join(',');
      }),
    ];
    const file = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = 'system-readiness-report.csv';
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const apiSecurityFailure = evidence.find((item) => item.checkId === 'api.session-secret' && item.status === 'FAIL');
  const selectedEvidence = evidence.filter((item) => item.moduleId === selectedModule?.moduleId);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="mb-1 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-cyan">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            Enterprise Module Registry &amp; Readiness Monitor
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-ink-primary">System Control Center</h1>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-ink-secondary">
            Katalog dan bukti kesiapan berbasis route, endpoint, migrasi, izin, dan hasil pemeriksaan aktual.
            Kehadiran kode saja tidak berarti VERIFIED atau OPERATIONAL.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => void loadDiscovery()} disabled={discoveryLoading}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {discoveryLoading ? 'Memuat discovery…' : 'Muat ulang discovery'}
          </Button>
          <Button size="sm" variant="primary" onClick={() => void runVerification()} disabled={verificationBusy}>
            <Activity className="h-3.5 w-3.5" aria-hidden="true" />
            {verificationBusy ? 'Memeriksa…' : 'Jalankan pemeriksaan'}
          </Button>
        </div>
      </header>

      {apiSecurityFailure && (
        <Alert tone="negative" title="Kredensial signing API belum siap">
          API_SESSION_SECRET tidak terkonfigurasi dengan panjang minimum. Token Bearer dapat invalid setelah proses server restart; nilai rahasia tidak ditampilkan.
        </Alert>
      )}
      {discoveryError && <Alert tone="warning" title="Discovery repository belum tersedia">{discoveryError}</Alert>}
      {verificationError && <Alert tone="negative" title="Pemeriksaan tidak selesai">{verificationError}</Alert>}
      {storedRegistryError && <Alert tone="negative" title="Registry database tidak tersedia">{storedRegistryError}</Alert>}
      {registrySyncMessage && <Alert tone="positive" title="Registry organisasi tersinkron">{registrySyncMessage}</Alert>}

      <nav className="flex gap-1 overflow-x-auto border-b border-subtle" aria-label="Menu System Control Center">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-current={activeTab === tab.id ? 'page' : undefined}
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-10 shrink-0 border-b-2 px-3 text-xs font-medium ${
              activeTab === tab.id
                ? 'border-cyan text-ink-primary'
                : 'border-transparent text-ink-secondary hover:text-ink-primary'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
        {[
          { label: 'Total modul', value: counts.total, icon: Boxes },
          { label: 'Belum dimulai', value: counts.notStarted, icon: CircleHelp },
          { label: 'Parsial', value: counts.partial, icon: Activity },
          { label: 'Verified', value: counts.verified, icon: CheckCircle2 },
          { label: 'Operational', value: counts.operational, icon: ShieldCheck },
          { label: 'Gagal', value: counts.failed, icon: XCircle },
          { label: 'Blocked', value: counts.blocked, icon: AlertTriangle },
          { label: 'Dependensi hilang', value: dependencyMap.missing.length, icon: GitBranch },
          { label: 'Skor evidence rata-rata', value: `${counts.averageScore}%`, icon: Database },
          { label: 'Test gagal', value: evidence.filter((item) => item.dimension === 'automatedTesting' && item.status === 'FAIL').length, icon: XCircle },
        ].map(({ label, value, icon: Icon }) => (
          <SurfacePanel key={label} className="!p-3">
            <div className="flex items-center justify-between gap-2 text-[10px] text-ink-secondary">
              <span>{label}</span>
              <Icon className="h-3.5 w-3.5 text-cyan" aria-hidden="true" />
            </div>
            <div className="mt-1 text-lg font-semibold tabular-nums text-ink-primary">{value}</div>
          </SurfacePanel>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-subtle bg-surface px-3 py-2 text-[11px] text-ink-secondary">
        <span>
          Lingkup: {registryContext ? `organisasi ${registryContext.organizationId}` : 'local/PIN sandbox'} ·
          environment discovery: {discovery?.environment ?? 'belum diketahui'} ·
          bukti runtime terakhir: {formatTime(evidence[0]?.executedAt ?? null)}
        </span>
        {canSyncRegistry && (
          <Button size="sm" variant="secondary" onClick={() => void handleSyncRegistry()} disabled={registrySyncBusy}>
            {registrySyncBusy ? 'Sinkronisasi…' : 'Sinkronkan metadata ke database'}
          </Button>
        )}
      </div>

      {activeTab === 'overview' && (
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1.3fr)_minmax(300px,0.7fr)]">
          <SurfacePanel
            title="Ringkasan readiness"
            subtitle="Status pembangunan dan operasional ditampilkan terpisah; status operasional memerlukan pemeriksaan nyata."
          >
            <div className="space-y-2">
              {[
                ['Parsial / dalam pembangunan', counts.partial + counts.inDevelopment],
                ['Belum dimulai', counts.notStarted],
                ['Terverifikasi', counts.verified],
                ['Operational di environment target', counts.operational],
              ].map(([label, count]) => (
                <div key={label} className="flex items-center justify-between border-b border-subtle py-2 text-xs last:border-0">
                  <span className="text-ink-secondary">{label}</span>
                  <span className="font-semibold tabular-nums text-ink-primary">{count}</span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[11px] leading-5 text-ink-muted">
              Skor memakai bobot komponen 10/15/15/20/15/15/10. Bukti discovery memberi kredit parsial;
              komponen yang tidak diuji bernilai 0. Skor tidak melewati hard gate VERIFIED/OPERATIONAL.
            </p>
          </SurfacePanel>
          <SurfacePanel title="Health &amp; isu terbaru" subtitle="Hasil pemeriksaan browser dan server saat ini.">
            {probes.length === 0 ? (
              <p className="text-xs text-ink-secondary">Belum ada pemeriksaan runtime pada sesi ini.</p>
            ) : (
              <ul className="space-y-2">
                {probes.slice(0, 7).map((probe) => (
                  <li key={probe.id} className="flex items-start justify-between gap-3 border-b border-subtle pb-2 last:border-0">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-ink-primary">{probe.name}</p>
                      <p className="mt-0.5 break-words text-[10px] text-ink-secondary">{probe.detail}</p>
                    </div>
                    <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] ${statusStyle(probe.status)}`}>
                      {statusLabel(probe.status)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </SurfacePanel>
        </div>
      )}

      {activeTab === 'registry' && (
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1.25fr)_minmax(300px,0.75fr)]">
          <SurfacePanel
            title="Module Registry"
            subtitle={`${filteredModules.length} dari ${modules.length} modul dalam katalog route dan kebutuhan enterprise.`}
          >
            <div className="mb-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_180px_190px]">
              <label className="relative block">
                <span className="sr-only">Cari modul</span>
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Cari nama atau kode modul"
                  className="h-9 w-full rounded border border-subtle bg-canvas pl-8 pr-2 text-xs text-ink-primary"
                />
              </label>
              <label>
                <span className="sr-only">Filter kategori</span>
                <select
                  value={categoryFilter}
                  onChange={(event) => setCategoryFilter(event.target.value)}
                  className="h-9 w-full rounded border border-subtle bg-canvas px-2 text-xs text-ink-primary"
                >
                  <option value="ALL">Semua kategori</option>
                  {categories.map((category) => <option key={category} value={category}>{category}</option>)}
                </select>
              </label>
              <label>
                <span className="sr-only">Filter status</span>
                <select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                  className="h-9 w-full rounded border border-subtle bg-canvas px-2 text-xs text-ink-primary"
                >
                  <option value="ALL">Semua status</option>
                  <option value="PARTIAL">Partial</option>
                  <option value="NOT_STARTED">Not started</option>
                  <option value="NOT_TESTED">Not tested</option>
                  <option value="VERIFIED">Verified</option>
                  <option value="OPERATIONAL">Operational</option>
                  <option value="FAILED">Failed</option>
                  <option value="BLOCKED">Blocked</option>
                </select>
              </label>
            </div>
            <div className="max-h-[560px] overflow-auto rounded border border-subtle">
              <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-elevated text-[10px] uppercase tracking-wide text-ink-secondary">
                  <tr>
                    <th scope="col" className="px-2.5 py-2">Modul</th>
                    <th scope="col" className="px-2.5 py-2">Prioritas</th>
                    <th scope="col" className="px-2.5 py-2">Development</th>
                    <th scope="col" className="px-2.5 py-2">Operasional</th>
                    <th scope="col" className="px-2.5 py-2 text-right">Skor</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredModules.map((module) => {
                    const assessment = assessmentById.get(module.moduleId);
                    return (
                      <tr key={module.moduleId} className="border-t border-subtle">
                        <td className="px-2.5 py-2">
                          <button
                            type="button"
                            onClick={() => setSelectedModuleId(module.moduleId)}
                            className={`text-left hover:text-cyan ${selectedModuleId === module.moduleId ? 'font-semibold text-cyan' : 'text-ink-primary'}`}
                          >
                            {module.moduleName}
                            <span className="mt-0.5 block font-mono text-[9px] text-ink-muted">{module.moduleId}</span>
                          </button>
                        </td>
                        <td className="px-2.5 py-2 text-ink-secondary">{module.priority}</td>
                        <td className="px-2.5 py-2">
                          <span className={`rounded border px-1.5 py-0.5 text-[9px] ${statusStyle(assessment?.developmentStatus ?? 'NOT_TESTED')}`}>
                            {statusLabel(assessment?.developmentStatus ?? 'NOT_TESTED')}
                          </span>
                        </td>
                        <td className="px-2.5 py-2">
                          <span className={`rounded border px-1.5 py-0.5 text-[9px] ${statusStyle(assessment?.operationalStatus ?? 'NOT_TESTED')}`}>
                            {statusLabel(assessment?.operationalStatus ?? 'NOT_TESTED')}
                          </span>
                        </td>
                        <td className="px-2.5 py-2 text-right tabular-nums text-ink-primary">{assessment?.readinessScore ?? 0}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </SurfacePanel>
          {selectedModule && (
            <SurfacePanel title={selectedModule.moduleName} subtitle={selectedModule.description}>
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div><p className="text-ink-muted">Business owner</p><p className="mt-1 text-ink-primary">{selectedModule.businessOwner}</p></div>
                  <div><p className="text-ink-muted">Technical owner</p><p className="mt-1 text-ink-primary">{selectedModule.technicalOwner}</p></div>
                  <div><p className="text-ink-muted">Kategori / prioritas</p><p className="mt-1 text-ink-primary">{selectedModule.category} / {selectedModule.priority}</p></div>
                  <div><p className="text-ink-muted">Route</p><p className="mt-1 break-all font-mono text-ink-primary">{selectedModule.frontendRoute ?? 'Belum tersedia'}</p></div>
                </div>
                <div className="border-t border-subtle pt-2">
                  <p className="mb-1 font-medium text-ink-primary">Dependensi</p>
                  <p className="text-ink-secondary">{selectedModule.dependencies.join(', ') || 'Tidak dideklarasikan'}</p>
                </div>
                <div>
                  <p className="mb-1 font-medium text-ink-primary">Endpoint &amp; tabel</p>
                  <p className="break-words text-ink-secondary">{selectedModule.backendApiReferences.join(', ') || 'API belum dipetakan'}</p>
                  <p className="mt-1 break-words text-ink-secondary">{selectedModule.databaseReferences.join(', ') || 'Database belum dipetakan'}</p>
                </div>
                <div>
                  <p className="mb-1 font-medium text-ink-primary">Permission</p>
                  <p className="font-mono text-ink-secondary">{selectedModule.requiredPermissions.join(', ')}</p>
                </div>
                <div className="border-t border-subtle pt-2">
                  <p className="font-medium text-ink-primary">Discovery snapshot</p>
                  <p className="mt-1 text-ink-secondary">
                    {selectedDiscovery
                      ? `Route ${selectedDiscovery.routeRendered ? 'terhubung' : 'tidak ditemukan'} · ${selectedDiscovery.apiReferencesDiscovered.length}/${selectedDiscovery.apiReferencesExpected.length} referensi API ditemukan · ${selectedDiscovery.databaseTablesDiscovered.length} tabel ditemukan`
                      : 'Belum ada snapshot discovery yang berhasil dimuat.'}
                  </p>
                </div>
                <div className="border-t border-subtle pt-2">
                  <p className="font-medium text-ink-primary">Bukti verifikasi runtime</p>
                  {selectedEvidence.length === 0 ? (
                    <p className="mt-1 text-ink-secondary">Belum ada bukti runtime untuk modul ini.</p>
                  ) : (
                    <ul className="mt-1 space-y-2">
                      {selectedEvidence.map((item) => (
                        <li key={item.checkId} className="border-l-2 border-cyan pl-2">
                          <p className="font-medium text-ink-primary">{item.checkName} · {statusLabel(item.status)}</p>
                          <p className="mt-0.5 break-words text-ink-secondary">{item.actualResult}</p>
                          <p className="mt-0.5 break-all font-mono text-[9px] text-ink-muted">{item.evidenceReference}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="mt-2 text-[10px] text-ink-muted">
                    Pemeriksaan runtime tersimpan hanya di sesi browser ini. Bukti database untuk organisasi memerlukan migration dan verifier server yang sudah terpasang.
                  </p>
                </div>
              </div>
            </SurfacePanel>
          )}
        </div>
      )}

      {activeTab === 'discovery' && (
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(300px,0.65fr)]">
          <SurfacePanel title="Repository Discovery" subtitle="Snapshot dibuat pada predev, prebuild, atau pretest; perubahan setelah build memerlukan regenerasi.">
            {discoveryLoading ? (
              <p className="text-xs text-ink-secondary">Memuat discovery snapshot…</p>
            ) : discovery ? (
              <>
                <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    ['Route', discovery.inventory.routeIds.length],
                    ['API path', discovery.inventory.apiPaths.length],
                    ['Tabel', discovery.inventory.databaseTables.length],
                    ['RLS', discovery.inventory.rowLevelSecurityTables.length],
                    ['Migration', discovery.summary.migrations],
                    ['Test file', discovery.summary.tests],
                    ['Dokumentasi', discovery.summary.documentationFiles],
                    ['Commit snapshot', discovery.commit?.slice(0, 8) ?? 'unknown'],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded border border-subtle bg-canvas p-2">
                      <p className="text-[9px] text-ink-muted">{label}</p>
                      <p className="mt-1 text-sm font-semibold text-ink-primary">{value}</p>
                    </div>
                  ))}
                </div>
                <p className="mb-2 text-[10px] text-ink-secondary">
                  Dibuat {formatTime(discovery.generatedAt)} · environment {discovery.environment}
                </p>
                <div className="max-h-[480px] overflow-auto rounded border border-subtle">
                  <table className="w-full min-w-[600px] text-left text-xs">
                    <thead className="sticky top-0 bg-elevated text-[10px] text-ink-secondary">
                      <tr>
                        <th scope="col" className="px-2 py-2">Modul</th>
                        <th scope="col" className="px-2 py-2">Route</th>
                        <th scope="col" className="px-2 py-2">API</th>
                        <th scope="col" className="px-2 py-2">Database / RLS</th>
                        <th scope="col" className="px-2 py-2">Test</th>
                      </tr>
                    </thead>
                    <tbody>
                      {discovery.modules.map((item) => (
                        <tr key={item.moduleId} className="border-t border-subtle">
                          <td className="px-2 py-2 text-ink-primary">{item.moduleName}</td>
                          <td className="px-2 py-2 text-ink-secondary">{item.routeRendered ? 'Found' : item.routeConfigured ? 'Unwired' : 'N/A'}</td>
                          <td className="px-2 py-2 text-ink-secondary">{item.apiReferencesDiscovered.length}/{item.apiReferencesExpected.length}</td>
                          <td className="px-2 py-2 text-ink-secondary">{item.databaseTablesDiscovered.length} found · {item.databaseRlsEnabled.length} RLS found</td>
                          <td className="px-2 py-2 text-ink-secondary">{item.testFilesDiscovered.length}/{item.testFilesExpected.length} refs found</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-[10px] leading-4 text-ink-muted">
                  Discovery memeriksa referensi kode statis. Ia tidak membuktikan kontrak berjalan, migration sudah diterapkan,
                  RLS benar saat runtime, atau test lulus.
                </p>
              </>
            ) : (
              <p className="text-xs text-ink-secondary">Snapshot discovery belum tersedia.</p>
            )}
          </SurfacePanel>
          <SurfacePanel title="Temuan discovery" subtitle="Kesenjangan referensi untuk ditinjau sebelum menyatakan readiness.">
            {!discovery ? (
              <p className="text-xs text-ink-secondary">Tidak ada data discovery.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                <li className="flex justify-between gap-3"><span className="text-ink-secondary">Route terdaftar tanpa render switch</span><strong className="text-ink-primary">{discovery.summary.missingApplicationRoutes}</strong></li>
                <li className="flex justify-between gap-3"><span className="text-ink-secondary">API refs ditemukan / diharapkan</span><strong className="text-ink-primary">{discovery.summary.discoveredApiReferences}/{discovery.summary.expectedApiReferences}</strong></li>
                <li className="flex justify-between gap-3"><span className="text-ink-secondary">RLS tables yang ditemukan</span><strong className="text-ink-primary">{discovery.inventory.rowLevelSecurityTables.length}</strong></li>
                <li className="flex justify-between gap-3"><span className="text-ink-secondary">Modul enterprise tanpa route</span><strong className="text-ink-primary">{discovery.modules.filter((item) => item.source === 'ENTERPRISE_REQUIREMENT').length}</strong></li>
              </ul>
            )}
            <div className="mt-4 rounded border border-warning/30 bg-warning/5 p-3 text-[11px] leading-5 text-ink-secondary">
              Tombol muat ulang mengambil artefak discovery dari build terkini; pemindaian filesystem hanya berjalan melalui script repository yang dipanggil predev/prebuild/pretest.
            </div>
          </SurfacePanel>
        </div>
      )}

      {activeTab === 'dependencies' && (
        <div className="grid gap-3 xl:grid-cols-2">
          <SurfacePanel title="Dependency graph" subtitle={`${dependencyMap.linked} relasi modul; daftar berasal dari metadata aplikasi dan kebutuhan enterprise.`}>
            <div className="max-h-[520px] space-y-2 overflow-auto">
              {modules.filter((module) => module.dependencies.length > 0).map((module) => (
                <div key={module.moduleId} className="rounded border border-subtle bg-canvas p-2.5">
                  <div className="text-xs font-medium text-ink-primary">{module.moduleName}</div>
                  <ul className="mt-1 flex flex-wrap gap-1.5">
                    {module.dependencies.map((dependency) => {
                      const exists = moduleById.has(dependency);
                      return (
                        <li key={dependency} className={`rounded border px-1.5 py-0.5 text-[9px] ${exists ? statusStyle('DISCOVERED') : statusStyle('BLOCKED')}`}>
                          {dependency}{exists ? ' · terdaftar' : ' · missing'}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
              {modules.every((module) => module.dependencies.length === 0) && (
                <p className="text-xs text-ink-secondary">Belum ada dependensi tercatat.</p>
              )}
            </div>
          </SurfacePanel>
          <SurfacePanel title="Risiko dependensi" subtitle="Graph cycles dan referensi yang belum memiliki modul terdaftar.">
            {dependencyMap.cycles.length > 0 || dependencyMap.missing.length > 0 ? (
              <ul className="space-y-2 text-xs">
                {dependencyMap.cycles.map((cycle, index) => (
                  <li key={`cycle-${index}`} className="rounded border border-negative/30 bg-negative/5 p-2 text-negative">
                    Circular dependency: {cycle.join(' → ')}
                  </li>
                ))}
                {dependencyMap.missing.map((item) => (
                  <li key={`${item.moduleId}-${item.dependency}`} className="rounded border border-warning/30 bg-warning/5 p-2 text-ink-secondary">
                    {item.moduleId} memerlukan modul yang belum terdaftar: <strong>{item.dependency}</strong>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-positive">Tidak ada dependency cycle atau missing module reference yang terdeteksi.</p>
            )}
            <p className="mt-3 text-[10px] leading-4 text-ink-muted">
              “Terdaftar” hanya mengacu pada katalog modul; status dependensi runtime tetap NOT_TESTED sampai probe integrasi tersedia.
            </p>
          </SurfacePanel>
        </div>
      )}

      {activeTab === 'verification' && (
        <SurfacePanel title="Verification evidence" subtitle="PASS hanya berasal dari probe yang benar-benar dijalankan pada sesi ini. Bukti belum disimpan ke tabel historis.">
          {probes.length === 0 ? (
            <div className="flex items-start gap-2 text-xs text-ink-secondary">
              <CircleHelp className="mt-0.5 h-4 w-4 shrink-0 text-cyan" aria-hidden="true" />
              Jalankan pemeriksaan untuk menguji API publik, OpenAPI, storage browser, dan koneksi Supabase jika ada sesi terautentikasi.
            </div>
          ) : (
            <div className="space-y-2">
              {probes.map((probe) => (
                <div key={probe.id} className="grid gap-2 rounded border border-subtle bg-canvas p-2.5 sm:grid-cols-[minmax(150px,0.7fr)_auto_minmax(0,1.3fr)] sm:items-start">
                  <div>
                    <p className="text-xs font-medium text-ink-primary">{probe.name}</p>
                    <p className="mt-0.5 text-[9px] text-ink-muted">{formatTime(probe.checkedAt)}</p>
                  </div>
                  <span className={`w-fit rounded border px-1.5 py-0.5 text-[9px] ${statusStyle(probe.status)}`}>
                    {statusLabel(probe.status)}
                  </span>
                  <p className="break-words text-[11px] leading-4 text-ink-secondary">{probe.detail}</p>
                </div>
              ))}
            </div>
          )}
          {evidence.length > 0 && (
            <div className="mt-3 border-t border-subtle pt-3">
              <p className="mb-2 text-xs font-medium text-ink-primary">Hard gates</p>
              <ul className="space-y-1.5 text-[11px] text-ink-secondary">
                <li>Operational state tetap NOT_TESTED selama database/migration/test suite belum diverifikasi bersama.</li>
                <li>System Control Center tidak mengubah status Verified/Operational secara manual.</li>
                <li>Bukti lokal ini tidak membuktikan production readiness atau tenant RLS correctness.</li>
              </ul>
            </div>
          )}
        </SurfacePanel>
      )}

      {activeTab === 'reports' && (
        <SurfacePanel title="System Readiness Report" subtitle="Laporan CSV dari registry dan evidence yang tersedia di sesi ini.">
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" variant="primary" onClick={downloadReport}>
              <ArrowDownToLine className="h-3.5 w-3.5" aria-hidden="true" />
              Unduh laporan CSV
            </Button>
            <span className="text-xs text-ink-secondary">
              {modules.length} modul · rata-rata evidence score {counts.averageScore}% · {evidence.length} runtime checks
            </span>
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ['Modul terdaftar di DB', storedModules.length],
              ['Modul katalog', modules.length],
              ['Dependensi hilang', dependencyMap.missing.length],
              ['Kegagalan kritis runtime', evidence.filter((item) => item.status === 'FAIL').length],
            ].map(([label, value]) => (
              <div key={label} className="rounded border border-subtle bg-canvas p-3">
                <p className="text-[10px] text-ink-muted">{label}</p>
                <p className="mt-1 text-lg font-semibold text-ink-primary">{value}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[10px] leading-4 text-ink-muted">
            Ekspor saat ini CSV. PDF/XLSX, scheduled reports, histori perubahan lintas sesi, dan persistensi runtime verification belum diaktifkan.
          </p>
        </SurfacePanel>
      )}
    </div>
  );
}
