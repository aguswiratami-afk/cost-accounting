interface ClientEnvConfig {
  apiBaseUrl: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  isSupabaseConfigured: boolean;
  appMode: string;
}

export function isValidSupabaseUrl(value: string): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      Boolean(parsed.hostname)
    );
  } catch {
    return false;
  }
}

const rawEnv = typeof import.meta !== 'undefined' && import.meta.env
  ? (import.meta.env as Record<string, string | undefined>)
  : {};

const rawApiBaseUrl = (rawEnv.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');
const apiBaseUrl =
  (rawApiBaseUrl.startsWith('/') && !rawApiBaseUrl.startsWith('//')) ||
  isValidSupabaseUrl(rawApiBaseUrl)
    ? rawApiBaseUrl
    : '';
const supabaseUrl = (rawEnv.VITE_SUPABASE_URL ?? '').trim();
// Support both PRD 21.3 (VITE_SUPABASE_PUBLISHABLE_KEY) and legacy VITE_SUPABASE_ANON_KEY
const supabaseAnonKey = (
  rawEnv.VITE_SUPABASE_PUBLISHABLE_KEY ??
  rawEnv.VITE_SUPABASE_ANON_KEY ??
  ''
).trim();

export const clientEnv: ClientEnvConfig = {
  apiBaseUrl,
  supabaseUrl,
  supabaseAnonKey,
  isSupabaseConfigured: isValidSupabaseUrl(supabaseUrl) && Boolean(supabaseAnonKey),
  appMode: rawEnv.MODE ?? 'development',
};
