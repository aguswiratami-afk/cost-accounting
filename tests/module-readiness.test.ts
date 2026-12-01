import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assessModuleReadiness,
  calculateReadinessScore,
  detectCircularDependencies,
  getModuleRegistry,
  type ModuleEvidence,
  type ModuleRegistryEntry,
  type ReadinessDimension,
} from '../src/core/readiness/moduleRegistry.ts';
import { runRuntimeVerification } from '../src/core/readiness/verificationEngine.ts';

function evidence(
  dimension: ReadinessDimension,
  status: ModuleEvidence['status'],
  checkId = dimension
): ModuleEvidence {
  return {
    checkId,
    moduleId: 'budget',
    dimension,
    checkName: checkId,
    expectedResult: 'Check passes.',
    actualResult: 'Check passed.',
    status,
    evidenceReference: checkId,
    errorMessage: null,
    environment: 'test',
    executedBy: 'test-user',
    executedAt: '2026-12-01T00:00:00.000Z',
  };
}

function dependencyModule(
  moduleId: string,
  dependencies: string[]
): ModuleRegistryEntry {
  return {
    moduleId,
    moduleName: moduleId,
    category: 'Test',
    description: 'Test module.',
    businessOwner: 'Test',
    technicalOwner: 'Test',
    priority: 'P2',
    developmentPhase: 'Test',
    dependencies,
    frontendRoute: null,
    routeId: null,
    backendApiReferences: [],
    databaseReferences: [],
    requiredPermissions: [],
    testReferences: [],
    documentationReferences: [],
    registered: true,
    source: 'APPLICATION_ROUTE',
    developmentStatus: 'PARTIAL',
  };
}

test('readiness score gives undiscovered and untested dimensions zero credit', () => {
  const result = calculateReadinessScore([
    evidence('frontend', 'PASS'),
    evidence('backend', 'DISCOVERED'),
    evidence('database', 'NOT_TESTED'),
  ], 'budget');

  assert.equal(result.dimensions.frontend, 100);
  assert.equal(result.dimensions.backend, 50);
  assert.equal(result.dimensions.database, 0);
  assert.equal(result.score, 18);
});

test('operational status requires passing test, security, database and API gates', () => {
  const module = getModuleRegistry().find((item) => item.moduleId === 'budget');
  assert.ok(module);

  const completeEvidence = [
    evidence('frontend', 'PASS'),
    evidence('backend', 'PASS'),
    evidence('database', 'PASS'),
    evidence('businessLogic', 'PASS'),
    evidence('integration', 'PASS'),
    evidence('automatedTesting', 'PASS'),
    evidence('securityGovernance', 'PASS'),
  ];

  assert.equal(assessModuleReadiness(module, completeEvidence, 'preview').operationalStatus, 'VERIFIED');
  assert.equal(assessModuleReadiness(module, completeEvidence, 'production').operationalStatus, 'OPERATIONAL');
  assert.equal(
    assessModuleReadiness(module, completeEvidence.filter((item) => item.dimension !== 'database'), 'production').operationalStatus,
    'NOT_TESTED'
  );
  assert.equal(
    assessModuleReadiness(module, completeEvidence.map((item) =>
      item.dimension === 'automatedTesting' ? { ...item, status: 'NOT_TESTED' } : item
    ), 'production').operationalStatus,
    'NOT_TESTED'
  );
});

test('unregistered enterprise requirements remain blocked despite route-level evidence', () => {
  const module = getModuleRegistry().find((item) => item.moduleId === 'procurement-commitment');
  assert.ok(module);
  assert.equal(module.registered, false);
  assert.equal(assessModuleReadiness(module, [evidence('frontend', 'PASS')], 'production').operationalStatus, 'BLOCKED');
});

test('dependency monitoring reports cycles but ignores missing module references', () => {
  const modules = [
    dependencyModule('budget', ['expenses', 'missing']),
    dependencyModule('expenses', ['budget']),
    dependencyModule('forecast', ['budget']),
  ];

  assert.deepEqual(detectCircularDependencies(modules), [['budget', 'expenses', 'budget']]);
});

test('runtime verification explicitly leaves database and test execution untested', () => {
  const report = runRuntimeVerification({
    organizationId: 'org-1',
    userId: 'user-1',
    roleCode: 'ORGANIZATION_OWNER',
    environment: 'preview',
    sessionSigningSecretConfigured: true,
  });

  assert.equal(report.organizationId, 'org-1');
  assert.ok(report.checks.some((item) => item.checkId === 'database.connection' && item.status === 'NOT_TESTED'));
  assert.ok(report.checks.some((item) => item.checkId === 'database.migrations' && item.status === 'NOT_TESTED'));
  assert.ok(report.checks.some((item) => item.checkId === 'tests.execution' && item.status === 'NOT_TESTED'));
});
