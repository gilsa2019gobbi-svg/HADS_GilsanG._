-- CANDIDATA: revisar com o esquema real antes de aplicar.
-- Não aplicar automaticamente em produção.
BEGIN;
CREATE EXTENSION IF NOT EXISTS btree_gist;
SET LOCAL search_path = pg_catalog, public, extensions;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.agendamentos'::regclass AND contype = 'x'
    ) THEN
        RAISE EXCEPTION 'Já existe restrição de exclusão: revisar e versionar a existente';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'agendamentos'
          AND column_name = 'data_hora' AND data_type = 'timestamp with time zone'
    ) OR NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'agendamentos'
          AND column_name = 'duracao_minutos' AND data_type = 'integer'
    ) THEN
        RAISE EXCEPTION 'Tipos diferentes do esperado: revisar o esquema real';
    END IF;
END $$;

ALTER TABLE public.agendamentos
    ADD CONSTRAINT agendamento_duracao_ativa_valida
    CHECK (status IS DISTINCT FROM 'agendado' OR
           (barbeiro_id IS NOT NULL AND data_hora IS NOT NULL
            AND duracao_minutos IS NOT NULL AND duracao_minutos > 0));

ALTER TABLE public.agendamentos
    ADD CONSTRAINT agendamento_sem_sobreposicao_ativa
    EXCLUDE USING gist (
        barbeiro_id WITH =,
        tsrange(
            data_hora AT TIME ZONE 'UTC',
            (data_hora AT TIME ZONE 'UTC') + make_interval(mins => duracao_minutos),
            '[)'
        ) WITH &&
    ) WHERE (status = 'agendado');
COMMIT;
