import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  FileCode2,
  KeyRound,
  Play,
  ShieldCheck,
  Terminal,
  Trash2,
} from 'lucide-react';
import { costOsApi, type ApiKeySummary, type ApiTransportMode } from '../../api/index.ts';
import { AppError } from '../../lib/errors.ts';
import { useAppSession } from '../../contexts/AppSessionContext.tsx';
import { ROLE_DEFINITIONS } from '../../lib/rbac.ts';
import { createOutboxEntry, type OfflineOutboxEntry } from '../../services/integrations/adapter.ts';
import { SurfacePanel } from '../../components/ui/Card.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Alert } from '../../components/ui/Feedback.tsx';
import { SelectInput, TextInput } from '../../components/ui/Input.tsx';
import type { RoleCode } from '../../types/domain.ts';

interface EndpointPreset {
  id: string;
  label: string;
  method: 'GET' | 'POST';
  path: string;
  requiresAuth: boolean;
  defaultBody?: string;
}

const ENDPOINT_PRESETS: EndpointPreset[] = [
  {
    id: 'openapi',
    label: 'GET /api/v1/openapi.json — Spesifikasi OpenAPI 3.1',
    method: 'GET',
    path: '/api/v1/openapi.json',
    requiresAuth: false,
  },
  {
    id: 'master-data',
    label: 'GET /api/v1/master-data — COA, Cost Center, Periode & FX',
    method: 'GET',
    path: '/api/v1/master-data',
    requiresAuth: true,
  },
  {
    id: 'transactions-list',
    label: 'GET /api/v1/transactions — Daftar Transaksi Ledger',
    method: 'GET',
    path: '/api/v1/transactions?limit=20',
    requiresAuth: true,
  },
  {
    id: 'transactions-create',
    label: 'POST /api/v1/transactions — Buat Transaksi Baru (Idempotent)',
    method: 'POST',
    path: '/api/v1/transactions',
    requiresAuth: true,
    defaultBody: JSON.stringify(
      {
        accountingPeriodId: '44444444-4444-4444-8444-444444444444',
        transactionNumber: 'TRX-API-202611-101',
        transactionType: 'EXPENSE',
        classificationCode: 'OPERATING_EXPENSE',
        transactionDate: '2026-11-20',
        currencyCode: 'IDR',
        exchangeRate: '1',
        grossAmount: '12500000',
        discountAmount: '0',
        taxAmount: '0',
        originalAmount: '12500000',
        paymentStatus: 'UNPAID',
        approvalStatus: 'PENDING',
        description: 'Cloud infrastructure subscription via REST API',
        sourceChannel: 'EXTERNAL_API',
        lines: [
          {
            lineNumber: 1,
            accountId: '55555555-5555-4555-8555-555555555505',
            quantity: '1',
            unitPrice: '12500000',
            discountAmount: '0',
            taxAmount: '0',
            originalLineAmount: '12500000',
            description: 'Monthly compute cluster',
          },
        ],
      },
      null,
      2
    ),
  },
  {
    id: 'pnl',
    label: 'GET /api/v1/reports/pnl — Live Management P&L',
    method: 'GET',
    path: '/api/v1/reports/pnl',
    requiresAuth: true,
  },
  {
    id: 'kpis',
    label: 'GET /api/v1/kpis — Central KPI Scorecard',
    method: 'GET',
    path: '/api/v1/kpis',
    requiresAuth: true,
  },
  {
    id: 'costing',
    label: 'POST /api/v1/costing/calculate — Kalkulasi Unit Cost & BEP',
    method: 'POST',
    path: '/api/v1/costing/calculate',
    requiresAuth: true,
    defaultBody: JSON.stringify(
      {
        currency: 'IDR',
        directMaterial: '85000000',
        directLabor: '32000000',
        directExpenses: '5000000',
        indirectMaterial: '8000000',
        indirectLabor: '12000000',
        otherManufacturingOverhead: '18000000',
        unitsProduced: '1000',
        sellingPricePerUnit: '240000',
        fixedCostForBep: '38000000',
        variableCostPerUnitForBep: '122000',
      },
      null,
      2
    ),
  },
  {
    id: 'allocation',
    label: 'POST /api/v1/allocations/run — Alokasi Cost Pool & Rekonsiliasi',
    method: 'POST',
    path: '/api/v1/allocations/run',
    requiresAuth: true,
    defaultBody: JSON.stringify(
      {
        method: 'DIRECT',
        currency: 'IDR',
        poolId: 'POOL-CORP-SHARED',
        poolAmount: '58000000',
        receivers: [
          { receiverId: 'CC-MFG-01', driverQuantity: '65' },
          { receiverId: 'CC-COM-02', driverQuantity: '35' },
        ],
      },
      null,
      2
    ),
  },
  {
    id: 'budgets-list',
    label: 'GET /api/v1/budgets — Daftar Budget Organisasi',
    method: 'GET',
    path: '/api/v1/budgets',
    requiresAuth: true,
  },
  {
    id: 'forecast-run',
    label: 'POST /api/v1/forecasts/run — Rolling Forecast Engine',
    method: 'POST',
    path: '/api/v1/forecasts/run',
    requiresAuth: true,
    defaultBody: JSON.stringify(
      {
        method: 'EXPONENTIAL_SMOOTHING',
        horizonMonths: 6,
        alpha: '0.35',
        historicalActuals: ['210000000', '224000000', '219000000', '238000000', '245000000'],
      },
      null,
      2
    ),
  },
  {
    id: 'scenario-run',
    label: 'POST /api/v1/scenarios/run — What-If & Monte Carlo Simulation',
    method: 'POST',
    path: '/api/v1/scenarios/run',
    requiresAuth: true,
    defaultBody: JSON.stringify(
      {
        currency: 'IDR',
        baselineVolume: '1500',
        baselinePrice: '300000',
        baselineVariableCostPerUnit: '148000',
        baselineFixedCost: '45000000',
        baselineOpex: '58000000',
        baselineDepreciationAmortization: '12000000',
        baselineInterestExpense: '3000000',
        taxRatePct: '22',
        openingCash: '120000000',
        capex: '15000000',
        workingCapitalDelta: '5000000',
        volumeChangePct: '10',
        priceChangePct: '2',
        materialCostChangePct: '4',
        opexChangePct: '0',
        fxShockPct: '1.5',
        monteCarlo: {
          seed: 20261130,
          iterations: 500,
          demandGrowthTriangular: { minPct: -8, modePct: 6, maxPct: 18 },
          materialCostNormal: { meanPct: 3, stdDevPct: 4 },
          fxShockNormal: { meanPct: 1, stdDevPct: 2.5 },
        },
      },
      null,
      2
    ),
  },
  {
    id: 'audit-logs',
    label: 'GET /api/v1/audit-logs — Audit Trail API Server',
    method: 'GET',
    path: '/api/v1/audit-logs?limit=25',
    requiresAuth: true,
  },
];

