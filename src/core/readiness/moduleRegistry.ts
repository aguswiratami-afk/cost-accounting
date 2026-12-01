import { NAV_ITEMS } from '../../app/config/navigation.ts';
import type { RouteId } from '../../types/domain.ts';

export const READINESS_WEIGHTS = {
  frontend: 10,
  backend: 15,
  database: 15,
  businessLogic: 20,
  integration: 15,
  automatedTesting: 15,
  securityGovernance: 10,
} as const;

export type ReadinessDimension = keyof typeof READINESS_WEIGHTS;
export type EvidenceStatus = 'PASS' | 'FAIL' | 'DISCOVERED' | 'NOT_TESTED' | 'STALE';
export type DevelopmentStatus = 'NOT_STARTED' | 'IN_DEVELOPMENT' | 'PARTIAL' | 'COMPLETED';
export type OperationalStatus =
  | 'NOT_TESTED'
  | 'TESTING'
  | 'VERIFIED'
  | 'OPERATIONAL'
  | 'DEGRADED'
  | 'FAILED'
  | 'BLOCKED';
export type ModuleCompletionStatus =
  | 'NOT_REGISTERED'
  | 'NOT_STARTED'
  | 'IN_DEVELOPMENT'
  | 'UI_COMPLETED'
  | 'BACKEND_COMPLETED'
  | 'DATABASE_COMPLETED'
  | 'PARTIALLY_IMPLEMENTED'
  | 'INTEGRATION_PENDING'
  | 'TESTING'
  | 'TEST_FAILED'
  | 'VERIFIED'
  | 'OPERATIONAL'
  | 'DEGRADED'
  | 'BLOCKED'
  | 'DEPRECATED';

export interface ModuleRegistryEntry {
  moduleId: string;
  moduleName: string;
  category: string;
  description: string;
  businessOwner: string;
  technicalOwner: string;
  priority: 'P0' | 'P1' | 'P2' | 'P3';
  developmentPhase: string;
  dependencies: string[];
  frontendRoute: string | null;
  routeId: RouteId | null;
  backendApiReferences: string[];
  databaseReferences: string[];
  requiredPermissions: string[];
  testReferences: string[];
  documentationReferences: string[];
  registered: boolean;
  source: 'APPLICATION_ROUTE' | 'ENTERPRISE_REQUIREMENT';
  developmentStatus: DevelopmentStatus;
}

export interface ModuleEvidence {
  checkId: string;
  moduleId: string;
  dimension: ReadinessDimension;
  checkName: string;
  expectedResult: string;
  actualResult: string;
  status: EvidenceStatus;
  evidenceReference: string | null;
  errorMessage: string | null;
  environment: string;
  executedBy: string;
  executedAt: string;
}

export interface ModuleAssessment {
  moduleId: string;
  developmentStatus: DevelopmentStatus;
  operationalStatus: OperationalStatus;
  completionStatus: ModuleCompletionStatus;
  readinessScore: number;
  dimensions: Record<ReadinessDimension, number>;
  hardGateFailures: string[];
  lastVerifiedAt: string | null;
}

interface MissingEnterpriseRequirement {
  moduleId: string;
  moduleName: string;
  category: string;
  description: string;
  priority: 'P0' | 'P1' | 'P2' | 'P3';
  dependencies: string[];
  backendApiReferences: string[];
  databaseReferences: string[];
  requiredPermissions: string[];
  testReferences: string[];
  documentationReferences: string[];
}

const ROUTE_EVIDENCE: Partial<Record<RouteId, Pick<
  ModuleRegistryEntry,
  | 'priority'
  | 'backendApiReferences'
  | 'testReferences'
  | 'documentationReferences'
