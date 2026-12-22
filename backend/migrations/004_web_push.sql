BEGIN;
CREATE TABLE public.push_dispositivos (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 usuario_id bigint NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
 sessao_versao integer NOT NULL,
 endpoint text NOT NULL UNIQUE CHECK(length(endpoint)<=2048),
 p256dh text NOT NULL, auth text NOT NULL,
 novos boolean NOT NULL DEFAULT true,
 cancelamentos boolean NOT NULL DEFAULT true,
 lembretes boolean NOT NULL DEFAULT true,
 teste_em timestamptz,
 criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_dispositivos_usuario_idx ON public.push_dispositivos(usuario_id);
CREATE TABLE public.push_fila (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 dispositivo_id bigint NOT NULL REFERENCES public.push_dispositivos(id) ON DELETE CASCADE,
 usuario_id bigint NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
 agendamento_id bigint NOT NULL REFERENCES public.agendamentos(id) ON DELETE CASCADE,
 tipo text NOT NULL CHECK(tipo IN ('novo','cancelamento','lembrete')),
 data_hora timestamptz NOT NULL,
 barbeiro_id bigint NOT NULL REFERENCES public.barbeiros(id),
 enviar_em timestamptz NOT NULL,
 estado text NOT NULL DEFAULT 'pendente' CHECK(estado IN ('pendente','processando','enviado','ignorado','falha')),
 tentativas integer NOT NULL DEFAULT 0,
 processamento_em timestamptz,
 UNIQUE(dispositivo_id,agendamento_id,tipo)
);
CREATE INDEX push_fila_pendente_idx ON public.push_fila(enviar_em) WHERE estado='pendente';
ALTER TABLE public.push_dispositivos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_fila ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_dispositivos, public.push_fila FROM PUBLIC, anon, authenticated;
COMMIT;
