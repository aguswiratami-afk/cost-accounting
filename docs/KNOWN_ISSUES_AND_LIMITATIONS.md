# Known Issues and Limitations

1. **Persistence is incomplete.** Registry metadata can be read/synchronized through Supabase when its migration and RLS are available, but verification evidence and reports are session-only. There is no trusted server evidence writer or persisted test-run/deployment history.
2. **Migration is un-applied.** The 12-table readiness migration has not been applied to a Supabase branch or production. PostgreSQL execution, permissions, trigger behavior, and cross-tenant policies still need non-production validation.
3. **Runtime evidence is partial.** The custom API runtime verifier does not test the Supabase database, migration state, full automated test suite, backups, or deployment. It intentionally reports these as `NOT_TESTED`.
4. **Discovery is static.** Source matching detects declarations and references; it does not prove route behavior, API availability, schema application, or correct tenant isolation.
5. **Budget planning remains browser-local.** Planning bundles use localStorage/memory and starter rows are created when no bundle exists. Budget-vs-actual now counts only `POSTED` transactions. A decimal-safe availability formula is implemented, but no available balance is surfaced because procurement commitments and their remaining balances are not integrated; do not treat budget less actual as available budget.
6. **Enterprise route gaps remain.** Procurement commitments and project-cost/EVM are not implemented as application modules. Data warehouse, cost risk, spreadsheet integration, and vendor contract intelligence are catalogued as requirements, not active features.
7. **Legacy navigation metadata remains.** Existing `FOUNDATION_ACTIVE` navigation values are legacy phase labels and must not be presented as evidence-backed readiness; the new registry uses `PARTIAL` for routed modules.
8. **Browser and live-account validation are outstanding.** Authenticated multi-organization RLS tests require a controlled test organization and credentials and were not performed here.

Do not resolve these limitations by adding simulated production records, loosening RLS, or assigning `PASS` to untested dimensions.
