-- Enterprise Module Registry & Readiness Control Center
-- Registry metadata is tenant-managed; verification evidence is append-only and
-- may only be written by a trusted server-side verifier (service_role).

CREATE TABLE IF NOT EXISTS public.system_modules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  module_code TEXT NOT NULL CHECK (module_code ~ '^[a-z][a-z0-9-]{1,79}$'),
  module_name TEXT NOT NULL CHECK (length(trim(module_name)) BETWEEN 2 AND 160),
  category TEXT NOT NULL CHECK (length(trim(category)) BETWEEN 2 AND 80),
  description TEXT NOT NULL DEFAULT '',
  business_owner TEXT NOT NULL DEFAULT 'Belum ditetapkan',
  technical_owner TEXT NOT NULL DEFAULT 'Belum ditetapkan',
  priority TEXT NOT NULL DEFAULT 'P2' CHECK (priority IN ('P0', 'P1', 'P2', 'P3')),
  development_phase TEXT NOT NULL DEFAULT 'Unspecified',
  frontend_route TEXT,
  backend_api_references TEXT[] NOT NULL DEFAULT '{}',
  database_references TEXT[] NOT NULL DEFAULT '{}',
  required_permissions TEXT[] NOT NULL DEFAULT '{}',
  test_references TEXT[] NOT NULL DEFAULT '{}',
  documentation_references TEXT[] NOT NULL DEFAULT '{}',
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, module_code),
  UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS public.module_components (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  module_id UUID NOT NULL,
  component_code TEXT NOT NULL,
  component_name TEXT NOT NULL,
  component_type TEXT NOT NULL CHECK (
    component_type IN ('FRONTEND', 'BACKEND', 'DATABASE', 'BUSINESS_LOGIC', 'INTEGRATION', 'TEST', 'SECURITY', 'DOCUMENTATION')
  ),
  source_reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, module_id, component_code),
  FOREIGN KEY (organization_id, module_id)
    REFERENCES public.system_modules(organization_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.module_dependencies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  module_id UUID NOT NULL,
  depends_on_module_id UUID NOT NULL,
  dependency_type TEXT NOT NULL DEFAULT 'REQUIRED' CHECK (dependency_type IN ('REQUIRED', 'OPTIONAL', 'INTEGRATION')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (module_id <> depends_on_module_id),
  UNIQUE (organization_id, module_id, depends_on_module_id),
  FOREIGN KEY (organization_id, module_id)
    REFERENCES public.system_modules(organization_id, id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id, depends_on_module_id)
    REFERENCES public.system_modules(organization_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.module_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  module_id UUID NOT NULL,
  check_id TEXT NOT NULL,
  check_category TEXT NOT NULL CHECK (
    check_category IN ('FRONTEND', 'BACKEND', 'DATABASE', 'BUSINESS_LOGIC', 'INTEGRATION', 'TESTING', 'SECURITY', 'OPERATIONS', 'DISCOVERY')
  ),
  check_name TEXT NOT NULL,
  expected_result TEXT NOT NULL,
  actual_result TEXT NOT NULL,
  check_status TEXT NOT NULL CHECK (check_status IN ('PASS', 'FAIL', 'NOT_TESTED', 'STALE')),
  evidence_reference TEXT,
  error_message TEXT,
  environment TEXT NOT NULL,
  executed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (organization_id, module_id)
    REFERENCES public.system_modules(organization_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.verification_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  verification_id UUID NOT NULL,
  evidence_type TEXT NOT NULL CHECK (
    evidence_type IN ('SOURCE_REFERENCE', 'TEST_RESULT', 'API_RESPONSE', 'DATABASE_PROBE', 'DEPLOYMENT_PROBE', 'ERROR_LOG')
  ),
  evidence_reference TEXT NOT NULL,
  observed_result TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (organization_id, verification_id)
    REFERENCES public.module_verifications(organization_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.module_discovery_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  module_id UUID,
  discovery_run_id UUID NOT NULL DEFAULT gen_random_uuid(),
  source_type TEXT NOT NULL CHECK (source_type IN ('ROUTE', 'API', 'TABLE', 'MIGRATION', 'TEST', 'DOCUMENTATION', 'PERMISSION', 'INTEGRATION')),
  source_reference TEXT NOT NULL,
  observed_result TEXT NOT NULL CHECK (observed_result IN ('FOUND', 'MISSING', 'CHANGED', 'UNREADABLE')),
  details JSONB NOT NULL DEFAULT '{}'::JSONB,
  discovered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (organization_id, module_id)
    REFERENCES public.system_modules(organization_id, id) ON DELETE SET NULL (module_id)
);

CREATE TABLE IF NOT EXISTS public.module_test_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  module_id UUID NOT NULL,
  suite_name TEXT NOT NULL,
  environment TEXT NOT NULL,
  result_status TEXT NOT NULL CHECK (result_status IN ('PASS', 'FAIL', 'NOT_TESTED', 'CANCELLED')),
  tests_total INTEGER NOT NULL DEFAULT 0 CHECK (tests_total >= 0),
  tests_passed INTEGER NOT NULL DEFAULT 0 CHECK (tests_passed >= 0),
  tests_failed INTEGER NOT NULL DEFAULT 0 CHECK (tests_failed >= 0),
  tests_skipped INTEGER NOT NULL DEFAULT 0 CHECK (tests_skipped >= 0),
  evidence_reference TEXT,
  error_summary TEXT,
  executed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (tests_passed + tests_failed + tests_skipped <= tests_total),
  FOREIGN KEY (organization_id, module_id)
    REFERENCES public.system_modules(organization_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.module_issues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  module_id UUID NOT NULL,
  issue_code TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'ACCEPTED_RISK')),
  evidence_reference TEXT,
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  resolved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, issue_code),
  FOREIGN KEY (organization_id, module_id)
    REFERENCES public.system_modules(organization_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.module_change_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  module_id UUID,
  change_type TEXT NOT NULL CHECK (change_type IN ('FRONTEND', 'API', 'DATABASE', 'BUSINESS_LOGIC', 'DEPENDENCY', 'SECURITY', 'DOCUMENTATION')),
  change_reference TEXT NOT NULL,
  commit_sha TEXT,
  changed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  affected_module_ids UUID[] NOT NULL DEFAULT '{}',
  stale_verification_ids UUID[] NOT NULL DEFAULT '{}',
  details JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (organization_id, module_id)
    REFERENCES public.system_modules(organization_id, id) ON DELETE SET NULL (module_id)
);

CREATE TABLE IF NOT EXISTS public.module_readiness_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  module_id UUID NOT NULL,
  readiness_score NUMERIC(5, 2) NOT NULL CHECK (readiness_score BETWEEN 0 AND 100),
  development_status TEXT NOT NULL CHECK (development_status IN ('NOT_STARTED', 'IN_DEVELOPMENT', 'PARTIAL', 'COMPLETED')),
  operational_status TEXT NOT NULL CHECK (operational_status IN ('NOT_TESTED', 'TESTING', 'VERIFIED', 'OPERATIONAL', 'DEGRADED', 'FAILED', 'BLOCKED')),
  component_scores JSONB NOT NULL DEFAULT '{}'::JSONB,
  hard_gate_failures TEXT[] NOT NULL DEFAULT '{}',
  environment TEXT NOT NULL,
  source_verification_ids UUID[] NOT NULL DEFAULT '{}',
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (organization_id, module_id)
    REFERENCES public.system_modules(organization_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.system_health_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  check_id TEXT NOT NULL,
  check_category TEXT NOT NULL CHECK (check_category IN ('API', 'DATABASE', 'AUTH', 'STORAGE', 'DEPLOYMENT', 'BACKUP', 'MONITORING')),
  check_name TEXT NOT NULL,
  check_status TEXT NOT NULL CHECK (check_status IN ('PASS', 'FAIL', 'NOT_TESTED', 'DEGRADED')),
  expected_result TEXT NOT NULL,
  actual_result TEXT NOT NULL,
  environment TEXT NOT NULL,
  latency_ms INTEGER CHECK (latency_ms IS NULL OR latency_ms >= 0),
  error_message TEXT,
  evidence_reference TEXT,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.module_registry_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  module_id UUID,
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id UUID,
  previous_value JSONB,
  new_value JSONB,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (organization_id, module_id)
    REFERENCES public.system_modules(organization_id, id) ON DELETE SET NULL (module_id)
);

CREATE INDEX IF NOT EXISTS idx_system_modules_org_priority
  ON public.system_modules (organization_id, priority, module_code);
CREATE INDEX IF NOT EXISTS idx_module_components_module
  ON public.module_components (organization_id, module_id, component_type);
CREATE INDEX IF NOT EXISTS idx_module_dependencies_source
  ON public.module_dependencies (organization_id, module_id);
CREATE INDEX IF NOT EXISTS idx_module_dependencies_target
  ON public.module_dependencies (organization_id, depends_on_module_id);
CREATE INDEX IF NOT EXISTS idx_module_verifications_latest
  ON public.module_verifications (organization_id, module_id, executed_at DESC);
CREATE INDEX IF NOT EXISTS idx_verification_evidence_verification
  ON public.verification_evidence (organization_id, verification_id);
CREATE INDEX IF NOT EXISTS idx_module_discovery_run
  ON public.module_discovery_results (organization_id, discovery_run_id, discovered_at DESC);
CREATE INDEX IF NOT EXISTS idx_module_test_runs_latest
  ON public.module_test_runs (organization_id, module_id, executed_at DESC);
CREATE INDEX IF NOT EXISTS idx_module_issues_open
  ON public.module_issues (organization_id, status, severity);
CREATE INDEX IF NOT EXISTS idx_module_change_events_latest
  ON public.module_change_events (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_readiness_snapshots_latest
  ON public.module_readiness_snapshots (organization_id, module_id, calculated_at DESC);
CREATE INDEX IF NOT EXISTS idx_system_health_checks_latest
  ON public.system_health_checks (organization_id, check_category, executed_at DESC);
CREATE INDEX IF NOT EXISTS idx_module_registry_audit_logs_latest
  ON public.module_registry_audit_logs (organization_id, created_at DESC);

ALTER TABLE public.system_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.module_components ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.module_dependencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.module_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verification_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.module_discovery_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.module_test_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.module_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.module_change_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.module_readiness_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_health_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.module_registry_audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY system_modules_select ON public.system_modules
  FOR SELECT TO authenticated
  USING (app_private.has_org_permission(organization_id, 'org:read'));
CREATE POLICY system_modules_insert ON public.system_modules
  FOR INSERT TO authenticated
  WITH CHECK (
    app_private.has_org_permission(organization_id, 'org:manage')
    AND created_by = auth.uid()
  );
CREATE POLICY system_modules_update ON public.system_modules
  FOR UPDATE TO authenticated
  USING (app_private.has_org_permission(organization_id, 'org:manage'))
  WITH CHECK (app_private.has_org_permission(organization_id, 'org:manage'));

CREATE POLICY module_components_select ON public.module_components
  FOR SELECT TO authenticated
  USING (app_private.has_org_permission(organization_id, 'org:read'));
CREATE POLICY module_components_manage ON public.module_components
  FOR ALL TO authenticated
  USING (app_private.has_org_permission(organization_id, 'org:manage'))
  WITH CHECK (app_private.has_org_permission(organization_id, 'org:manage'));

CREATE POLICY module_dependencies_select ON public.module_dependencies
  FOR SELECT TO authenticated
  USING (app_private.has_org_permission(organization_id, 'org:read'));
CREATE POLICY module_dependencies_manage ON public.module_dependencies
  FOR ALL TO authenticated
  USING (app_private.has_org_permission(organization_id, 'org:manage'))
  WITH CHECK (app_private.has_org_permission(organization_id, 'org:manage'));

CREATE POLICY module_verifications_select ON public.module_verifications
  FOR SELECT TO authenticated
  USING (app_private.has_org_permission(organization_id, 'audit:read'));
CREATE POLICY verification_evidence_select ON public.verification_evidence
  FOR SELECT TO authenticated
  USING (app_private.has_org_permission(organization_id, 'audit:read'));
CREATE POLICY module_discovery_results_select ON public.module_discovery_results
  FOR SELECT TO authenticated
  USING (app_private.has_org_permission(organization_id, 'audit:read'));
CREATE POLICY module_test_runs_select ON public.module_test_runs
  FOR SELECT TO authenticated
  USING (app_private.has_org_permission(organization_id, 'audit:read'));

CREATE POLICY module_issues_select ON public.module_issues
  FOR SELECT TO authenticated
  USING (app_private.has_org_permission(organization_id, 'audit:read'));
CREATE POLICY module_issues_manage ON public.module_issues
  FOR ALL TO authenticated
  USING (app_private.has_org_permission(organization_id, 'org:manage'))
  WITH CHECK (app_private.has_org_permission(organization_id, 'org:manage'));

CREATE POLICY module_change_events_select ON public.module_change_events
  FOR SELECT TO authenticated
  USING (app_private.has_org_permission(organization_id, 'audit:read'));
CREATE POLICY module_readiness_snapshots_select ON public.module_readiness_snapshots
  FOR SELECT TO authenticated
  USING (app_private.has_org_permission(organization_id, 'audit:read'));
CREATE POLICY system_health_checks_select ON public.system_health_checks
  FOR SELECT TO authenticated
  USING (app_private.has_org_permission(organization_id, 'audit:read'));
CREATE POLICY module_registry_audit_logs_select ON public.module_registry_audit_logs
  FOR SELECT TO authenticated
  USING (app_private.has_org_permission(organization_id, 'audit:read'));

CREATE OR REPLACE FUNCTION public.sync_system_module_registry(
  p_organization_id UUID,
  p_modules JSONB
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, app_private, pg_temp
AS $$
DECLARE
  affected_rows INTEGER;
BEGIN
  IF auth.uid() IS NULL OR NOT app_private.has_org_permission(p_organization_id, 'org:manage') THEN
    RAISE EXCEPTION 'Organization management permission is required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_modules IS NULL OR jsonb_typeof(p_modules) <> 'array' THEN
    RAISE EXCEPTION 'Module registry payload must be an array of at most 100 records.'
      USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_modules) > 100 THEN
    RAISE EXCEPTION 'Module registry payload must be an array of at most 100 records.'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_modules) AS module_input(
      module_code TEXT,
      module_name TEXT,
      category TEXT,
      priority TEXT
    )
    WHERE module_input.module_code IS NULL
      OR module_input.module_code !~ '^[a-z][a-z0-9-]{1,79}$'
      OR module_input.module_name IS NULL
      OR length(trim(module_input.module_name)) NOT BETWEEN 2 AND 160
      OR module_input.category IS NULL
      OR length(trim(module_input.category)) NOT BETWEEN 2 AND 80
      OR module_input.priority IS NULL
      OR module_input.priority NOT IN ('P0', 'P1', 'P2', 'P3')
  ) THEN
    RAISE EXCEPTION 'One or more module registry records are invalid.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.system_modules (
    organization_id,
    module_code,
    module_name,
    category,
    description,
    business_owner,
    technical_owner,
    priority,
    development_phase,
    frontend_route,
    backend_api_references,
    database_references,
    required_permissions,
    test_references,
    documentation_references,
    created_by
  )
  SELECT
    p_organization_id,
    module_input.module_code,
    module_input.module_name,
    module_input.category,
    COALESCE(module_input.description, ''),
    COALESCE(module_input.business_owner, 'Belum ditetapkan'),
    COALESCE(module_input.technical_owner, 'Belum ditetapkan'),
    COALESCE(module_input.priority, 'P2'),
    COALESCE(module_input.development_phase, 'Unspecified'),
    module_input.frontend_route,
    COALESCE(module_input.backend_api_references, '{}'),
    COALESCE(module_input.database_references, '{}'),
    COALESCE(module_input.required_permissions, '{}'),
    COALESCE(module_input.test_references, '{}'),
    COALESCE(module_input.documentation_references, '{}'),
    auth.uid()
  FROM jsonb_to_recordset(p_modules) AS module_input(
    module_code TEXT,
    module_name TEXT,
    category TEXT,
    description TEXT,
    business_owner TEXT,
    technical_owner TEXT,
    priority TEXT,
    development_phase TEXT,
    frontend_route TEXT,
    backend_api_references TEXT[],
    database_references TEXT[],
    required_permissions TEXT[],
    test_references TEXT[],
    documentation_references TEXT[]
  )
  ON CONFLICT (organization_id, module_code) DO UPDATE SET
    module_name = EXCLUDED.module_name,
    category = EXCLUDED.category,
    description = EXCLUDED.description,
    business_owner = EXCLUDED.business_owner,
    technical_owner = EXCLUDED.technical_owner,
    priority = EXCLUDED.priority,
    development_phase = EXCLUDED.development_phase,
    frontend_route = EXCLUDED.frontend_route,
    backend_api_references = EXCLUDED.backend_api_references,
    database_references = EXCLUDED.database_references,
    required_permissions = EXCLUDED.required_permissions,
    test_references = EXCLUDED.test_references,
    documentation_references = EXCLUDED.documentation_references,
    updated_at = NOW();

  GET DIAGNOSTICS affected_rows = ROW_COUNT;
  RETURN affected_rows;
