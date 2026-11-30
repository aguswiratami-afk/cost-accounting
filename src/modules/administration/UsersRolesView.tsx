import { useCallback, useEffect, useState } from 'react';
import { useAppSession } from '../../contexts/AppSessionContext.tsx';
import {
  ALL_PERMISSIONS,
  ROLE_DEFINITIONS,
  hasPermission,
  hasResourceActionPermission,
} from '../../lib/rbac.ts';
import type { PrdActionCode, PrdResourceCode, RoleCode } from '../../types/domain.ts';
import { SurfacePanel } from '../../components/ui/Card.tsx';
import { SelectInput } from '../../components/ui/Input.tsx';
import { Alert } from '../../components/ui/Feedback.tsx';
import { DataTable } from '../../components/ui/DataTable.tsx';
import {
  authProfileService,
  type LiveOrganizationMemberRow,
} from '../../services/supabase/authProfileService.ts';
import { toAppError } from '../../lib/errors.ts';

const ROLE_CODES = Object.keys(ROLE_DEFINITIONS) as RoleCode[];

const PRD_RESOURCES: readonly PrdResourceCode[] = [
  'transactions',
  'budgets',
  'forecasts',
  'cost_pools',
  'allocations',
  'formulas',
  'reports',
  'integrations',
  'users',
  'organization_settings',
  'audit_logs',
];

const PRD_ACTIONS: readonly PrdActionCode[] = [
  'view',
  'create',
  'update',
  'delete_draft',
  'submit',
  'approve',
  'reject',
  'post',
  'void',
  'export',
];

