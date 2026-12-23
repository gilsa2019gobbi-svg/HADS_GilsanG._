-- Aplicar uma vez, em uma transação, com o usuário do servidor.
SELECT pg_advisory_xact_lock(110027);
CREATE SCHEMA bilhalva;
REVOKE ALL ON SCHEMA bilhalva FROM PUBLIC;
ALTER TABLE public.configuracoes_barbearia ADD COLUMN whatsapp text CHECK (whatsapp ~ '^55[1-9][0-9]{9,10}$');
ALTER TABLE public.agendamentos DROP CONSTRAINT agendamentos_status_check,
 ADD CONSTRAINT agendamentos_status_check CHECK(status IN ('agendado','concluido','cancelado','falta'));
ALTER TABLE public.push_fila DROP CONSTRAINT push_fila_tipo_check,
 ADD CONSTRAINT push_fila_tipo_check CHECK(tipo IN ('novo','cancelamento','lembrete','reagendamento','vaga_lista'));
-- Apenas operações do sistema podem ser gravadas sem operador pela aplicação.
ALTER TABLE public.movimentos_pacote ADD COLUMN ciclo int NOT NULL DEFAULT 1 CHECK(ciclo>0),
 ALTER COLUMN operador_id DROP NOT NULL,
 DROP CONSTRAINT movimentos_pacote_agendamento_id_tipo_key,
 ADD CONSTRAINT movimento_unico_por_ciclo UNIQUE(agendamento_id,ciclo,tipo);
CREATE INDEX bilhalva_fim_pendente ON public.agendamentos(data_hora) WHERE status='agendado';
CREATE INDEX bilhalva_saldo ON public.movimentos_pacote(pacote_cliente_id,id) WHERE tipo='consumo';
CREATE VIEW bilhalva.consumos AS
 SELECT m.*, row_number() OVER(PARTITION BY m.pacote_cliente_id ORDER BY m.id) AS ordem FROM public.movimentos_pacote m WHERE m.tipo='consumo'
 AND NOT EXISTS(SELECT FROM public.movimentos_pacote e WHERE e.agendamento_id=m.agendamento_id
 AND e.ciclo=m.ciclo AND e.tipo='estorno');

CREATE TABLE bilhalva.historico(
 id bigserial PRIMARY KEY, agendamento_id bigint NOT NULL REFERENCES public.agendamentos,
 anterior text NOT NULL, novo text NOT NULL, operador_id bigint REFERENCES public.usuarios,
 criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE bilhalva.recebimentos(
 id bigserial PRIMARY KEY, agendamento_id bigint REFERENCES public.agendamentos,
 pacote_cliente_id bigint REFERENCES public.pacotes_clientes,
 valor numeric(14,2) NOT NULL CHECK(valor>0), recebido_em timestamptz NOT NULL DEFAULT now(),
 operador_id bigint NOT NULL REFERENCES public.usuarios,
 anulado_em timestamptz, anulado_por bigint REFERENCES public.usuarios,
 CHECK(num_nonnulls(agendamento_id,pacote_cliente_id)=1),
 CHECK((anulado_por IS NULL)=(anulado_em IS NULL))
);
CREATE UNIQUE INDEX pagamento_avulso ON bilhalva.recebimentos(agendamento_id) WHERE anulado_em IS NULL;
CREATE UNIQUE INDEX pagamento_pacote ON bilhalva.recebimentos(pacote_cliente_id) WHERE anulado_em IS NULL;
CREATE INDEX recebimentos_data ON bilhalva.recebimentos(recebido_em) WHERE anulado_em IS NULL;

CREATE FUNCTION bilhalva.registrar(p_id bigint, destino text, operador bigint)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,public AS $fn$
DECLARE
 a public.agendamentos%ROWTYPE;
 pacote bigint;
BEGIN
 PERFORM pg_advisory_xact_lock(110027);
 SELECT * INTO a FROM public.agendamentos WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR a.status=destino OR a.status='cancelado' OR
    destino NOT IN ('concluido','falta','cancelado') OR a.data_hora>now() OR
    (destino='concluido' AND a.data_hora+a.duracao_minutos*interval '1 minute'>now()) OR
    (operador IS NULL AND (a.status<>'agendado' OR destino<>'concluido')) THEN
    RETURN false;
 END IF;
 IF destino='concluido' THEN
    -- Elegibilidade no início do serviço, mesmo se o processamento ocorrer mais tarde.
    SELECT p.id INTO pacote FROM public.pacotes_clientes p
    WHERE p.usuario_id=a.usuario_id AND p.adquirido_em<=a.data_hora
      AND (p.expira_em IS NULL OR p.expira_em>a.data_hora)
      AND (p.servico_id IS NULL OR p.servico_id=a.servico_id)
      AND p.quantidade>(SELECT count(*) FROM bilhalva.consumos m WHERE m.pacote_cliente_id=p.id)
      AND NOT EXISTS(SELECT FROM bilhalva.recebimentos r WHERE r.agendamento_id=a.id AND r.anulado_em IS NULL)
      AND NOT EXISTS(SELECT FROM bilhalva.consumos m WHERE m.agendamento_id=a.id)
    ORDER BY p.expira_em NULLS LAST,p.servico_id NULLS LAST,p.adquirido_em,p.id LIMIT 1 FOR UPDATE;
    IF pacote IS NOT NULL THEN
       INSERT INTO public.movimentos_pacote(pacote_cliente_id,agendamento_id,operador_id,tipo,ciclo)
       SELECT pacote,a.id,operador,'consumo',coalesce(max(ciclo),0)+1 FROM public.movimentos_pacote WHERE agendamento_id=a.id;
    END IF;
 ELSE
    INSERT INTO public.movimentos_pacote(pacote_cliente_id,agendamento_id,operador_id,tipo,ciclo)
    SELECT pacote_cliente_id,a.id,operador,'estorno',ciclo FROM bilhalva.consumos WHERE agendamento_id=a.id;
 END IF;
 UPDATE public.agendamentos SET status=destino WHERE id=a.id;
 INSERT INTO bilhalva.historico(agendamento_id,anterior,novo,operador_id) VALUES(a.id,a.status,destino,operador);
 UPDATE public.notificacoes SET estado='cancelado' WHERE agendamento_id=a.id AND estado='pendente' AND tipo IN ('confirmacao','lembrete');
 UPDATE public.push_fila SET estado='ignorado' WHERE agendamento_id=a.id AND estado='pendente' AND tipo IN ('novo','reagendamento','lembrete');
 RETURN true;
END $fn$;

CREATE FUNCTION bilhalva.finalizar() RETURNS int LANGUAGE plpgsql SET search_path=pg_catalog,public AS $fn$
DECLARE
 ag bigint;
 total int:=0;
BEGIN
 IF NOT pg_try_advisory_xact_lock(110027) THEN RETURN 0; END IF;
 FOR ag IN SELECT id FROM public.agendamentos WHERE status='agendado'
   AND data_hora<=now() AND data_hora+duracao_minutos*interval '1 minute'<=now()
   ORDER BY data_hora+duracao_minutos*interval '1 minute',id LIMIT 500 FOR UPDATE
 LOOP
    IF bilhalva.registrar(ag,'concluido',NULL) THEN total:=total+1; END IF;
 END LOOP;
 RETURN total;
END $fn$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA bilhalva FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA bilhalva FROM PUBLIC;
