import type { NavItemConfig } from '../../app/config/navigation.ts';
import { useAppSession } from '../../contexts/AppSessionContext.tsx';
import { SurfacePanel } from '../../components/ui/Card.tsx';
import { Alert } from '../../components/ui/Feedback.tsx';

export function PlannedModuleView({ item }: { item: NavItemConfig }) {
  const { effectiveRole, canAccess } = useAppSession();
  const hasRolePermission = canAccess(item.requiredPermission);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <p className="text-xs text-ink-secondary">
          {item.groupLabel} · Roadmap {item.phaseTarget}
        </p>
        <h1 className="text-xl font-semibold text-ink-primary tracking-tight">
          {item.label}
        </h1>
        <p className="text-sm text-ink-secondary max-w-3xl mt-0.5">
          {item.summary}
        </p>
      </div>

      <Alert tone="info" title={`Status Pengembangan ${item.phaseTarget}`}>
        Modul ini dijadwalkan khusus pada <strong>{item.phaseTarget}</strong>. Sesuai standar tata kelola teknis, sistem tidak menampilkan angka finansial fiktif sebelum skema database dan validasi kalkulasi siap sepenuhnya.
      </Alert>

      <SurfacePanel
        title="Kontrak Arsitektur Modul"
        subtitle="Batasan modul, kontrol akses RBAC, dan dependensi database yang telah disiapkan."
      >
        <dl className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs">
          <div>
            <dt className="text-ink-muted font-medium">Izin RBAC Diperlukan</dt>
            <dd className="mt-1 font-mono text-ink-primary">
              {item.requiredPermission}
              <span className="mx-1.5 text-ink-muted">·</span>
              <span className={hasRolePermission ? 'text-positive' : 'text-warning'}>
                {hasRolePermission ? `Diizinkan untuk ${effectiveRole}` : `Dibatasi untuk ${effectiveRole}`}
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-ink-muted font-medium">Dependensi Data</dt>
            <dd className="mt-1 font-mono text-ink-primary">
              {item.dataDependencies.join(', ')}
            </dd>
          </div>
          <div>
            <dt className="text-ink-muted font-medium">Standar Integritas Finansial</dt>
            <dd className="mt-1 text-ink-secondary">
              Aritmetika Decimal-safe · ISO 4217 Currency · Multi-tenant RLS
            </dd>
          </div>
        </dl>
      </SurfacePanel>
    </div>
  );
}
