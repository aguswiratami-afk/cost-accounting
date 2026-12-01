# Module Verification Engine

## Evidence model

Each evidence record identifies a module, check, readiness dimension, expected and actual result, status, reference, error, environment, actor, and timestamp. Evidence statuses are `PASS`, `FAIL`, `DISCOVERED`, `NOT_TESTED`, and `STALE`.

The current weights are:

| Dimension | Weight |
| --- | ---: |
| Frontend | 10 |
| Backend | 15 |
| Database | 15 |
| Business logic | 20 |
| Integration | 15 |
| Automated testing | 15 |
| Security and governance | 10 |

`PASS` contributes 100% of a dimension's weight, `DISCOVERED` contributes 50%, and failed, stale, and untested evidence contributes zero. The score is a weighted evidence score, not a financial KPI or deployment assertion.

## Operational gates

Unregistered requirements are `BLOCKED`. Failed tests produce `FAILED`; other failed checks produce `DEGRADED`. `VERIFIED` requires passing security/governance and automated-test checks plus passing database and API checks. `OPERATIONAL` additionally requires the environment to be `production`. The current runtime API deliberately does not assert database, migration, or test results, so it cannot make a module verified or operational by itself.

## Current verification scope

`runRuntimeVerification()` checks that the protected endpoint was reached, API authentication and authorization were enforced, tenant context came from the principal, and the signing-secret configuration is present without returning its value. It explicitly marks database connectivity, migration application, and test execution `NOT_TESTED`.

The browser UI separately probes browser storage, API health, and Supabase connectivity. These current checks and generated evidence are session-only. Persistent verification writes are not wired to the database; the migration reserves them for a trusted verifier and does not grant end users permission to manufacture passing evidence.