>>> = {
  expenses: {
    priority: 'P0',
    backendApiReferences: ['GET /api/v1/transactions', 'POST /api/v1/transactions'],
    testReferences: ['tests/sprint1-transactions.test.ts', 'tests/api-v1.test.ts'],
    documentationReferences: ['docs/phase-2/COST_ACCOUNTING_MODEL.md'],
  },
  transactions: {
    priority: 'P0',
    backendApiReferences: [
      'GET /api/v1/transactions',
      'POST /api/v1/transactions',
      'POST /api/v1/transactions/import',
    ],
    testReferences: ['tests/sprint1-transactions.test.ts', 'tests/api-v1.test.ts'],
    documentationReferences: ['docs/phase-2/API_SERVICE_REFERENCE.md'],
  },
  'cost-centers': {
    priority: 'P0',
    backendApiReferences: ['GET /api/v1/master-data'],
    testReferences: ['tests/production-readiness.test.ts'],
    documentationReferences: ['docs/phase-2/DATABASE_SCHEMA.md'],
  },
  'cost-allocation': {
    priority: 'P0',
    backendApiReferences: ['POST /api/v1/allocations/run'],
    testReferences: ['tests/cost-accounting.test.ts', 'tests/calculation-reconciliation.test.ts'],
    documentationReferences: ['docs/phase-2/CALCULATION_ENGINE.md'],
  },
  budget: {
    priority: 'P0',
    backendApiReferences: ['GET /api/v1/budgets', 'POST /api/v1/budgets'],
    testReferences: ['tests/phase2-phase3.test.ts', 'tests/api-v1.test.ts'],
    documentationReferences: ['docs/phase-2/FORMULA_DICTIONARY.md'],
  },
  forecast: {
    priority: 'P1',
    backendApiReferences: ['POST /api/v1/forecasts/run'],
    testReferences: ['tests/phase2-phase3.test.ts', 'tests/financial-formulas.test.ts'],
    documentationReferences: ['docs/phase-2/FORMULA_DICTIONARY.md'],
  },
  'variance-analysis': {
    priority: 'P1',
    backendApiReferences: ['GET /api/v1/kpis'],
    testReferences: ['tests/financial-formulas.test.ts', 'tests/phase2-phase3.test.ts'],
    documentationReferences: ['docs/phase-2/FORMULA_DICTIONARY.md'],
  },
  vendors: {
    priority: 'P1',
    backendApiReferences: ['GET /api/v1/master-data', 'GET /api/v1/transactions'],
    testReferences: ['tests/vendor-spend.test.ts'],
    documentationReferences: ['docs/phase-2/DATA_IMPORT_SPECIFICATION.md'],
  },
  integrations: {
    priority: 'P1',
    backendApiReferences: ['GET /api/v1/openapi.json', 'GET /api/health'],
    testReferences: ['tests/api-v1.test.ts', 'tests/web-live-status.test.ts'],
    documentationReferences: ['docs/phase-2/API_SERVICE_REFERENCE.md'],
  },
  'audit-logs': {
    priority: 'P1',
    backendApiReferences: ['GET /api/v1/audit-logs'],
    testReferences: ['tests/api-v1.test.ts', 'tests/production-readiness.test.ts'],
    documentationReferences: ['docs/phase-2/SUPABASE_RLS.md'],
  },
  'system-control-center': {
    priority: 'P0',
    backendApiReferences: [
      'GET /api/v1/system/modules',
      'GET /api/v1/system/readiness',
      'POST /api/v1/system/verify',
    ],
    testReferences: ['tests/module-readiness.test.ts', 'tests/api-v1.test.ts'],
    documentationReferences: ['docs/SYSTEM_READINESS_FRAMEWORK.md'],
  },
};

const MODULE_DEPENDENCIES: Partial<Record<RouteId, string[]>> = {
  expenses: ['transactions', 'vendors', 'budget', 'cost-centers'],
  transactions: ['cost-centers', 'organization'],
  'financial-reports': ['transactions', 'cost-allocation'],
  'cost-centers': ['organization'],
  'cost-allocation': ['cost-centers', 'cost-structure', 'transactions'],
  budget: ['expenses', 'procurement-commitment', 'project-cost-management', 'cost-centers'],
  forecast: ['budget', 'expenses'],
  'variance-analysis': ['budget', 'forecast', 'transactions'],
  vendors: ['transactions', 'procurement-commitment'],
  'cost-detective': ['transactions', 'budget', 'vendors'],
  'strategic-insights': ['analytics', 'budget', 'forecast', 'cost-detective'],
  'system-control-center': ['integrations', 'audit-logs', 'users-roles'],
};