END;
$$;

CREATE OR REPLACE FUNCTION app_private.log_module_registry_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app_private, public, pg_temp
AS $$
DECLARE
  previous_value JSONB;
  new_value JSONB;
  row_value JSONB;
  target_organization_id UUID;
  target_module_id UUID;
  target_resource_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    previous_value := to_jsonb(OLD);
    row_value := previous_value;
  ELSE
    new_value := to_jsonb(NEW);
    row_value := new_value;
  END IF;

  target_organization_id := (row_value ->> 'organization_id')::UUID;
  target_resource_id := (row_value ->> 'id')::UUID;
  target_module_id := COALESCE(
    NULLIF(row_value ->> 'module_id', '')::UUID,
    CASE WHEN TG_TABLE_NAME = 'system_modules' THEN target_resource_id ELSE NULL END
  );

  INSERT INTO public.module_registry_audit_logs (
    organization_id,
    module_id,
    actor_id,
    action,
    resource_type,
    resource_id,
    previous_value,
    new_value
  ) VALUES (
    target_organization_id,
    target_module_id,
    auth.uid(),
    TG_OP,
    TG_TABLE_NAME,
    target_resource_id,
    previous_value,
    new_value
  );
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_system_module_registry(UUID, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_system_module_registry(UUID, JSONB) TO authenticated;
REVOKE ALL ON FUNCTION app_private.log_module_registry_change() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_system_modules_updated_at
  BEFORE UPDATE ON public.system_modules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_module_components_updated_at
  BEFORE UPDATE ON public.module_components
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_module_issues_updated_at
  BEFORE UPDATE ON public.module_issues
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_module_verifications_immutable
  BEFORE UPDATE OR DELETE ON public.module_verifications
  FOR EACH ROW EXECUTE FUNCTION app_private.prevent_append_only_mutation();
CREATE TRIGGER trg_verification_evidence_immutable
  BEFORE UPDATE OR DELETE ON public.verification_evidence
  FOR EACH ROW EXECUTE FUNCTION app_private.prevent_append_only_mutation();
CREATE TRIGGER trg_module_discovery_immutable
  BEFORE UPDATE OR DELETE ON public.module_discovery_results
  FOR EACH ROW EXECUTE FUNCTION app_private.prevent_append_only_mutation();
CREATE TRIGGER trg_module_test_runs_immutable
  BEFORE UPDATE OR DELETE ON public.module_test_runs
  FOR EACH ROW EXECUTE FUNCTION app_private.prevent_append_only_mutation();
CREATE TRIGGER trg_module_change_events_immutable
  BEFORE UPDATE OR DELETE ON public.module_change_events
  FOR EACH ROW EXECUTE FUNCTION app_private.prevent_append_only_mutation();
CREATE TRIGGER trg_readiness_snapshots_immutable
  BEFORE UPDATE OR DELETE ON public.module_readiness_snapshots
  FOR EACH ROW EXECUTE FUNCTION app_private.prevent_append_only_mutation();
CREATE TRIGGER trg_system_health_checks_immutable
  BEFORE UPDATE OR DELETE ON public.system_health_checks
  FOR EACH ROW EXECUTE FUNCTION app_private.prevent_append_only_mutation();
CREATE TRIGGER trg_module_registry_audit_immutable
  BEFORE UPDATE OR DELETE ON public.module_registry_audit_logs
  FOR EACH ROW EXECUTE FUNCTION app_private.prevent_append_only_mutation();
CREATE TRIGGER trg_system_modules_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.system_modules
  FOR EACH ROW EXECUTE FUNCTION app_private.log_module_registry_change();
CREATE TRIGGER trg_module_components_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.module_components
  FOR EACH ROW EXECUTE FUNCTION app_private.log_module_registry_change();
CREATE TRIGGER trg_module_dependencies_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.module_dependencies
  FOR EACH ROW EXECUTE FUNCTION app_private.log_module_registry_change();
CREATE TRIGGER trg_module_issues_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.module_issues
  FOR EACH ROW EXECUTE FUNCTION app_private.log_module_registry_change();

REVOKE ALL ON public.system_modules, public.module_components, public.module_dependencies,
  public.module_verifications, public.verification_evidence, public.module_discovery_results,
  public.module_test_runs, public.module_issues, public.module_change_events,
  public.module_readiness_snapshots, public.system_health_checks, public.module_registry_audit_logs
FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.system_modules TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.module_components, public.module_dependencies,
  public.module_issues TO authenticated;
GRANT SELECT ON public.module_verifications, public.verification_evidence,
  public.module_discovery_results, public.module_test_runs, public.module_change_events,
  public.module_readiness_snapshots, public.system_health_checks, public.module_registry_audit_logs
TO authenticated;
GRANT SELECT, INSERT ON public.module_verifications, public.verification_evidence,
  public.module_discovery_results, public.module_test_runs, public.module_change_events,
  public.module_readiness_snapshots, public.system_health_checks, public.module_registry_audit_logs
TO service_role;
