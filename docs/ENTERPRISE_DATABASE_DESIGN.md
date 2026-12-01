# Enterprise Database Design

## Readiness schema proposal

Migration `202612010001_enterprise_module_readiness_control_center.sql` defines 12 organization-scoped tables: `system_modules`, `module_components`, `module_dependencies`, `module_verifications`, `verification_evidence`, `module_discovery_results`, `module_test_runs`, `module_issues`, `module_change_events`, `module_readiness_snapshots`, `system_health_checks`, and `module_registry_audit_logs`.

Organization IDs are present on tenant data, and module/evidence foreign keys include organization scope to prevent cross-tenant references. Read policies use the existing `app_private.has_org_permission(...)` checks. Registry metadata management requires `org:manage`; verification/evidence and health/audit history is read-only to ordinary authenticated users. Append-only history tables have mutation guards and registry changes are audited.

## Apply and verify

This repository change only adds a migration file and TypeScript database shape for `system_modules`. It has not applied the migration or generated complete database types from a live schema. Verify PostgreSQL/Supabase compatibility, foreign-key delete behavior, triggers, grants, and RLS in a non-production branch/database before applying elsewhere. No live Supabase configuration or data was changed for this task.

The API v1 process-local store is not this schema. Its successful API response is not evidence that these tables exist or are reachable.
