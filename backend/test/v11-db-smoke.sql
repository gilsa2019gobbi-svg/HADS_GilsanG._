-- Isolated database only. The fixture transaction is always rolled back.
BEGIN;
DO $$
DECLARE uid bigint; bid bigint; sid bigint; aid bigint; pid bigint; pcid bigint; n integer;
BEGIN
 IF current_database() !~ '^ms_v11_test' THEN
  RAISE EXCEPTION 'Use an isolated database whose name begins ms_v11_test';
 END IF;
 INSERT INTO public.usuarios(nome,email,senha_hash,perfil) VALUES('Teste V1.1','fixture-v11@example.invalid','fixture-only','cliente') RETURNING id INTO uid;
 INSERT INTO public.barbeiros(nome) VALUES('Profissional de teste') RETURNING id INTO bid;
 INSERT INTO public.servicos(nome,preco,duracao_minutos) VALUES('Corte de teste',25,30) RETURNING id INTO sid;
 INSERT INTO public.agendamentos(usuario_id,barbeiro_id,servico_id,data_hora,duracao_minutos,preco_servico) VALUES(uid,bid,sid,'2099-01-05 09:00:00-03',30,25) RETURNING id INTO aid;
 BEGIN
  INSERT INTO public.agendamentos(usuario_id,barbeiro_id,servico_id,data_hora,duracao_minutos) VALUES(uid,bid,sid,'2099-01-05 09:15:00-03',30);
  RAISE EXCEPTION 'Expected exclusion violation';
 EXCEPTION WHEN exclusion_violation THEN NULL;
 END;
 INSERT INTO public.agendamentos(usuario_id,barbeiro_id,servico_id,data_hora,duracao_minutos) VALUES(uid,bid,sid,'2099-01-05 09:30:00-03',30);
 BEGIN
  INSERT INTO public.agendamentos(usuario_id,barbeiro_id,servico_id,data_hora,duracao_minutos) VALUES(uid,bid,sid,'2099-01-05 12:30:00-03',NULL);
  RAISE EXCEPTION 'Expected positive duration check';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 INSERT INTO public.pacotes(nome,quantidade,preco,servico_id) VALUES('Quatro cortes',4,100,sid) RETURNING id INTO pid;
 INSERT INTO public.pacotes_clientes(pacote_id,usuario_id,nome,quantidade,preco,servico_id,chave)
 VALUES(pid,uid,'Quatro cortes',4,100,sid,'c7a36c54-61c9-4e76-b958-af7f7d8ad7f3') RETURNING id INTO pcid;
 INSERT INTO public.movimentos_pacote(pacote_cliente_id,agendamento_id,operador_id,tipo) VALUES(pcid,aid,uid,'consumo');
 BEGIN
  INSERT INTO public.movimentos_pacote(pacote_cliente_id,agendamento_id,operador_id,tipo) VALUES(pcid,aid,uid,'consumo');
  RAISE EXCEPTION 'Expected duplicate rejection';
 EXCEPTION WHEN unique_violation THEN NULL;
 END;
 UPDATE public.pacotes SET quantidade=5,preco=120 WHERE id=pid;
 SELECT quantidade INTO n FROM public.pacotes_clientes WHERE id=pcid;
 IF n<>4 THEN RAISE EXCEPTION 'Package snapshot changed'; END IF;
 INSERT INTO public.movimentos_pacote(pacote_cliente_id,agendamento_id,operador_id,tipo) VALUES(pcid,aid,uid,'estorno');
 SELECT sum(CASE tipo WHEN 'consumo' THEN 1 ELSE -1 END) INTO n FROM public.movimentos_pacote WHERE pacote_cliente_id=pcid;
 IF n<>0 THEN RAISE EXCEPTION 'Package balance incorrect'; END IF;
 RAISE NOTICE 'V1.1 DB smoke checks passed';
END $$;
ROLLBACK;
