import { execFileSync } from 'node:child_process';
import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NAV_ITEMS } from '../src/app/config/navigation.ts';
import { getModuleRegistry } from '../src/core/readiness/moduleRegistry.ts';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(scriptDirectory, '..');
const generatedPath = path.join(root, 'public', 'generated', 'module-discovery.json');

async function listFiles(directory: string, extension: RegExp): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const found: string[] = [];
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') continue;
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      found.push(...await listFiles(absolutePath, extension));
    } else if (extension.test(entry.name)) {
      found.push(absolutePath);
    }
  }
  return found;
}

async function readFileMap(files: string[]): Promise<Map<string, string>> {
  const contents = await Promise.all(files.map(async (file) => [
    path.relative(root, file).replaceAll(path.sep, '/'),
    await readFile(file, 'utf8'),
  ] as const));
  return new Map(contents);
}

function extractEndpointPaths(source: string): string[] {
  const paths = new Set<string>();
  const pattern = /router\.(?:get|post|put|patch|delete)\(\s*['"`]([^'"`]+)['"`]/g;
  for (const match of source.matchAll(pattern)) {
    if (match[1]) paths.add(match[1]);
  }
  return [...paths].sort();
}

function extractTableNames(sources: Iterable<string>): string[] {
  const tables = new Set<string>();
  for (const source of sources) {
    const pattern = /CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+public\.([a-z_][a-z0-9_]*)/gi;
    for (const match of source.matchAll(pattern)) {
      if (match[1]) tables.add(match[1].toLowerCase());
    }
  }
  return [...tables].sort();
}

function extractRlsTables(sources: Iterable<string>): string[] {
  const tables = new Set<string>();
  for (const source of sources) {
    const pattern = /ALTER\s+TABLE\s+public\.([a-z_][a-z0-9_]*)\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/gi;
    for (const match of source.matchAll(pattern)) {
      if (match[1]) tables.add(match[1].toLowerCase());
    }
  }
  return [...tables].sort();
}

function currentCommit(): string | null {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim() || null;
  } catch {
    return null;
  }
}

async function main() {
  const sourceFiles = await listFiles(path.join(root, 'src'), /\.(?:ts|tsx)$/);
  const migrationFiles = await listFiles(path.join(root, 'supabase', 'migrations'), /\.sql$/);
  const testFiles = await listFiles(path.join(root, 'tests'), /\.test\.ts$/);
  const documentationFiles = await listFiles(path.join(root, 'docs'), /\.md$/);
  const [sourceMap, migrationMap, testMap, documentationMap] = await Promise.all([
    readFileMap(sourceFiles),
    readFileMap(migrationFiles),
    readFileMap(testFiles),
    readFileMap(documentationFiles),
  ]);
  const appSource = sourceMap.get('src/App.tsx') ?? '';
  const apiRouterSource = sourceMap.get('src/server/apiV1Router.ts') ?? '';
  const permissionsSource = sourceMap.get('src/lib/rbac.ts') ?? '';
  const endpointPaths = extractEndpointPaths(apiRouterSource);
  const migrationSources = migrationMap.values();
  const databaseTables = extractTableNames(migrationSources);
  const rlsTables = extractRlsTables(migrationMap.values());
  const routeCases = new Set(
    [...appSource.matchAll(/case\s+['"]([^'"]+)['"]\s*:/g)]
      .map((match) => match[1])
      .filter((route): route is string => Boolean(route))
  );
  const availablePermissions = new Set(
    [...permissionsSource.matchAll(/'([a-z_]+:[a-z_]+)'/g)]
      .map((match) => match[1])
      .filter((permission): permission is string => Boolean(permission))
  );

  const modules = getModuleRegistry().map((module) => {
    const routeConfigured = module.routeId
      ? NAV_ITEMS.some((item) => item.id === module.routeId)
      : false;
    const routeRendered = module.routeId ? routeCases.has(module.routeId) : false;
    const apiPaths = module.backendApiReferences.filter((reference) => {
      const pathMatch = reference.match(/\/api\/v1(\/[^ ]+)/);
      return pathMatch ? endpointPaths.includes(pathMatch[1]) : false;
    });
    const referencedTables = module.databaseReferences
      .map((reference) => reference.toLowerCase())
      .filter((reference) => databaseTables.includes(reference));
    const referencesWithoutTable = module.databaseReferences
      .map((reference) => reference.toLowerCase())
      .filter((reference) => /^[a-z][a-z0-9_]*$/.test(reference) && !databaseTables.includes(reference));
    const requiredTestFiles = module.testReferences.filter((reference) => testMap.has(reference));
    const permissionEvidence = module.requiredPermissions
      .filter((permission) => availablePermissions.has(permission));

    return {
      moduleId: module.moduleId,
      moduleName: module.moduleName,
      source: module.source,
      registered: module.registered,
      routeConfigured,
      routeRendered,
      apiReferencesDiscovered: apiPaths,
      apiReferencesExpected: module.backendApiReferences,
      databaseTablesDiscovered: referencedTables,
      databaseTablesExpected: module.databaseReferences,
      databaseReferencesMissing: referencesWithoutTable,
      databaseRlsEnabled: referencedTables.filter((table) => rlsTables.includes(table)),
      requiredPermissionsDiscovered: permissionEvidence,
      testFilesDiscovered: requiredTestFiles,
      testFilesExpected: module.testReferences,
      documentationFilesDiscovered: module.documentationReferences
        .filter((reference) => documentationMap.has(reference)),
      documentationFilesExpected: module.documentationReferences,
      discoveryLimitations: [
        'Presence and references are static discovery evidence only; they do not prove feature behavior, migration application, or operational readiness.',
      ],
    };
  });

  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    commit: currentCommit(),
    environment: process.env.VERCEL_ENV ?? 'local-build',
    summary: {
      registeredModules: modules.filter((module) => module.registered).length,
      missingApplicationRoutes: modules.filter((module) => module.registered && !module.routeRendered).length,
      expectedApiReferences: modules.reduce((count, module) => count + module.apiReferencesExpected.length, 0),
      discoveredApiReferences: modules.reduce((count, module) => count + module.apiReferencesDiscovered.length, 0),
      databaseTables: databaseTables.length,
      migrations: migrationFiles.length,
      tests: testFiles.length,
      documentationFiles: documentationFiles.length,
    },
    inventory: {
      routeIds: NAV_ITEMS.map((item) => item.id),
      wiredRouteIds: [...routeCases].sort(),
      apiPaths: endpointPaths,
      databaseTables,
      rowLevelSecurityTables: rlsTables,
      migrations: [...migrationMap.keys()].sort(),
      tests: [...testMap.keys()].sort(),
      documentation: [...documentationMap.keys()].sort(),
      permissions: [...availablePermissions].sort(),
    },
    modules,
  };

  await mkdir(path.dirname(generatedPath), { recursive: true });
  await writeFile(generatedPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
}

void main().catch((error: unknown) => {
  console.error('Module discovery failed:', error);
  process.exitCode = 1;
});
