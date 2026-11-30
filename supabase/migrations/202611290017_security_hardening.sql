ALTER FUNCTION public.set_updated_at()
  SET search_path = public, pg_temp;

ALTER FUNCTION app_private.prevent_append_only_mutation()
  SET search_path = app_private, public, pg_temp;

ALTER FUNCTION app_private.validate_transaction_integrity()
  SET search_path = app_private, public, pg_temp;

REVOKE ALL ON FUNCTION public.is_org_member(UUID) FROM anon;
REVOKE ALL ON FUNCTION public.has_org_permission(UUID, TEXT) FROM anon;
REVOKE ALL ON FUNCTION public.bootstrap_tenant_organization(TEXT, TEXT, CHAR, TEXT) FROM anon;
REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM anon;
