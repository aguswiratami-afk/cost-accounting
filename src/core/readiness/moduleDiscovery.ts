import { z } from 'zod';

const DiscoveredModuleRecordSchema = z.object({
  moduleId: z.string(),
  moduleName: z.string(),
  source: z.enum(['APPLICATION_ROUTE', 'ENTERPRISE_REQUIREMENT']),
  registered: z.boolean(),
  routeConfigured: z.boolean(),
  routeRendered: z.boolean(),
  apiReferencesDiscovered: z.array(z.string()),
  apiReferencesExpected: z.array(z.string()),
  databaseTablesDiscovered: z.array(z.string()),
  databaseTablesExpected: z.array(z.string()),
  databaseReferencesMissing: z.array(z.string()),
  databaseRlsEnabled: z.array(z.string()),
  requiredPermissionsDiscovered: z.array(z.string()),
  testFilesDiscovered: z.array(z.string()),
  testFilesExpected: z.array(z.string()),
  documentationFilesDiscovered: z.array(z.string()),
  documentationFilesExpected: z.array(z.string()),
  discoveryLimitations: z.array(z.string()),
});

export const ModuleDiscoveryReportSchema = z.object({
  schemaVersion: z.literal(1),
  generatedAt: z.string(),
  commit: z.string().nullable(),
  environment: z.string(),
  summary: z.object({
    registeredModules: z.number(),
    missingApplicationRoutes: z.number(),
    expectedApiReferences: z.number(),
    discoveredApiReferences: z.number(),
    databaseTables: z.number(),
    migrations: z.number(),
    tests: z.number(),
    documentationFiles: z.number(),
  }),
  inventory: z.object({
    routeIds: z.array(z.string()),
    wiredRouteIds: z.array(z.string()),
    apiPaths: z.array(z.string()),
    databaseTables: z.array(z.string()),
    rowLevelSecurityTables: z.array(z.string()),
    migrations: z.array(z.string()),
    tests: z.array(z.string()),
    documentation: z.array(z.string()),
    permissions: z.array(z.string()),
  }),
  modules: z.array(DiscoveredModuleRecordSchema),
});

export interface DiscoveredModuleRecord {
  moduleId: string;
  moduleName: string;
  source: 'APPLICATION_ROUTE' | 'ENTERPRISE_REQUIREMENT';
  registered: boolean;
  routeConfigured: boolean;
  routeRendered: boolean;
  apiReferencesDiscovered: string[];
  apiReferencesExpected: string[];
  databaseTablesDiscovered: string[];
  databaseTablesExpected: string[];
  databaseReferencesMissing: string[];
  databaseRlsEnabled: string[];
  requiredPermissionsDiscovered: string[];
  testFilesDiscovered: string[];
  testFilesExpected: string[];
  documentationFilesDiscovered: string[];
  documentationFilesExpected: string[];
  discoveryLimitations: string[];
}

export interface ModuleDiscoveryReport {
  schemaVersion: 1;
  generatedAt: string;
  commit: string | null;
  environment: string;
  summary: {
    registeredModules: number;
    missingApplicationRoutes: number;
    expectedApiReferences: number;
    discoveredApiReferences: number;
    databaseTables: number;
    migrations: number;
    tests: number;
    documentationFiles: number;
  };
  inventory: {
    routeIds: string[];
    wiredRouteIds: string[];
    apiPaths: string[];
    databaseTables: string[];
    rowLevelSecurityTables: string[];
    migrations: string[];
    tests: string[];
    documentation: string[];
    permissions: string[];
  };
  modules: DiscoveredModuleRecord[];
}
