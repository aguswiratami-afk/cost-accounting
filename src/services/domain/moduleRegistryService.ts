import { AppError, toAppError } from '../../lib/errors.ts';
import { assertAuthorized, type ServiceContext } from './schemas.ts';
import { getSupabaseClient, isSupabaseConfigured } from '../supabase/client.ts';
import type { ModuleRegistryEntry } from '../../core/readiness/moduleRegistry.ts';

export async function loadOrganizationModuleRegistry(organizationId: string) {
  if (!isSupabaseConfigured()) {
    throw new AppError({
      category: 'DATABASE',
      code: 'SUPABASE_NOT_CONFIGURED',
      userMessage: 'Registry organisasi belum dapat dimuat karena Supabase belum dikonfigurasi.',
      technicalDetail: 'Module registry reads require the authenticated Supabase client and organization RLS.',
    });
  }

  const { data, error } = await getSupabaseClient()
    .from('system_modules')
    .select('*')
    .eq('organization_id', organizationId)
    .order('priority')
    .order('module_code');

  if (error) throw toAppError(error, 'DATABASE');
  return data;
}

export async function syncOrganizationModuleRegistry(
  ctx: ServiceContext,
  modules: readonly ModuleRegistryEntry[]
): Promise<number> {
  assertAuthorized(ctx, 'org:manage');
  if (!isSupabaseConfigured()) {
    throw new AppError({
      category: 'DATABASE',
      code: 'SUPABASE_NOT_CONFIGURED',
      userMessage: 'Registry tidak disinkronkan karena koneksi Supabase belum dikonfigurasi.',
      technicalDetail: 'Registry synchronization is disabled until an authenticated Supabase session is available.',
    });
  }

  const payload = modules.map((module) => ({
    module_code: module.moduleId,
    module_name: module.moduleName,
    category: module.category,
    description: module.description,
    business_owner: module.businessOwner,
    technical_owner: module.technicalOwner,
    priority: module.priority,
    development_phase: module.developmentPhase,
    frontend_route: module.frontendRoute,
    backend_api_references: module.backendApiReferences,
    database_references: module.databaseReferences,
    required_permissions: module.requiredPermissions,
    test_references: module.testReferences,
    documentation_references: module.documentationReferences,
  }));

  const { data, error } = await getSupabaseClient().rpc('sync_system_module_registry', {
    p_organization_id: ctx.organizationId,
    p_modules: payload,
  });
  if (error) throw toAppError(error, 'DATABASE');
  if (typeof data !== 'number') {
    throw new AppError({
      category: 'DATABASE',
      code: 'MODULE_REGISTRY_SYNC_INVALID_RESPONSE',
      userMessage: 'Server tidak mengembalikan jumlah modul yang disinkronkan.',
      technicalDetail: 'sync_system_module_registry RPC response was not a number.',
    });
  }
  return data;
}