const REQUIRED_ENTERPRISE_MODULES: MissingEnterpriseRequirement[] = [
  {
    moduleId: 'procurement-commitment',
    moduleName: 'Procurement & Purchase Commitment',
    category: 'Procurement',
    description: 'Purchase requisition-to-payment lifecycle and open commitment control.',
    priority: 'P0',
    dependencies: ['budget', 'vendors', 'cost-centers', 'transactions'],
    backendApiReferences: [],
    databaseReferences: [],
    requiredPermissions: ['planning:read', 'planning:write', 'financial:approve'],
    testReferences: [],
    documentationReferences: [],
  },
  {
    moduleId: 'project-cost-management',
    moduleName: 'Project Cost Management & EVM',
    category: 'Project Cost',
    description: 'Project baseline, estimate-at-completion, earned value, and profitability.',
    priority: 'P1',
    dependencies: ['budget', 'cost-centers', 'cost-allocation', 'variance-analysis'],
    backendApiReferences: [],
    databaseReferences: ['projects'],
    requiredPermissions: ['master_data:read', 'costing:read', 'planning:read'],
    testReferences: [],
    documentationReferences: [],
  },
  {
    moduleId: 'spreadsheet-integration',
    moduleName: 'Excel & Google Sheets Integration',
    category: 'Integrations',
    description: 'Validated spreadsheet import/export, mapping, reconciliation, and sync history.',
    priority: 'P2',
    dependencies: ['transactions', 'integrations'],
    backendApiReferences: ['POST /api/v1/transactions/import'],
    databaseReferences: ['transaction_import_batches', 'transaction_import_errors'],
    requiredPermissions: ['integrations:manage', 'financial:write'],
    testReferences: ['tests/sprint1-transactions.test.ts'],
    documentationReferences: ['docs/phase-2/DATA_IMPORT_SPECIFICATION.md'],
  },
  {
    moduleId: 'enterprise-data-warehouse',
    moduleName: 'Enterprise Data Warehouse',
    category: 'Data Platform',
    description: 'Governed analytical storage, lineage, and cross-module reporting model.',
    priority: 'P2',
    dependencies: ['transactions', 'financial-reports', 'analytics'],
    backendApiReferences: [],
    databaseReferences: [],
    requiredPermissions: ['intelligence:read', 'audit:read'],
    testReferences: [],
    documentationReferences: [],
  },
  {
    moduleId: 'cost-risk-management',
    moduleName: 'Cost Risk Management',
    category: 'Risk',
    description: 'Evidence-backed cost exposure, control exceptions, and remediation tracking.',
    priority: 'P2',
    dependencies: ['budget', 'forecast', 'cost-detective', 'audit-logs'],
    backendApiReferences: [],
    databaseReferences: [],
    requiredPermissions: ['intelligence:read', 'audit:read'],
    testReferences: [],
    documentationReferences: [],
  },
  {
    moduleId: 'vendor-contract-intelligence',
    moduleName: 'Vendor & Contract Cost Intelligence',
    category: 'Vendor Management',
    description: 'Contract obligations, renewals, pricing, concentration, and vendor spend controls.',
    priority: 'P2',
    dependencies: ['vendors', 'procurement-commitment', 'budget'],
    backendApiReferences: ['GET /api/v1/master-data'],
    databaseReferences: ['vendors'],
    requiredPermissions: ['master_data:read', 'financial:read'],
    testReferences: ['tests/vendor-spend.test.ts'],
    documentationReferences: [],
  },
];

export function getModuleRegistry(): ModuleRegistryEntry[] {
  const routes = NAV_ITEMS.map((item): ModuleRegistryEntry => {
    const evidence = ROUTE_EVIDENCE[item.id];
    return {
      moduleId: item.id,
      moduleName: item.label,
      category: item.groupLabel,
      description: item.summary,
      businessOwner: 'Belum ditetapkan',
      technicalOwner: 'Belum ditetapkan',
      priority: evidence?.priority ?? 'P2',
      developmentPhase: item.phaseTarget,
      dependencies: MODULE_DEPENDENCIES[item.id] ?? [],
      frontendRoute: item.id,
      routeId: item.id,
      backendApiReferences: evidence?.backendApiReferences ?? [],
      databaseReferences: [...item.dataDependencies],
      requiredPermissions: [item.requiredPermission],
      testReferences: evidence?.testReferences ?? [],
      documentationReferences: evidence?.documentationReferences ?? [],
      registered: true,
      source: 'APPLICATION_ROUTE',
      developmentStatus: 'PARTIAL',
    };
  });

  const knownIds = new Set(routes.map((item) => item.moduleId));
  const missingRequirements = REQUIRED_ENTERPRISE_MODULES
    .filter((item) => !knownIds.has(item.moduleId))
    .map((item): ModuleRegistryEntry => ({
      ...item,
      businessOwner: 'Belum ditetapkan',
      technicalOwner: 'Belum ditetapkan',
      developmentPhase: 'Enterprise enhancement',
      frontendRoute: null,
      routeId: null,
      registered: false,
      source: 'ENTERPRISE_REQUIREMENT',
      developmentStatus: 'NOT_STARTED',
    }));

  return [...routes, ...missingRequirements];
}

export function calculateReadinessScore(
  evidence: readonly ModuleEvidence[],
  moduleId: string
): { score: number; dimensions: Record<ReadinessDimension, number> } {
  const dimensions = Object.fromEntries(
    Object.keys(READINESS_WEIGHTS).map((dimension) => {
      const matching = evidence.filter(
        (item) => item.moduleId === moduleId && item.dimension === dimension
      );
      if (matching.length === 0) return [dimension, 0];
      const score = matching.reduce((total, item) => {
        const points =
          item.status === 'PASS' ? 100 :
          item.status === 'DISCOVERED' ? 50 :
          0;
        return total + points;
      }, 0) / matching.length;
      return [dimension, score];
    })
  ) as Record<ReadinessDimension, number>;

  const score = Object.entries(READINESS_WEIGHTS).reduce(
    (total, [dimension, weight]) => total + dimensions[dimension as ReadinessDimension] * weight / 100,
    0
  );
  return { score: Math.round(score), dimensions };
}

