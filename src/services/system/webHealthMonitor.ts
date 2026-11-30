import { costOsApi, FetchApiClient, type ApiHealthPayload } from '../../api/index.ts';
import { AppError } from '../../lib/errors.ts';

export type WebOverallStatus = 'CHECKING' | 'LIVE' | 'PARTIAL' | 'OFFLINE';

export interface WebSubsystemInput {
  browserOnline: boolean;
  apiServerOk: boolean;
  aiConfigured: boolean;
  storageReady: boolean;
  authReady: boolean;
  isChecking: boolean;
  latencyMs: number | null;
  supabaseConfigured: boolean;
  isAuthenticated: boolean;
  activeUsername?: string | null;
  lastCheckedAt: string | null;
}

export interface WebSubsystemCheck {
  id: 'client' | 'server' | 'storage' | 'auth' | 'ai';
  label: string;
  active: boolean;
  detail: string;
}

export interface WebLiveEvaluation {
  overallStatus: WebOverallStatus;
  isFullyLive: boolean;
  activeCount: number;
  totalRequiredCount: number;
  headline: string;
  checks: WebSubsystemCheck[];
  latencyMs: number | null;
  supabaseConfigured: boolean;
  lastCheckedAt: string | null;
}

export interface ApiHealthProbeResult {
  ok: boolean;
  aiConfigured: boolean;
  latencyMs: number | null;
  serverTimestamp: string | null;
  errorMessage?: string;
}

export function detectBrowserStorageReady(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    const testKey = '__ci_os_live_probe__';
    window.localStorage.setItem(testKey, '1');
    const readBack = window.localStorage.getItem(testKey);
    window.localStorage.removeItem(testKey);
    return readBack === '1';
  } catch {
    return false;
  }
}

export async function probeApiHealth(
  fetchImpl?: typeof fetch,
  timeoutMs = 5000
): Promise<ApiHealthProbeResult> {
  const client = fetchImpl
    ? new FetchApiClient({ mode: 'live', liveFetch: fetchImpl })
    : costOsApi.client;

  try {
    const envelope = await client.requestRaw<ApiHealthPayload>('/api/health', {
      method: 'GET',
      cache: 'no-store',
      timeoutMs,
      maxRetries: 0,
      skipAuth: true,
      throwOnHttpError: false,
    });

    if (envelope.status < 200 || envelope.status >= 300) {
      return {
        ok: false,
        aiConfigured: false,
        latencyMs: envelope.latencyMs,
        serverTimestamp: null,
        errorMessage: `HTTP ${envelope.status}`,
      };
    }

    const payload = envelope.data ?? ({} as Partial<ApiHealthPayload>);

    return {
      ok: payload.ok === true,
      aiConfigured: payload.aiConfigured === true,
      latencyMs: envelope.latencyMs,
      serverTimestamp: typeof payload.timestamp === 'string' ? payload.timestamp : null,
    };
  } catch (err: unknown) {
    const msg =
      err instanceof AppError
        ? err.technicalDetail
        : err instanceof Error
          ? err.message
          : 'Server tidak terjangkau';
    return {
      ok: false,
      aiConfigured: false,
      latencyMs: null,
      serverTimestamp: null,
      errorMessage: msg,
    };
  }
}

export function evaluateWebLiveStatus(input: WebSubsystemInput): WebLiveEvaluation {
  const checks: WebSubsystemCheck[] = [
    {
      id: 'client',
      label: 'Koneksi Web & Browser',
      active: input.browserOnline,
      detail: input.browserOnline ? 'Terhubung & responsif' : 'Browser dalam mode offline',
    },
    {
      id: 'server',
      label: 'Server & API Backend',
      active: input.apiServerOk,
      detail: input.apiServerOk
        ? input.latencyMs !== null
          ? `Aktif (${input.latencyMs} ms)`
          : 'Aktif'
        : 'Endpoint /api/health tidak merespons',
    },
    {
      id: 'storage',
      label: 'Mesin Kalkulasi & Penyimpanan',
      active: input.storageReady,
      detail: input.storageReady ? 'Siap menyimpan data workspace' : 'Penyimpanan lokal dibatasi',
    },
    {
      id: 'auth',
      label: 'Sistem User & PIN',
      active: input.authReady,
      detail: !input.authReady
        ? 'Memuat sesi...'
        : input.isAuthenticated
          ? input.activeUsername
            ? `Sesi aktif (@${input.activeUsername})`
            : 'Sesi workspace terbuka'
          : 'Siap (Menunggu buka kunci PIN)',
    },
    {
      id: 'ai',
      label: 'Layanan AI Analyst Server',
      active: input.aiConfigured,
      detail: input.aiConfigured
        ? 'Terhubung ke model AI server'
        : 'GEMINI_API_KEY belum terkonfigurasi',
    },
  ];

  const activeCount = checks.filter((c) => c.active).length;
  const totalRequiredCount = checks.length;
  const allActive = activeCount === totalRequiredCount;

  let overallStatus: WebOverallStatus;
  let headline: string;

  if (input.isChecking && !input.lastCheckedAt) {
    overallStatus = 'CHECKING';
    headline = 'Memeriksa kesiapan seluruh sistem web...';
  } else if (!input.browserOnline) {
    overallStatus = 'OFFLINE';
    headline = 'Koneksi internet terputus (Offline).';
  } else if (allActive) {
    overallStatus = 'LIVE';
    headline = 'Web aktif seluruhnya — semua layanan siap.';
  } else if (!input.apiServerOk && activeCount <= 2) {
    overallStatus = 'OFFLINE';
    headline = 'Server backend belum merespons.';
  } else {
    overallStatus = 'PARTIAL';
    headline = `${activeCount} dari ${totalRequiredCount} subsistem web aktif.`;
  }

  return {
    overallStatus,
    isFullyLive: overallStatus === 'LIVE',
    activeCount,
    totalRequiredCount,
    headline,
    checks,
    latencyMs: input.latencyMs,
    supabaseConfigured: input.supabaseConfigured,
    lastCheckedAt: input.lastCheckedAt,
  };
}
