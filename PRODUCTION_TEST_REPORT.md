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
| Existing production homepage | PASS | HTTP content returned successfully |
| Existing production `/api/health` | FAIL | HTTP 404 on existing deployment |
| New Vercel deployment | WARNING | No source push or deployment was authorized |
| Live auth | WARNING | Requires test user and browser session |
| Live CRUD | WARNING | Requires end-user Supabase authentication |
| Live storage | WARNING | Requires private bucket access test |
| Mobile/browser console | WARNING | Requires post-deployment browser verification |

## Known advisor findings

The Supabase advisor still reports security-definer function warnings for public functions. Search-path mutable-function findings were cleared after migration 0017. Remaining findings require application-role review, not blanket disabling RLS or anonymous access.
