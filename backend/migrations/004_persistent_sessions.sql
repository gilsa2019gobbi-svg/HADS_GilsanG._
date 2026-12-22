-- Executar após 002_v11.sql e antes de publicar o backend.
BEGIN;
ALTER TABLE public.usuarios ADD COLUMN IF NOT EXISTS bloqueado boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS public.sessoes_login (
 token_hash text PRIMARY KEY CHECK (token_hash ~ '^[a-f0-9]{64}$'),
 usuario_id bigint NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
 sessao_versao integer NOT NULL,
 ultimo_uso timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS sessoes_login_usuario_idx ON public.sessoes_login(usuario_id);
CREATE INDEX IF NOT EXISTS sessoes_login_ultimo_uso_idx ON public.sessoes_login(ultimo_uso);
ALTER TABLE public.sessoes_login ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sessoes_login FROM PUBLIC;
DO $$
DECLARE role_name text;
BEGIN
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=role_name) THEN
   EXECUTE format('REVOKE ALL ON public.sessoes_login FROM %I',role_name);
  END IF;
 END LOOP;
END $$;
-- Invalidar credenciais antigas quando a senha, a função ou o bloqueio mudarem.
CREATE OR REPLACE FUNCTION public.invalidar_sessoes_login() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
 IF NEW.senha_hash IS DISTINCT FROM OLD.senha_hash OR NEW.perfil IS DISTINCT FROM OLD.perfil
    OR NEW.bloqueado IS DISTINCT FROM OLD.bloqueado THEN
   NEW.sessao_versao := GREATEST(NEW.sessao_versao, OLD.sessao_versao + 1);
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.invalidar_sessoes_login() FROM PUBLIC;
DROP TRIGGER IF EXISTS usuarios_invalidar_sessoes_login ON public.usuarios;
CREATE TRIGGER usuarios_invalidar_sessoes_login BEFORE UPDATE ON public.usuarios
FOR EACH ROW EXECUTE FUNCTION public.invalidar_sessoes_login();
COMMIT;
