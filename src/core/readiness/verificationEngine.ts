import type { ModuleEvidence } from './moduleRegistry.ts';

export interface RuntimeVerificationInput {
  organizationId: string;
  userId: string;
  roleCode: string;
  environment: string;
  sessionSigningSecretConfigured: boolean;
}

export interface RuntimeVerificationReport {
  organizationId: string;
  environment: string;
  executedBy: string;
  executedAt: string;
  checks: ModuleEvidence[];
}

export function runRuntimeVerification(
  input: RuntimeVerificationInput,
  executedAt = new Date().toISOString()
): RuntimeVerificationReport {
  const moduleId = 'system-control-center';
  const check = (
    checkId: string,
    dimension: ModuleEvidence['dimension'],
    checkName: string,
    expectedResult: string,
    actualResult: string,
    status: ModuleEvidence['status'],
    evidenceReference: string,
    errorMessage: string | null = null
  ): ModuleEvidence => ({
    checkId,
    moduleId,
    dimension,
    checkName,
    expectedResult,
    actualResult,
    status,
    evidenceReference,
    errorMessage,
    environment: input.environment,
    executedBy: input.userId,
    executedAt,
  });

  const checks: ModuleEvidence[] = [
    check(
      'api.route',
      'backend',
      'System readiness API',
      'Authenticated request reaches the verification endpoint.',
      'Request reached POST /api/v1/system/verify.',
      'PASS',
      'POST /api/v1/system/verify'
    ),
    check(
      'api.authentication',
      'securityGovernance',
      'API authentication',
      'A valid signed Bearer token or scoped API key is required.',
      `Authenticated as ${input.roleCode}.`,
      'PASS',
      'requireApiAuth middleware'
    ),
    check(
      'api.authorization',
      'securityGovernance',
      'Audit permission',
      'The principal must hold audit:read.',
      'The API permission guard allowed this request.',
      'PASS',
      'requireApiPermission(audit:read)'
    ),
    check(
      'tenant.context',
      'securityGovernance',
      'Tenant context',
      'Organization scope comes from the authenticated principal.',
      `Scoped to organization ${input.organizationId}.`,
      'PASS',
      'apiPrincipal.organizationId'
    ),
    check(
      'api.session-secret',
      'securityGovernance',
      'API session signing secret',
      'API_SESSION_SECRET is configured with at least 16 characters.',
      input.sessionSigningSecretConfigured
        ? 'A sufficiently long signing secret is configured; its value is not returned.'
        : 'No valid persistent signing secret is configured; process-local fallback may invalidate tokens after restart.',
      input.sessionSigningSecretConfigured ? 'PASS' : 'FAIL',
      'API_SESSION_SECRET environment check',
      input.sessionSigningSecretConfigured
        ? null
        : 'API_SESSION_SECRET is missing or shorter than the required 16 characters.'
    ),
    check(
      'database.connection',
      'database',
      'Database connectivity',
      'A tenant-scoped database probe succeeds.',
      'NOT TESTED: the current API store uses process-local state and does not probe Supabase.',
      'NOT_TESTED',
      'src/server/apiStore.ts'
    ),
    check(
      'database.migrations',
      'database',
      'Applied migration state',
      'The target database reports the required registry migration as applied.',
      'NOT TESTED: migration application requires an authenticated database connection.',
      'NOT_TESTED',
      'supabase/migrations/202612010001_enterprise_module_readiness_control_center.sql'
    ),
    check(
      'tests.execution',
      'automatedTesting',
      'Automated test suite',
      'Tests pass in the current build revision.',
      'NOT TESTED by the API request; run the repository test command and record its result separately.',
      'NOT_TESTED',
      'npm test'
    ),
  ];

  return {
    organizationId: input.organizationId,
    environment: input.environment,
    executedBy: input.userId,
    executedAt,
    checks,
  };
}
