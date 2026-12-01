import { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { ThemeProvider } from './contexts/ThemeContext.tsx';
import { AppSessionProvider, useAppSession } from './contexts/AppSessionContext.tsx';
import { TerminalShell } from './app/layouts/TerminalShell.tsx';
import { getNavItemById } from './app/config/navigation.ts';
import { SurfacePanel } from './components/ui/Card.tsx';
import { Button } from './components/ui/Button.tsx';
import { Alert } from './components/ui/Feedback.tsx';
import { PinGateView } from './modules/auth/PinGateView.tsx';
import { ExecutiveFoundationView } from './modules/core/ExecutiveFoundationView.tsx';
import { PlannedModuleView } from './modules/core/PlannedModuleView.tsx';
import { OrganizationFoundationView } from './modules/administration/OrganizationFoundationView.tsx';
import { UsersRolesView } from './modules/administration/UsersRolesView.tsx';
import { IntegrationsReadinessView } from './modules/administration/IntegrationsReadinessView.tsx';
import { SystemControlCenterView } from './modules/administration/SystemControlCenterView.tsx';
import { SettingsAuthView } from './modules/administration/SettingsAuthView.tsx';
import { AuditLogsView } from './modules/administration/AuditLogsView.tsx';
import { TransactionsPage } from './modules/financial/TransactionsPage.tsx';
import { VendorSpendView } from './modules/financial/VendorSpendView.tsx';
import { ManagementPnlView } from './modules/financial/ManagementPnlView.tsx';
import { CostStructureView } from './modules/costing/CostStructureView.tsx';
import { CostAllocationWorkspace } from './modules/costing/CostAllocationWorkspace.tsx';
import { UnitEconomicsVarianceView } from './modules/costing/UnitEconomicsVarianceView.tsx';
import { BudgetManagementView } from './modules/planning/BudgetManagementView.tsx';
import { ForecastWorkspaceView } from './modules/planning/ForecastWorkspaceView.tsx';
import { ScenariosSimulationView } from './modules/intelligence/ScenariosSimulationView.tsx';
import { BusinessAnalyticsView } from './modules/intelligence/BusinessAnalyticsView.tsx';
import { IndustryBenchmarkView } from './modules/intelligence/IndustryBenchmarkView.tsx';
import { EconomicIntelligenceView } from './modules/intelligence/EconomicIntelligenceView.tsx';
import { AiAnalystView } from './modules/ai/AiAnalystView.tsx';
import { CostDetectiveView } from './modules/ai/CostDetectiveView.tsx';
import { StrategicInsightsView } from './modules/ai/StrategicInsightsView.tsx';
import type { RouteId } from './types/domain.ts';

function WorkspaceContent({
  activeRoute,
  onNavigate,
}: {
  activeRoute: RouteId;
  onNavigate: (id: RouteId) => void;
}) {
  const { canAccess, effectiveRole } = useAppSession();
  const navItem = getNavItemById(activeRoute);

  if (!canAccess(navItem.requiredPermission)) {
    return (
      <SurfacePanel
        title={`Akses Dibatasi · ${navItem.label}`}
        subtitle={`Role aktif (${effectiveRole}) memerlukan izin "${navItem.requiredPermission}" untuk membuka modul ini.`}
      >
        <div className="space-y-4">
          <Alert tone="warning" title="Izin Akses RBAC Diperlukan">
            <div className="flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Modul <strong>{navItem.label}</strong> tidak diizinkan untuk role{' '}
                <code className="font-mono">{effectiveRole}</code>. Hubungi Pemilik Organisasi atau
                ubah peran pada halaman Pengaturan &amp; PIN jika Anda berwenang.
              </span>
            </div>
          </Alert>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="primary" onClick={() => onNavigate('executive-overview')}>
              Kembali ke Ringkasan Eksekutif
            </Button>
            <Button size="sm" variant="secondary" onClick={() => onNavigate('settings')}>
              Buka Pengaturan &amp; PIN
            </Button>
          </div>
        </div>
      </SurfacePanel>
    );
  }

  switch (activeRoute) {
    case 'executive-overview':
      return <ExecutiveFoundationView onNavigate={onNavigate} />;
    case 'revenue':
      return (
        <TransactionsPage
          initialImpactFilter="INFLOW"
          pageHeading="Buku Besar Pendapatan (Revenue)"
          pageSubtitle="Pantau seluruh arus masuk Revenue operasional, diskon transaksi, dan retur penjualan dengan ketertelusuran kurs FX presisi."
        />
      );
    case 'expenses':
      return (
        <TransactionsPage
          initialImpactFilter="OUTFLOW"
          pageHeading="Buku Besar Biaya Langsung & Operasional (Expenses)"
          pageSubtitle="Kendalikan pengeluaran Direct Materials, Direct Labor, Manufacturing Overhead, dan OpEx dalam satu tampilan teraudit."
        />
      );
    case 'transactions':
      return <TransactionsPage initialImpactFilter="ALL" />;
    case 'vendors':
      return <VendorSpendView />;
    case 'financial-reports':
      return <ManagementPnlView />;
    case 'cost-structure':
      return <CostStructureView />;
    case 'cost-centers':
      return <CostAllocationWorkspace initialTab="centers" />;
    case 'cost-allocation':
      return <CostAllocationWorkspace initialTab="allocation" />;
    case 'unit-economics':
      return <UnitEconomicsVarianceView initialTab="unit-economics" />;
    case 'budget':
      return <BudgetManagementView />;
    case 'forecast':
      return <ForecastWorkspaceView />;
    case 'variance-analysis':
      return <UnitEconomicsVarianceView initialTab="variance" />;
    case 'scenarios':
      return <ScenariosSimulationView />;
    case 'analytics':
      return <BusinessAnalyticsView onNavigate={onNavigate} />;
    case 'industry-benchmark':
      return <IndustryBenchmarkView />;
    case 'economic-intelligence':
      return <EconomicIntelligenceView />;
    case 'ai-analyst':
      return <AiAnalystView />;
    case 'cost-detective':
      return <CostDetectiveView />;
    case 'strategic-insights':
      return <StrategicInsightsView />;
    case 'organization':
      return <OrganizationFoundationView />;
    case 'users-roles':
      return <UsersRolesView />;
    case 'integrations':
      return <IntegrationsReadinessView />;
    case 'system-control-center':
      return <SystemControlCenterView />;
    case 'settings':
      return <SettingsAuthView />;
    case 'audit-logs':
      return <AuditLogsView />;
    default:
      return <PlannedModuleView item={getNavItemById(activeRoute)} />;
  }
}

function AuthenticatedApp() {
  const [activeRoute, setActiveRoute] = useState<RouteId>('executive-overview');
  const { isPinAuthenticated, authLoading } = useAppSession();

  if (authLoading && !isPinAuthenticated) {
    return (
      <div className="min-h-screen bg-canvas text-ink-secondary flex items-center justify-center text-xs font-mono">
        Menyiapkan sesi User &amp; PIN...
      </div>
    );
  }

  if (!isPinAuthenticated) {
    return <PinGateView />;
  }

  return (
    <TerminalShell activeRoute={activeRoute} onNavigate={setActiveRoute}>
      <WorkspaceContent
        activeRoute={activeRoute}
        onNavigate={setActiveRoute}
      />
    </TerminalShell>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AppSessionProvider>
        <AuthenticatedApp />
      </AppSessionProvider>
    </ThemeProvider>
  );
}