export function UsersRolesView() {
  const {
    supabaseConfigured,
    session,
    activeMembership,
    effectiveRole,
    previewRole,
    setPreviewRole,
    canAccess,
    refreshIdentityContext,
  } = useAppSession();

  const [members, setMembers] = useState<LiveOrganizationMemberRow[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [memberError, setMemberError] = useState<string | null>(null);
  const [memberNotice, setMemberNotice] = useState<string | null>(null);

  const loadMembers = useCallback(async () => {
    if (!supabaseConfigured || !session || !activeMembership) {
      setMembers([]);
      return;
    }
    setMembersLoading(true);
    setMemberError(null);
    try {
      const list = await authProfileService.listOrganizationMembers(
        activeMembership.organizationId
      );
      setMembers(list);
    } catch (err) {
      setMemberError(toAppError(err, 'DATABASE').userMessage);
    } finally {
      setMembersLoading(false);
    }
  }, [supabaseConfigured, session, activeMembership]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  const handleRoleChange = async (memberId: string, nextRole: RoleCode) => {
    if (!activeMembership) return;
    setMemberError(null);
    setMemberNotice(null);
    try {
      await authProfileService.updateMemberRole({
        organizationId: activeMembership.organizationId,
        memberId,
        roleCode: nextRole,
      });
      setMemberNotice(`Peran RBAC anggota berhasil diperbarui menjadi ${nextRole}.`);
      await loadMembers();
      await refreshIdentityContext();
    } catch (err) {
      setMemberError(toAppError(err, 'AUTHORIZATION').userMessage);
    }
  };

  const canManageIam = canAccess('iam:manage');
  const activeDef = ROLE_DEFINITIONS[previewRole];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-ink-primary tracking-tight">
          Pengguna, Peran &amp; Kebijakan Izin RBAC
        </h1>
        <p className="text-sm text-ink-secondary mt-1 max-w-3xl">
          12 peran standar enterprise dan matriks Resource × Action yang dijaga fungsi Row-Level Security PostgreSQL (<code>public.has_org_permission</code>).
          {session && activeMembership && (
            <>
              {' '}
              Peran aktif Anda di <strong>{activeMembership.organizationName}</strong> adalah{' '}
              <span className="font-mono text-accent">{effectiveRole}</span>.
            </>
          )}
        </p>
      </div>

      {session && activeMembership && (
        <SurfacePanel
          title={`Anggota Organisasi (${activeMembership.organizationName})`}
          subtitle="Tabel organization_members live yang dilindungi Row-Level Security (perubahan peran memerlukan izin iam:manage)."
        >
          <div className="space-y-3">
            {memberError && (
              <Alert tone="negative" title="Pembaruan IAM Gagal">
                {memberError}
              </Alert>
            )}
            {memberNotice && (
              <Alert tone="positive" title="Peran IAM Diperbarui">
                {memberNotice}
              </Alert>
            )}
            <DataTable
              isLoading={membersLoading}
              rows={members}
              getRowKey={(m) => m.memberId}
              emptyTitle="Belum ada anggota organisasi"
              emptyDescription="Masuk sebagai anggota aktif organisasi untuk melihat direktori keanggotaan."
              columns={[
                {
                  key: 'fullName',
                  header: 'Nama Anggota',
                  render: (m) => <span className="font-medium text-ink-primary">{m.fullName}</span>,
                },
                {
                  key: 'email',
                  header: 'Email',
                  render: (m) => <span className="font-mono text-xs text-ink-secondary">{m.email}</span>,
                },
                {
                  key: 'status',
                  header: 'Status',
                  render: (m) => <span className="font-mono text-xs text-positive">{m.status}</span>,
                },
                {
                  key: 'role',
                  header: 'Peran Terdaftar',
                  render: (m) =>
                    canManageIam ? (
                      <div className="w-56">
                        <SelectInput
                          aria-label={`Peran untuk ${m.email}`}
                          value={m.roleCode}
                          options={ROLE_CODES.map((code) => ({
                            value: code,
                            label: ROLE_DEFINITIONS[code].label,
                          }))}
                          onChange={(e) => void handleRoleChange(m.memberId, e.target.value as RoleCode)}
                        />
                      </div>
                    ) : (
                      <span className="font-mono text-xs text-accent">{m.roleCode}</span>
                    ),
                },
              ]}
            />
          </div>
        </SurfacePanel>
      )}

      <SurfacePanel
        title="Inspektor Peran & Kapabilitas Aktif (12 Peran Standar)"
        subtitle="Pilih peran enterprise untuk mengaudit akses menu navigasi, kapabilitas izin, dan aturan Resource × Action."
        action={
          <div className="w-64">
            <SelectInput
              aria-label="Inspeksi Role RBAC"
              value={previewRole}
              options={ROLE_CODES.map((code) => ({
                value: code,
                label: ROLE_DEFINITIONS[code].label,
              }))}
              onChange={(e) => setPreviewRole(e.target.value as RoleCode)}
            />
          </div>
        }
      >
        <div className="text-xs text-ink-secondary mb-4">
          <span className="font-semibold text-ink-primary">{activeDef.label}</span>
          <span className="mx-2 text-ink-muted">·</span>
          <span>{activeDef.description}</span>
          <span className="mx-2 text-ink-muted">·</span>
          <span className="font-mono tabular-nums text-accent">
            {activeDef.permissions.length} / {ALL_PERMISSIONS.length} izin diberikan
          </span>
        </div>

        <div className="w-full overflow-x-auto border border-subtle rounded-md">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-subtle bg-elevated/60">
                <th className="py-2.5 px-3.5 text-xs font-medium text-ink-secondary">
                  Kode Izin
                </th>
                <th className="py-2.5 px-3.5 text-xs font-medium text-ink-secondary">
                  Hak Akses Role Terpilih
                </th>
                <th className="py-2.5 px-3.5 text-xs font-medium text-ink-secondary text-right">
                  Cakupan Role
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {ALL_PERMISSIONS.map((perm) => {
                const allowed = hasPermission(previewRole, perm);
                const roleCount = ROLE_CODES.filter((r) => hasPermission(r, perm)).length;
                return (
                  <tr key={perm} className="hover:bg-elevated/40">
                    <td className="py-2.5 px-3.5 text-xs font-mono text-ink-primary">
                      {perm}
                    </td>
                    <td className="py-2.5 px-3.5 text-xs">
                      <span className={allowed ? 'text-positive font-medium' : 'text-ink-muted'}>
                        {allowed ? 'Diizinkan' : 'Ditolak'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3.5 text-xs text-right font-mono tabular-nums text-ink-secondary">
                      {roleCount} / {ROLE_CODES.length}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SurfacePanel>

      <SurfacePanel
        title="Matriks Tata Kelola Resource × Action"
        subtitle={`Evaluasi penegakan izin aktual untuk ${activeDef.label} (Auditor hanya memiliki akses view dan export).`}
      >
        <div className="w-full overflow-x-auto border border-subtle rounded-md">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-subtle bg-elevated/60">
                <th className="py-2.5 px-3 text-xs font-medium text-ink-secondary">Resource</th>
                {PRD_ACTIONS.map((action) => (
                  <th
                    key={action}
                    className="py-2.5 px-2.5 text-xs font-medium text-ink-secondary text-center font-mono"
                  >
                    {action}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {PRD_RESOURCES.map((resource) => (
                <tr key={resource} className="hover:bg-elevated/40">
                  <td className="py-2 px-3 text-xs font-mono font-medium text-ink-primary">
                    {resource}
                  </td>
                  {PRD_ACTIONS.map((action) => {
                    const allowed = hasResourceActionPermission(previewRole, resource, action);
                    return (
                      <td key={action} className="py-2 px-2.5 text-center text-xs font-mono">
                        <span className={allowed ? 'text-positive font-semibold' : 'text-ink-muted'}>
                          {allowed ? 'Ya' : '—'}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SurfacePanel>
    </div>
  );
}
