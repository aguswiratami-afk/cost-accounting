# Environment Variables

## Browser variables

| Name | Required | Notes |
|---|---:|---|
| `VITE_SUPABASE_URL` | Yes | Supabase HTTPS project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Recommended | Modern public publishable key |
| `VITE_SUPABASE_ANON_KEY` | Legacy fallback | Existing-compatible public anon key |
| `VITE_API_BASE_URL` | Optional | Same-origin API by default |

## Server variables

| Name | Required | Notes |
|---|---:|---|
| `SUPABASE_SERVICE_ROLE_KEY` | If server bypass is required | Never expose in Vite or browser code |
| `GEMINI_API_KEY` | For AI analysis | Server-only |
| `API_MASTER_KEY` | For API bootstrap | Server-only |
| `APP_URL` | Optional | OAuth callback/base URL |

## Forbidden browser names

Do not configure these as `VITE_*` variables:

- Supabase service-role key
- Supabase secret key
- Supabase JWT secret
- PostgreSQL password
- Database connection password
- Gemini private key
- API master passcode
