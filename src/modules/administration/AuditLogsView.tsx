import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import {
  clearSessionLogs,
  getSessionLogs,
  logEvent,
  subscribeLogs,
  type LogRecord,
} from '../../lib/logger.ts';
import { useAppSession } from '../../contexts/AppSessionContext.tsx';
import { getSupabaseClient, isSupabaseConfigured } from '../../services/supabase/client.ts';
import { SurfacePanel } from '../../components/ui/Card.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { DataTable, type DataColumn } from '../../components/ui/DataTable.tsx';
import { SearchInput, SelectInput } from '../../components/ui/Input.tsx';

export function AuditLogsView() {
  const { session, activeMembership, canAccess } = useAppSession();
  const [sessionLogs, setSessionLogs] = useState<LogRecord[]>(() => [...getSessionLogs()]);
  const [persistedLogs, setPersistedLogs] = useState<LogRecord[]>([]);
  const [syncingPersisted, setSyncingPersisted] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SUCCESS' | 'DENIED' | 'FAILED'>('ALL');
  const [moduleFilter, setModuleFilter] = useState('ALL');

  useEffect(() => {
    setSessionLogs([...getSessionLogs()]);
    const unsub = subscribeLogs((record) => {
      setSessionLogs((prev) => [record, ...prev].slice(0, 250));
    });
    return unsub;
  }, []);

  const loadPersistedLogs = useCallback(async () => {
    if (!isSupabaseConfigured() || !session || !activeMembership || !canAccess('audit:read')) {
      setPersistedLogs([]);
      return;
    }
    setSyncingPersisted(true);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const sb = getSupabaseClient() as any;
      const { data, error } = await sb
        .from('audit_logs')
        .select('id, action, resource_type, result_status, metadata, created_at, actor_user_id')
        .eq('organization_id', activeMembership.organizationId)
        .order('created_at', { ascending: false })
        .limit(100);
      if (!error && Array.isArray(data)) {
        setPersistedLogs(
          data.map((row: Record<string, unknown>) => {
            const resultStatus =
              row.result_status === 'DENIED' || row.result_status === 'FAILED'
                ? row.result_status
                : 'SUCCESS';
            return {
              level: resultStatus === 'FAILED' ? 'ERROR' : resultStatus === 'DENIED' ? 'WARN' : 'INFO',
              timestamp: String(row.created_at ?? new Date().toISOString()),
              requestId: `db-${String(row.id)}`,
              module: String(row.resource_type ?? 'database'),
              action: String(row.action ?? 'audit.event'),
              resultStatus,
              metadata:
                typeof row.metadata === 'object' && row.metadata !== null
                  ? (row.metadata as Record<string, unknown>)
                  : undefined,
            };
          })
        );
      }
    } finally {
      setSyncingPersisted(false);
    }
  }, [session, activeMembership, canAccess]);

  useEffect(() => {
    void loadPersistedLogs();
  }, [loadPersistedLogs]);

  const logs = useMemo(() => {
    const combined = [...sessionLogs, ...persistedLogs];
    return combined.sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1));
  }, [sessionLogs, persistedLogs]);

  const handleTestLog = () => {
    logEvent({
      module: 'administration',
      action: 'audit.redaction_check',
      resultStatus: 'SUCCESS',
      metadata: {
        sampleNote: 'Verified log context',
        accessToken: 'should-be-redacted',
        password: 'should-be-redacted',
      },
    });
  };

  const modules = useMemo(() => {
    const unique = Array.from(new Set(logs.map((l) => l.module))).sort();
    return ['ALL', ...unique];
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((r) => {
      if (statusFilter !== 'ALL' && r.resultStatus !== statusFilter) return false;
      if (moduleFilter !== 'ALL' && r.module !== moduleFilter) return false;
      if (!q) return true;
      return (
        r.action.toLowerCase().includes(q) ||
        r.module.toLowerCase().includes(q) ||
        JSON.stringify(r.metadata ?? {}).toLowerCase().includes(q)
      );
    });
  }, [logs, search, statusFilter, moduleFilter]);

  const columns: DataColumn<LogRecord>[] = [
    {
      key: 'timestamp',
      header: 'Timestamp',
      render: (r) => <span className="font-mono text-xs text-ink-secondary">{r.timestamp}</span>,
    },
    {
      key: 'module',
      header: 'Modul / Aksi',
      render: (r) => (
        <span>
          <span className="font-medium text-ink-primary">{r.module}</span>
          <span className="mx-1.5 text-ink-muted">·</span>
          <span className="font-mono text-xs text-ink-secondary">{r.action}</span>
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <span
          className={
            r.resultStatus === 'SUCCESS'
              ? 'text-positive font-medium'
              : r.resultStatus === 'DENIED'
                ? 'text-warning font-medium'
                : 'text-negative font-medium'
          }
        >
          {r.resultStatus}
        </span>
      ),
    },
    {
      key: 'metadata',
      header: 'Metadata Tersanitasi',
      render: (r) => (
        <span className="font-mono text-xs text-ink-muted break-all">
          {r.metadata ? JSON.stringify(r.metadata) : '—'}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-ink-primary tracking-tight">
          Log Terstruktur &amp; Jejak Audit Permanen
        </h1>
        <p className="text-sm text-ink-secondary mt-1 max-w-3xl">
          Aliran log audit kontekstual dengan redaksi rahasia otomatis (secret redaction) untuk setiap mutasi transaksi, impor CSV, ekspor laporan, dan penolakan akses. Rekaman persisten tersimpan di <code>public.audit_logs</code>.
        </p>
      </div>

      <SurfacePanel
        title="Aliran Event Audit (Audit Stream)"
        subtitle={`Menampilkan ${sessionLogs.length} event sesi aktif + ${persistedLogs.length} rekaman database persisten dengan redaksi token/password otomatis.`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {isSupabaseConfigured() && session && (
              <Button
                size="sm"
                variant="secondary"
                disabled={syncingPersisted}
                onClick={() => void loadPersistedLogs()}
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                {syncingPersisted ? 'Memuat...' : 'Segarkan Log DB'}
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={handleTestLog}>
              Uji Event Redaksi
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={sessionLogs.length === 0}
              onClick={() => {
                clearSessionLogs();
                setSessionLogs([]);
              }}
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Bersihkan Buffer
            </Button>
          </div>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
          <SearchInput
            aria-label="Filter event audit"
            placeholder="Cari aksi, modul, metadata..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <SelectInput
            aria-label="Filter modul audit"
            value={moduleFilter}
            onChange={(e) => setModuleFilter(e.target.value)}
            options={modules.map((m) => ({
              value: m,
              label: m === 'ALL' ? 'Semua Modul' : m,
            }))}
          />
          <SelectInput
            aria-label="Filter status audit"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'ALL' | 'SUCCESS' | 'DENIED' | 'FAILED')
            }
            options={[
              { value: 'ALL', label: 'Semua Status Hasil' },
              { value: 'SUCCESS', label: 'SUCCESS' },
              { value: 'DENIED', label: 'DENIED' },
              { value: 'FAILED', label: 'FAILED' },
            ]}
          />
        </div>

        <DataTable
          columns={columns}
          rows={filteredLogs}
          getRowKey={(r) => `${r.requestId}-${r.timestamp}`}
          emptyTitle="Tidak ada event audit yang cocok"
          emptyDescription="Lakukan transaksi, ekspor CSV, atau klik 'Uji Event Redaksi' untuk memantau jejak audit terenkripsi."
        />
      </SurfacePanel>
    </div>
  );
}
