# Deployment Guide

## Local verification

```powershell
npm install
npm run lint
npm test
npm run build
npm run dev
```

Verified local results:

- Homepage: HTTP 200
- `/api/health`: ACTIVE
- `/api/v1/openapi.json`: OpenAPI 3.1
- Test suite: 70/70 PASS

## Vercel project

- Project: `cost-accounting`
- Framework: Vite
- Production alias: `https://cost-accounting-pi.vercel.app`
- Latest known deployment: READY
- Production API route must be verified after a new deployment.
- Verified production deployment: `dpl_CqUwgg1aLdC8gdRA2a8YFHzcSepM`
- Verified commit: `3527115937a6bacf55d64486038b652c0fb62dd0`
- Exact deployment URL: `https://cost-accounting-ak0ra6ln1-nmb11.vercel.app`

## Required environment variables

Set only public Supabase values for browser variables:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY` or the existing-compatible anon key variable

Server-only variables:

- `SUPABASE_SERVICE_ROLE_KEY`
- `GEMINI_API_KEY`
- `API_MASTER_KEY`

Do not configure `VITE_SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_SECRET_KEY`, database passwords, or JWT secrets.

## Deployment action

Deployment requires explicit approval to push to the remote or create a new Vercel deployment. After approval:

1. Push the source to the intended production branch.
2. Confirm Vercel build command and output directory.
3. Open the production URL.
4. Verify `/api/health`.
5. Verify `/api/v1/openapi.json`.
6. Login with a test account.
7. Create, read, update, and delete test data.
8. Verify RLS isolation with two test users.
9. Verify private storage upload/download/delete.
