# Enterprise Module Catalog

## Existing application routes

The current navigation contains 26 application routes: executive overview; revenue, expenses, vendors, transactions, and financial reports; cost structure, cost centers, allocation, and unit economics; budget, forecast, variance analysis, and scenarios; analytics, industry benchmark, and economic intelligence; AI analyst, Cost Detective, and strategic insights; organization, users and roles, integrations, System Control Center, settings, and audit logs.

Their route and permission metadata are in `src/app/config/navigation.ts`. A configured route is not proof that all underlying workflows, integrations, database paths, or production checks are complete. Legacy `FOUNDATION_ACTIVE` values describe the original foundation/navigation phase only and are not an operational verification result. The evidence-based catalog therefore labels application routes `PARTIAL` until corresponding evidence is recorded.

## Enterprise requirements not yet represented by application routes

The catalog explicitly records the following requirements as not registered and not started; they are not advertised as working product modules:

| Module | Priority | Purpose | Current status |
| --- | --- | --- | --- |
| Procurement & Purchase Commitment | P0 | Requisition-to-payment and open commitment control | No application route or module API |
| Project Cost Management & EVM | P1 | Baseline, estimate-at-completion, earned value, and profitability | No application route |
| Spreadsheet Integration | P2 | Validated spreadsheet import/export and reconciliation | Existing transaction CSV import is not a full integration |
| Enterprise Data Warehouse | P2 | Governed analytical storage and lineage | No dedicated warehouse module |
| Cost Risk Management | P2 | Cost exposure, exceptions, and remediation | No dedicated module |
| Vendor & Contract Cost Intelligence | P2 | Contract obligations, renewal, pricing, and vendor spend | Existing vendor analytics do not establish contract management |

The authoritative catalog is built by `getModuleRegistry()`; module references, dependencies, and expected permission/API/test/documentation links are maintained there. Discovery results are generated from the repository at build/test time.

## Evidence-based interpretation

- `registered` means an application route or explicit requirement exists in the catalog.
- `routeRendered` means a static scan found a route case in the application dispatcher.
- API, database, test, and documentation matches mean repository references were discovered.
- None of these static findings independently proves runtime behavior or production availability.
- A module marked `NOT_REGISTERED` remains `BLOCKED`, irrespective of its score.
