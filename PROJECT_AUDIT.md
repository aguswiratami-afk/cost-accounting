# Project Audit

## Status summary

- Repository audit: **PASS**
- Local build: **PASS**
- Automated tests: **PASS** (70 tests)
- TypeScript validation: **PASS**
- Supabase schema/migrations live: **PASS**
- Supabase auth/CRUD/browser flow: **WARNING** (live end-user test still required)
- Vercel API production: **FAIL** (existing deployment returns 404 on `/api/health`; current source has not been deployed)

## Technology stack

- React 19, Vite 8, TypeScript
- Express API running in development and as a Vercel serverless handler
- Supabase Auth, PostgreSQL, and Storage
- Tailwind CSS 4, Decimal.js, Zod
- Google Gemini server-side integration
- Package tooling: Bun lockfile present; npm was used for the verified local environment

## Architecture

`Browser UI -> Express API / Vercel Function -> Supabase Auth/PostgreSQL/Storage -> Gemini API`

## Existing functionality

- Executive dashboard and financial/costing/planning/intelligence modules
- RBAC UI guards and 12-role model
- Transaction lifecycle, CSV import, reversals, cost allocation, forecasts, and scenarios
- Supabase client/auth wrapper and private attachment storage service
- 16 repository migrations plus live migration 0017 security hardening

## Audit findings

- Supabase target is now identified as `supabase-erin-nest` (`ijbphbxygsedflnbrblm`, `us-east-1`).
- Live database verification found 108 public tables and 108 public tables with RLS enabled.
- All 17 migrations are present in the live database.
- Vercel project `cost-accounting` is identified by project ID and has a READY production deployment.
- The resolved production deployment is commit `3527115937a6bacf55d64486038b652c0fb62dd0`.
- `/api/health` is ACTIVE on the production alias and exact deployment URL.
- `/api/v1/openapi.json` is available as OpenAPI 3.1.0.
- Supabase publishable-key auth settings are reachable and email auth is enabled.
- An anonymous RLS-protected roles query is permitted only with 0 visible rows, confirming no unrestricted anonymous role data is exposed.
- Vercel environment metadata contains public and server-sensitive key names. Any key prefixed with `VITE_` must contain only a public anon/publishable key; service-role, JWT secret, database password, and private Gemini credentials must remain server-only.
- The final production build has a non-critical large-chunk warning (main JS approximately 296 KB gzipped).
- Gemini is server-only and is currently not configured in the verified local environment.

## Implemented fixes

- Aligned `esbuild` with Vite 8 peer requirements.
- Added `api/index.ts` and Vercel route configuration for Express API functions.
- Added direct-run guard so importing the Express app does not start a listening server.
- Applied migration 0017 with fixed `search_path` values and anonymous EXECUTE restrictions.
- Preserved all existing UI routes and features.

## Deployment risks

- No push or remote deployment was performed.
- The Vercel project has SSO protection enabled for deployments; browser verification requires an accepted Vercel authentication path.
- The existing production deployment may use stale source code.
- Live Supabase CRUD/auth/storage operations require an end-user test account and protected browser session.