const ROLE_OPTIONS = (Object.keys(ROLE_DEFINITIONS) as RoleCode[]).map((code) => ({
  value: code,
  label: `${ROLE_DEFINITIONS[code].label} (${code})`,
}));

export function IntegrationsReadinessView() {
  const { pinUser, effectiveRole } = useAppSession();

  // Transport mode ('live' server vs 'mock' layer in src/api)
  const [transportMode, setTransportMode] = useState<ApiTransportMode>(() => costOsApi.getMode());

  // Keep server-verified Bearer token strictly in React/client memory (never localStorage/sessionStorage)
  const [bearerToken, setBearerToken] = useState<string | null>(() => costOsApi.getSessionToken());
  const [bootstrapRequired, setBootstrapRequired] = useState<boolean>(false);
  const [envMasterConfigured, setEnvMasterConfigured] = useState<boolean>(false);
  const [authStatusLoading, setAuthStatusLoading] = useState<boolean>(true);
  const [passcodeInput, setPasscodeInput] = useState<string>('');
  const [authMessage, setAuthMessage] = useState<{ tone: 'info' | 'positive' | 'negative'; text: string } | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState<boolean>(false);

  // Scoped API Key management
  const [apiKeys, setApiKeys] = useState<ApiKeySummary[]>([]);
  const [newKeyLabel, setNewKeyLabel] = useState<string>('ERP Production Connector');
  const [newKeyRole, setNewKeyRole] = useState<RoleCode>('DATA_API_MANAGER');
  const [newlyIssuedRawKey, setNewlyIssuedRawKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<boolean>(false);
  const [keyBusy, setKeyBusy] = useState<boolean>(false);

  // Live API Explorer
  const [selectedPresetId, setSelectedPresetId] = useState<string>('transactions-list');
  const [requestMethod, setRequestMethod] = useState<'GET' | 'POST'>('GET');
  const [requestPath, setRequestPath] = useState<string>('/api/v1/transactions?limit=20');
  const [requestBody, setRequestBody] = useState<string>('');
  const [responseStatus, setResponseStatus] = useState<number | null>(null);
  const [responseLatencyMs, setResponseLatencyMs] = useState<number | null>(null);
  const [responseOutput, setResponseOutput] = useState<string>('');
  const [explorerBusy, setExplorerBusy] = useState<boolean>(false);

  // Existing Outbox Contract Verifier
  const [sampleEntry, setSampleEntry] = useState<OfflineOutboxEntry | null>(null);

  const loadBootstrapStatus = useCallback(async () => {
    setAuthStatusLoading(true);
    try {
      const data = await costOsApi.auth.getStatus();
      setBootstrapRequired(Boolean(data.bootstrapRequired));
      setEnvMasterConfigured(Boolean(data.envMasterConfigured));
    } catch {
      setAuthMessage({
        tone: 'negative',
        text: 'Tidak dapat menghubungi endpoint /api/v1/auth/status.',
      });
    } finally {
      setAuthStatusLoading(false);
    }
  }, []);

  const loadApiKeys = useCallback(async (token: string) => {
    try {
      costOsApi.setSessionToken(token);
      const data = await costOsApi.apiKeys.list();
      setApiKeys(Array.isArray(data.keys) ? data.keys : []);
    } catch {
      // ignore transient
    }
  }, []);

  useEffect(() => {
    void loadBootstrapStatus();
  }, [loadBootstrapStatus]);

  useEffect(() => {
    if (bearerToken) {
      void loadApiKeys(bearerToken);
    }
  }, [bearerToken, loadApiKeys]);

  const handleSwitchTransportMode = (nextMode: ApiTransportMode) => {
    if (nextMode === transportMode) return;
    costOsApi.clearCredentials();
    costOsApi.setMode(nextMode);
    setTransportMode(nextMode);
    setBearerToken(null);
    setApiKeys([]);
    setNewlyIssuedRawKey(null);
    setResponseStatus(null);
    setResponseLatencyMs(null);
    setResponseOutput('');
    setAuthMessage({
      tone: 'info',
      text:
        nextMode === 'mock'
          ? 'Transport dialihkan ke Mock API Layer (src/api). Sesi di-reset.'
          : 'Transport dialihkan ke Live Backend (/api/v1). Sesi di-reset.',
    });
    void loadBootstrapStatus();
  };

  const handleAuthenticateApi = async (e: FormEvent) => {
    e.preventDefault();
    setAuthMessage(null);
    setAuthSubmitting(true);
    try {
      const payload = {
        passcode: passcodeInput,
        actorUserId: pinUser?.username ?? 'admin',
        roleCode: effectiveRole,
      };
      const data = bootstrapRequired
        ? await costOsApi.auth.claimAdmin(payload)
        : await costOsApi.auth.issueToken(payload);

      if (!data.token) {
        setAuthMessage({
          tone: 'negative',
          text: 'Gagal membuka sesi API.',
        });
        return;
      }
      setBearerToken(data.token);
      setPasscodeInput('');
      setBootstrapRequired(false);
      setAuthMessage({
        tone: 'positive',
        text: bootstrapRequired
          ? 'Passcode admin API berhasil diklaim dan sesi Bearer aktif.'
          : 'Sesi API Bearer aktif (tersimpan aman hanya di memori sesi).',
      });
    } catch (err) {
      setAuthMessage({
        tone: 'negative',
        text:
          err instanceof AppError
            ? err.userMessage
            : 'Terjadi kesalahan jaringan saat menghubungi server API.',
      });
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleCreateApiKey = async (e: FormEvent) => {
    e.preventDefault();
    if (!bearerToken) return;
    setKeyBusy(true);
    setNewlyIssuedRawKey(null);
    try {
      costOsApi.setSessionToken(bearerToken);
      const data = await costOsApi.apiKeys.create({
        label: newKeyLabel,
        roleCode: newKeyRole,
        expiresInDays: 90,
      });
      if (!data.rawKey) {
        setAuthMessage({
          tone: 'negative',
          text: 'Gagal membuat API key.',
        });
        return;
      }
      setNewlyIssuedRawKey(data.rawKey);
      setCopiedKey(false);
      await loadApiKeys(bearerToken);
    } catch (err) {
      setAuthMessage({
        tone: 'negative',
        text: err instanceof AppError ? err.userMessage : 'Gagal membuat API key.',
      });
    } finally {
      setKeyBusy(false);
    }
  };

  const handleRevokeKey = async (id: string) => {
    if (!bearerToken) return;
    costOsApi.setSessionToken(bearerToken);
    await costOsApi.apiKeys.revoke(id);
    await loadApiKeys(bearerToken);
  };

  const handleSelectPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    const preset = ENDPOINT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setRequestMethod(preset.method);
    setRequestPath(preset.path);
    setRequestBody(preset.defaultBody ?? '');
  };

  const handleExecuteApiCall = async () => {
    setExplorerBusy(true);
    try {
      if (bearerToken) {
        costOsApi.setSessionToken(bearerToken);
      } else {
        costOsApi.clearCredentials();
      }
      const res = await costOsApi.rawRequest(requestPath, {
        method: requestMethod,
        rawBody: requestMethod === 'POST' && requestBody.trim() ? requestBody : undefined,
        maxRetries: 0,
        throwOnHttpError: false,
      });
      setResponseStatus(res.status);
      setResponseLatencyMs(res.latencyMs);
      setResponseOutput(
        typeof res.data === 'string' ? res.data : JSON.stringify(res.data, null, 2)
      );
    } catch (err) {
      setResponseStatus(0);
      setResponseLatencyMs(null);
      setResponseOutput(
        err instanceof AppError
          ? err.userMessage
          : err instanceof Error
            ? err.message
            : 'Gagal menjalankan request API.'
      );
    } finally {
      setExplorerBusy(false);
    }
  };

  const handleCopyRawKey = async () => {
    if (!newlyIssuedRawKey || !navigator.clipboard) return;
    await navigator.clipboard.writeText(newlyIssuedRawKey);
    setCopiedKey(true);
  };

  const handleGenerateSample = () => {
    const entry = createOutboxEntry({
      organizationId: '22222222-2222-4222-8222-222222222222',
      entityType: 'cost_center_draft',
      operation: 'CREATE',
      baseVersion: 1,
      payload: {
        code: 'CC-OPS-01',
        currency: 'IDR',
        note: 'Outbox Contract Verification',
      },
    });
    setSampleEntry(entry);
  };

  const originUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://your-app-url';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-ink-primary tracking-tight">
            Gateway REST API, API Key &amp; Integrasi
          </h1>
          <p className="text-sm text-ink-secondary mt-1 max-w-3xl">
            Endpoint REST API versi <code className="font-mono">/api/v1/*</code> terproteksi autentikasi server, RBAC granular, idempotensi, dan kalkulasi presisi desimal.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Mode Transport API"
            className="inline-flex rounded-md border border-subtle bg-canvas p-0.5 text-xs"
          >
            <button
              type="button"
              onClick={() => handleSwitchTransportMode('live')}
              className={`px-2.5 py-1.5 rounded font-medium transition-colors ${
                transportMode === 'live'
                  ? 'bg-elevated text-ink-primary shadow-xs'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              Server Live
            </button>
            <button
              type="button"
              onClick={() => handleSwitchTransportMode('mock')}
              className={`px-2.5 py-1.5 rounded font-medium transition-colors ${
                transportMode === 'mock'
                  ? 'bg-elevated text-ink-primary shadow-xs'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              Lapisan Simulasi API
            </button>
          </div>

          <a
            href="/api/v1/openapi.json"
            target="_blank"
            rel="noopener noreferrer"
            className="h-9 px-3.5 rounded-md border border-subtle bg-elevated hover:bg-subtle text-xs font-medium text-ink-primary inline-flex items-center gap-2"
          >
            <FileCode2 className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
            OpenAPI 3.1 JSON
          </a>
        </div>
      </div>

      {authMessage && (
        <Alert tone={authMessage.tone} title="Status Autentikasi API">
          {authMessage.text}
        </Alert>
      )}

      {/* Server API Session Auth / First-Run Passcode Claim */}
      <SurfacePanel
        title={
          bearerToken
            ? 'Sesi REST API Aktif'
            : bootstrapRequired
              ? 'Setup Awal: Klaim Passcode Admin API'
              : 'Buka Sesi REST API Server'
        }
        subtitle={
          envMasterConfigured
            ? 'Server menggunakan API_MASTER_KEY dari environment Secrets.'
            : bootstrapRequired
              ? 'Belum ada passcode API di server. Tetapkan passcode pertama Anda (min. 8 karakter) untuk mengaktifkan akses API.'
              : 'Masukkan passcode API admin untuk menerbitkan token Bearer sesi saat ini.'
        }
        action={
          bearerToken ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                costOsApi.clearCredentials();
                setBearerToken(null);
                setApiKeys([]);
                setNewlyIssuedRawKey(null);
              }}
            >
              Tutup Sesi API
            </Button>
          ) : null
        }
      >
        {authStatusLoading ? (
          <p className="text-xs text-ink-secondary">Memeriksa status autentikasi server API...</p>
        ) : bearerToken ? (
          <div className="flex items-center gap-2 text-xs text-positive font-medium">
            <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              Token Bearer aktif di memori sesi untuk role <code className="font-mono">{effectiveRole}</code>. Siap mengelola API key dan menguji endpoint <code className="font-mono">/api/v1/*</code>.
            </span>
          </div>
        ) : (
          <form onSubmit={handleAuthenticateApi} className="flex flex-col sm:flex-row items-end gap-3">
            <div className="flex-1 w-full">
              <TextInput
                id="api-passcode-input"
                type="password"
                label={bootstrapRequired ? 'Buat Passcode Admin API (min. 8 karakter)' : 'Passcode Admin API'}
                placeholder="Masukkan passcode..."
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                required
              />
            </div>
            <Button type="submit" disabled={authSubmitting}>
              <KeyRound className="w-4 h-4" aria-hidden="true" />
              {authSubmitting
                ? 'Memproses...'
                : bootstrapRequired
                  ? 'Klaim & Aktifkan API'
                  : 'Terbitkan Token Bearer'}
            </Button>
          </form>
        )}
      </SurfacePanel>

      {/* Per-Tenant Scoped API Keys */}
      {bearerToken && (
        <SurfacePanel
          title="Manajemen API Key (X-API-Key)"
          subtitle="Kunci API di-hash dengan scrypt di server. Kunci mentah hanya ditampilkan satu kali saat dibuat."
        >
          <div className="space-y-4">
            <form onSubmit={handleCreateApiKey} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <TextInput
                id="new-api-key-label"
                label="Nama Integrasi / Klien"
                value={newKeyLabel}
                onChange={(e) => setNewKeyLabel(e.target.value)}
                required
              />
              <SelectInput
                id="new-api-key-role"
                label="Scope Role RBAC"
                value={newKeyRole}
                onChange={(e) => setNewKeyRole(e.target.value as RoleCode)}
                options={ROLE_OPTIONS}
              />
              <Button type="submit" disabled={keyBusy}>
                <KeyRound className="w-4 h-4" aria-hidden="true" />
                {keyBusy ? 'Membuat...' : 'Buat API Key Baru'}
              </Button>
            </form>

            {newlyIssuedRawKey && (
              <Alert tone="positive" title="API Key Baru Dibuat (Tampil Sekali Saja)">
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <code className="px-2 py-1 rounded bg-canvas border border-subtle font-mono text-xs break-all">
                    {newlyIssuedRawKey}
                  </code>
                  <Button size="sm" variant="secondary" onClick={() => void handleCopyRawKey()}>
                    {copiedKey ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey ? 'Disalin' : 'Salin Key'}
                  </Button>
                </div>
              </Alert>
            )}

            {apiKeys.length > 0 ? (
              <div className="overflow-x-auto border border-subtle rounded-md">
                <table className="w-full text-left text-xs">
                  <thead className="bg-elevated text-ink-secondary border-b border-subtle">
                    <tr>
                      <th className="py-2 px-3 font-medium">Label</th>
                      <th className="py-2 px-3 font-medium">Prefix</th>
                      <th className="py-2 px-3 font-medium">Role</th>
                      <th className="py-2 px-3 font-medium">Status</th>
                      <th className="py-2 px-3 font-medium text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-subtle">
                    {apiKeys.map((k) => (
                      <tr key={k.id}>
                        <td className="py-2 px-3 font-medium text-ink-primary">{k.label}</td>
                        <td className="py-2 px-3 font-mono text-ink-secondary">{k.keyPrefix}</td>
                        <td className="py-2 px-3 font-mono text-ink-secondary">{k.roleCode}</td>
                        <td className="py-2 px-3">
                          <span className={k.active ? 'text-positive font-semibold' : 'text-negative font-semibold'}>
                            {k.active ? 'AKTIF' : 'DICABUT'}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right">
                          {k.active && (
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => void handleRevokeKey(k.id)}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Cabut
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-ink-muted">
                Belum ada API key eksternal dibuat pada sesi server ini.
              </p>
            )}
          </div>
        </SurfacePanel>
      )}

      {/* Live API Explorer */}
      <SurfacePanel
        title="Eksplorer REST API Live (/api/v1)"
        subtitle="Uji endpoint REST API langsung dari browser dengan validasi RBAC dan respons JSON aktual."
        action={
          <Button size="sm" onClick={() => void handleExecuteApiCall()} disabled={explorerBusy}>
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            {explorerBusy ? 'Menjalankan...' : 'Kirim Request'}
          </Button>
        }
      >
        <div className="space-y-4">
          <SelectInput
            id="api-preset-select"
            label="Pilih Endpoint API"
            value={selectedPresetId}
            onChange={(e) => handleSelectPreset(e.target.value)}
            options={ENDPOINT_PRESETS.map((p) => ({ value: p.id, label: p.label }))}
          />

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <SelectInput
              id="api-method-select"
              label="Metode HTTP"
              value={requestMethod}
              onChange={(e) => setRequestMethod(e.target.value as 'GET' | 'POST')}
              options={[
                { value: 'GET', label: 'GET' },
                { value: 'POST', label: 'POST' },
              ]}
            />
            <div className="sm:col-span-3">
              <TextInput
                id="api-path-input"
                label="Jalur Endpoint (Path)"
                value={requestPath}
                onChange={(e) => setRequestPath(e.target.value)}
                className="font-mono text-xs"
              />
            </div>
          </div>

          {requestMethod === 'POST' && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="api-json-body" className="text-xs font-medium text-ink-secondary">
                Request JSON Body
              </label>
              <textarea
                id="api-json-body"
                rows={8}
                value={requestBody}
                onChange={(e) => setRequestBody(e.target.value)}
                className="w-full rounded-md bg-canvas border border-subtle p-3 text-xs font-mono text-ink-primary focus-visible:outline-none focus-visible:border-accent"
              />
            </div>
          )}

          <div className="rounded-md bg-canvas border border-subtle p-3 space-y-1">
            <p className="text-[11px] font-medium text-ink-secondary flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
              Contoh Pemanggilan Eksternal (cURL):
            </p>
            <pre className="text-[11px] font-mono text-ink-primary overflow-x-auto">
              {`curl -X ${requestMethod} "${originUrl}${requestPath}" \\\n  -H "X-API-Key: ck_live_YOUR_KEY"${
                requestMethod === 'POST' ? ` \\\n  -H "Content-Type: application/json" \\\n  -d '${requestBody.replace(/\s+/g, ' ').slice(0, 120)}...'` : ''
              }`}
            </pre>
          </div>

          {responseStatus !== null && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className={responseStatus >= 200 && responseStatus < 300 ? 'text-positive font-semibold' : 'text-negative font-semibold'}>
                  HTTP {responseStatus}
                </span>
                {responseLatencyMs !== null && (
                  <span className="text-ink-muted tabular-nums">{responseLatencyMs} ms</span>
                )}
              </div>
              <pre className="p-3 rounded-md bg-canvas border border-subtle text-xs font-mono text-ink-primary overflow-x-auto max-h-80">
                {responseOutput}
              </pre>
            </div>
          )}
        </div>
      </SurfacePanel>

      {/* Offline Outbox Contract Verifier */}
      <SurfacePanel
        title="Verifikator Kontrak Outbox Offline"
        subtitle="Inspeksi struktur payload idempotency dan optimistic concurrency yang disinkronkan ke POST /api/v1/sync/operations."
        action={
          <Button size="sm" variant="secondary" onClick={handleGenerateSample}>
            Buat Contoh Entri Outbox
          </Button>
        }
      >
        {sampleEntry ? (
          <pre className="p-4 rounded-md bg-canvas border border-subtle text-xs font-mono text-ink-primary overflow-x-auto">
            {JSON.stringify(sampleEntry, null, 2)}
          </pre>
        ) : (
          <p className="text-xs text-ink-secondary">
            Klik &quot;Buat Contoh Entri Outbox&quot; untuk memeriksa payload idempoten yang dikirim ke endpoint sync API.
          </p>
        )}
      </SurfacePanel>
    </div>
  );
}
