# Supabase Setup

## Selected project

- Name: `supabase-erin-nest`
- Project ref: `ijbphbxygsedflnbrblm`
- Region: `us-east-1`
- Status: ACTIVE_HEALTHY

## Verified state

- 16 repository migrations and migration 0017 are recorded in the live project.
- 108 public tables exist.
- 108 public tables have RLS enabled.
- Auth, Storage, and publishable key APIs are available.

## Security migration

Migration `202611290017_security_hardening.sql`:

- Sets a fixed search path on trigger helpers and transaction validation.
- Revokes anonymous EXECUTE access from selected public functions.
- Keeps the Supabase trigger and authenticated application roles on their required paths.

## Browser configuration

Configure the project URL and a publishable/anon key only. Never use a service-role key in a Vite variable or browser bundle.

## Manual acceptance tests

1. Create two test users in separate organizations.
2. Confirm each user cannot read the other's RLS-protected rows.
3. Exercise create/read/update/delete on transactions.
4. Exercise POSTED transaction immutability and reversal.
5. Upload and download a file in the private attachment bucket.
6. Sign out and confirm protected data disappears from the session.
