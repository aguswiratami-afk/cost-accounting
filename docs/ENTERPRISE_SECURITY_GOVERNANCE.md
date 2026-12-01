# Enterprise Security Governance

## Authentication and authorization

The System Control Center is behind the application's existing route-level permission guard. Supabase registry operations use the signed-in Supabase client, active organization context, RLS, and `org:manage` permission for synchronization. API readiness endpoints require the custom API principal's `audit:read` permission. Their organization scope comes from that principal, not a request-body or query parameter.

`POST /api/v1/system/verify` uses the existing auth rate limiter and never returns the signing secret. Its check reports only whether a sufficiently long `API_SESSION_SECRET` is configured.

## Tenant isolation and audit

The migration adds organization predicates to authenticated policies and organization-composite references for module-owned records. The registry sync RPC validates identifiers, field lengths, priorities, and batch size. Immutable evidence is intended to be written only by a trusted server-side verifier; no user-write policy is added for evidence/history.

## Limitations and deployment caution

The custom API v1 principal is not a Supabase Auth identity. Do not use the process-local API as a bridge to service-role database writes without a separately designed identity mapping and authorization boundary. The readiness result currently does not attest to database connectivity or migration state. The migration is un-applied and requires controlled security review before deployment.
