# Database Schema

## Live verification

- Public tables: 108
- Public tables with RLS: 108
- Live migration 0017: applied
- Live project: `supabase-erin-nest`

## Schema groups

- Tenant IAM: organizations, profiles, memberships, roles, permissions
- Financial master data: currencies, periods, accounts, branches, departments, cost centers
- Business master data: customers, vendors, products, services, projects
- Transactions: transactions, transaction lines, imports, approvals, status history
- Cost accounting: pools, drivers, allocations, costing runs
- Planning: budgets, forecasts
- Formula and calculation: formula registry, calculation runs, snapshots
- Intelligence and AI: benchmarks, intelligence and AI result metadata
- Integration and sync: API keys, sync queue, conflicts, audit records
- Storage: private transaction attachment bucket

## Security model

- RLS is enabled on every public table observed.
- Policies use organization membership and permission helpers.
- Posted and append-only records have database immutability enforcement.
- Migration 0017 adds fixed search paths and anonymous EXECUTE restrictions.
