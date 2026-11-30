import { useState } from 'react';
import { ThemeProvider } from './contexts/ThemeContext.tsx';
import { AppSessionProvider } from './contexts/AppSessionContext.tsx';
import { TerminalShell } from './app/layouts/TerminalShell.tsx';
import { getNavItemById } from './app/config/navigation.ts';
import { ExecutiveFoundationView } from './modules/core/ExecutiveFoundationView.tsx';
import { PlannedModuleView } from './modules/core/PlannedModuleView.tsx';
import { OrganizationFoundationView } from './modules/administration/OrganizationFoundationView.tsx';
import { UsersRolesView } from './modules/administration/UsersRolesView.tsx';
import { IntegrationsReadinessView } from './modules/administration/IntegrationsReadinessView.tsx';
import { SettingsAuthView } from './modules/administration/SettingsAuthView.tsx';
import { AuditLogsView } from './modules/administration/AuditLogsView.tsx';
import { TransactionsPage } from './modules/financial/TransactionsPage.tsx';
import { ManagementPnlView } from './modules/financial/ManagementPnlView.tsx';
import { CostStructureView } from './modules/costing/CostStructureView.tsx';
import { CostAllocationWorkspace } from './modules/costing/CostAllocationWorkspace.tsx';
import { UnitEconomicsVarianceView } from './modules/costing/UnitEconomicsVarianceView.tsx';
import type { RouteId } from './types/domain.ts';

function WorkspaceContent({
  activeRoute,
  onNavigate,
}: {
  activeRoute: RouteId;
  onNavigate: (id: RouteId) => void;
}) {
  switch (activeRoute) {
    case 'executive-overview':
      return <ExecutiveFoundationView onNavigate={onNavigate} />;
    case 'revenue':
      return (
        <TransactionsPage
          initialImpactFilter="INFLOW"
          pageHeading="Revenue Recognition Ledger"
          pageSubtitle="Filtered inflow view across operating revenue, trade discounts, and sales returns with FX traceability."
        />
      );
    case 'expenses':
      return (
        <TransactionsPage
          initialImpactFilter="OUTFLOW"
          pageHeading="Direct & Operating Expenses Ledger"
          pageSubtitle="Filtered outflow view covering direct materials, direct labor, manufacturing overhead, and OpEx."
        />
      );
    case 'transactions':
      return <TransactionsPage initialImpactFilter="ALL" />;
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
    case 'variance-analysis':
      return <UnitEconomicsVarianceView initialTab="variance" />;
    case 'organization':
      return <OrganizationFoundationView />;
    case 'users-roles':
      return <UsersRolesView />;
    case 'integrations':
      return <IntegrationsReadinessView />;
    case 'settings':
      return <SettingsAuthView />;
    case 'audit-logs':
      return <AuditLogsView />;
    default:
      return <PlannedModuleView item={getNavItemById(activeRoute)} />;
  }
}

export default function App() {
  const [activeRoute, setActiveRoute] = useState<RouteId>('executive-overview');

  return (
    <ThemeProvider>
      <AppSessionProvider>
        <TerminalShell activeRoute={activeRoute} onNavigate={setActiveRoute}>
          <WorkspaceContent
            activeRoute={activeRoute}
            onNavigate={setActiveRoute}
          />
        </TerminalShell>
      </AppSessionProvider>
    </ThemeProvider>
  );
}
