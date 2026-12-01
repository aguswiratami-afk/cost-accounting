# System Readiness Framework

## Separate development and operational status

Development status describes implementation maturity (`NOT_STARTED`, `IN_DEVELOPMENT`, `PARTIAL`, `COMPLETED`). Operational status describes verified behavior (`NOT_TESTED`, `TESTING`, `VERIFIED`, `OPERATIONAL`, `DEGRADED`, `FAILED`, `BLOCKED`). A route being configured or a module being present is not operational evidence.

Completion status is derived from registration state, evidence, test failures, and hard gates. Missing evidence is zero credit. A production-only `OPERATIONAL` result is intentionally impossible from static discovery alone.

## Dependencies and readiness

The registry defines module prerequisites. The API reports dependencies that refer to uncataloged modules and detects cycles among known modules. Missing targets are not traversed as if they were present. Circular dependencies are surfaced for review rather than silently removed.

Each dimension score and hard-gate result is shown with its evidence in the System Control Center. CSV/JSON reporting reflects the currently available session evidence and does not imply a persisted audit history.

## Operational safeguards

- Do not label an unchecked module `PASS`, `VERIFIED`, or `OPERATIONAL`.
- Distinguish discovery from execution and production from preview/local environments.
- Treat API process-local data separately from Supabase persistence.
- Require the migration to be applied and database checks to succeed before asserting durable readiness.
- Keep tenant scope derived from authenticated context and preserve existing RLS.