export function assessModuleReadiness(
  module: ModuleRegistryEntry,
  evidence: readonly ModuleEvidence[],
  environment: string
): ModuleAssessment {
  const moduleEvidence = evidence.filter((item) => item.moduleId === module.moduleId);
  const { score, dimensions } = calculateReadinessScore(moduleEvidence, module.moduleId);
  const failedChecks = moduleEvidence.filter((item) => item.status === 'FAIL');
  const failedTests = moduleEvidence.filter(
    (item) => item.dimension === 'automatedTesting' && item.status === 'FAIL'
  );
  const requiredChecks = moduleEvidence.filter(
    (item) => item.dimension === 'securityGovernance' || item.dimension === 'automatedTesting'
  );
  const checksPassed = requiredChecks.length > 0 && requiredChecks.every((item) => item.status === 'PASS');
  const databasePassed = moduleEvidence.some(
    (item) => item.dimension === 'database' && item.status === 'PASS'
  );
  const apiPassed = moduleEvidence.some(
    (item) => item.dimension === 'backend' && item.status === 'PASS'
  );
  const hardGateFailures = failedChecks.map((item) => item.checkName);
  const lastVerifiedAt = moduleEvidence
    .filter((item) => item.status === 'PASS' || item.status === 'FAIL')
    .map((item) => item.executedAt)
    .sort()
    .at(-1) ?? null;

  let operationalStatus: OperationalStatus = 'NOT_TESTED';
  if (!module.registered) operationalStatus = 'BLOCKED';
  else if (failedTests.length > 0) operationalStatus = 'FAILED';
  else if (failedChecks.length > 0) operationalStatus = 'DEGRADED';
  else if (checksPassed && databasePassed && apiPassed && environment.toUpperCase() === 'PRODUCTION') {
    operationalStatus = 'OPERATIONAL';
  } else if (checksPassed && databasePassed && apiPassed) {
    operationalStatus = 'VERIFIED';
  }

  let completionStatus: ModuleCompletionStatus;
  if (!module.registered) completionStatus = 'NOT_REGISTERED';
  else if (operationalStatus === 'BLOCKED') completionStatus = 'BLOCKED';
  else if (operationalStatus === 'FAILED') completionStatus = 'TEST_FAILED';
  else if (operationalStatus === 'DEGRADED') completionStatus = 'DEGRADED';
  else if (operationalStatus === 'OPERATIONAL') completionStatus = 'OPERATIONAL';
  else if (operationalStatus === 'VERIFIED') completionStatus = 'VERIFIED';
  else if (module.developmentStatus === 'NOT_STARTED') completionStatus = 'NOT_STARTED';
  else if (moduleEvidence.some((item) => item.status === 'STALE')) completionStatus = 'INTEGRATION_PENDING';
  else if (moduleEvidence.some((item) => item.status === 'PASS' || item.status === 'FAIL')) completionStatus = 'TESTING';
  else if (dimensions.frontend > 0 && dimensions.backend === 0) completionStatus = 'UI_COMPLETED';
  else if (dimensions.backend > 0 && dimensions.database === 0) completionStatus = 'BACKEND_COMPLETED';
  else if (dimensions.database > 0 && score < 80) completionStatus = 'PARTIALLY_IMPLEMENTED';
  else completionStatus = 'PARTIALLY_IMPLEMENTED';

  return {
    moduleId: module.moduleId,
    developmentStatus: module.developmentStatus,
    operationalStatus,
    completionStatus,
    readinessScore: score,
    dimensions,
    hardGateFailures,
    lastVerifiedAt,
  };
}

export function detectCircularDependencies(
  modules: readonly ModuleRegistryEntry[]
): string[][] {
  const dependencies = new Map(
    modules.map((module) => [module.moduleId, module.dependencies.filter((dependency) =>
      modules.some((candidate) => candidate.moduleId === dependency)
    )])
  );
  const visited = new Set<string>();
  const active = new Set<string>();
  const stack: string[] = [];
  const cycles: string[][] = [];

  const visit = (moduleId: string) => {
    if (active.has(moduleId)) {
      const cycleStart = stack.indexOf(moduleId);
      cycles.push([...stack.slice(cycleStart), moduleId]);
      return;
    }
    if (visited.has(moduleId)) return;
    visited.add(moduleId);
    active.add(moduleId);
    stack.push(moduleId);
    for (const dependency of dependencies.get(moduleId) ?? []) visit(dependency);
    stack.pop();
    active.delete(moduleId);
  };

  for (const module of modules) visit(module.moduleId);
  return cycles;
}
