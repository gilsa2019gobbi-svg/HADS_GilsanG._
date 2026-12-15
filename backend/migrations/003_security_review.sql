-- Candidate hardening: review dependencies and test with the actual backend role.
-- Do not execute in production without explicit migration approval.
BEGIN;
ALTER FUNCTION public.intervalo_agendamento(timestamptz,integer) SET search_path=pg_catalog;
DO $$
DECLARE role_name text;
BEGIN
 IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
  EXECUTE 'REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC';
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
   IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=role_name) THEN
    EXECUTE format('REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM %I',role_name);
   END IF;
  END LOOP;
 END IF;
END $$;
COMMIT;
-- btree_gist remains in public to preserve existing exclusion dependencies.
-- Assess relocation independently; no changes to existing table grants here.
