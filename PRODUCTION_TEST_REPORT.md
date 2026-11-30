# Production Test Report

## Test evidence

| Check | Classification | Evidence |
|---|---|---|
| Repository build | PASS | `npm run build` completed successfully |
| TypeScript | PASS | `npm run lint` completed successfully |
| Automated tests | PASS | 70 tests passed |
| Supabase project active | PASS | Project status ACTIVE_HEALTHY |
| Supabase migrations | PASS | 17 migrations recorded |
| Supabase RLS coverage | PASS | 108 public tables, 108 RLS-enabled |
| Supabase migration hardening | PASS | Migration 0017 applied successfully |
| Local homepage | PASS | HTTP 200 |
| Local `/api/health` | PASS | Returned status ACTIVE |
| Local OpenAPI | PASS | OpenAPI 3.1.0 |
| Local production-mode serverless handler | PASS | `/api/health` returned ACTIVE; OpenAPI route returned 3.1.0; SPA returned 200 |
| Production homepage | PASS | Production alias returned the current Indonesian UI and new asset bundle |
| Production `/api/health` | PASS | Returned ACTIVE on production alias and exact deployment URL |
| Production `/api/v1/openapi.json` | PASS | Returned OpenAPI 3.1.0 on production alias and exact deployment URL |
| Vercel production deployment | PASS | Deployment `dpl_CqUwgg1aLdC8gdRA2a8YFHzcSepM` is READY for commit `3527115937a6bacf55d64486038b652c0fb62dd0` |
| Supabase auth settings | PASS | Publishable key reached Auth settings; email auth enabled |
| Anonymous RLS role query | PASS | HTTP 200 with 0 visible rows |
| Live signed-in auth | WARNING | Requires a test user and browser session |
| Live CRUD | WARNING | Requires end-user Supabase authentication and test data |
| Live storage | WARNING | Requires private bucket upload/download/delete test |
| Mobile/browser console | WARNING | Requires post-deployment browser verification |

## Known advisor findings

The Supabase advisor still reports security-definer function warnings for public functions. Search-path mutable-function findings were cleared after migration 0017. Remaining findings require application-role review, not blanket disabling RLS or anonymous access.
