# Barbearia Bilhalva • Agenda, pacotes e caixa

## Implantação

A referência do código anterior é `backup/pre-automacao-dbd5f61` (dbd5f618173fa78f53998becdbf058fa1405c3a3). Antes da atualização de 23/12/2026 a cópia lógica privada `backup_bilhalva_dbd5f61` guardou as 11 tabelas afetadas ou relacionadas, com verificação das linhas. Essa cópia no mesmo banco serve para recuperação seletiva. Um desastre que elimine o projeto exigiria também um backup externo do provedor.

1. Confira a cópia e os acessos ao esquema. Use o proprietário das tabelas. A API precisa de acesso ao esquema privado bilhalva. Não o exponha ao PostgREST.
2. Execute `bilhalva-13.sql` uma única vez em transação, com tempo de espera de bloqueio curto. Se houver erro, reverta a transação inteira.
3. Publique a versão do servidor e do painel juntas. O processo aplica a regra de fim do serviço na inicialização e a cada 30 segundos. O primeiro processamento inclui os horários antigos ainda em aberto.
4. Confira os registros do servidor para a consulta mensal e a automação. Execute `ativar-agenda.sql` no Supabase para cobrir períodos de suspensão do serviço web. Confira o resultado na consulta abaixo.

```sql
SELECT d.start_time,d.status FROM cron.job_run_details d
JOIN cron.job j ON j.jobid=d.jobid WHERE j.jobname='bilhalva-finalizar'
ORDER BY d.start_time DESC LIMIT 5;
SELECT count(*) AS atrasados FROM public.agendamentos WHERE status='agendado'
AND data_hora+duracao_minutos*interval '1 minute'<=now();
SELECT agendamento_id,count(*) FROM bilhalva.consumos GROUP BY 1 HAVING count(*)>1;
```

## Operação

Datas em Brasília. Na conclusão o sistema considera os pacotes do cliente válidos no início do serviço, compatíveis e com saldo, por ordem de vencimento. A falta ou correção para cancelado devolve um crédito consumido. O estorno manual mantém o atendimento como avulso. As correções ficam em `bilhalva.historico` e o extrato em `public.movimentos_pacote`.

O caixa registra pagamentos integrais confirmados pelo administrador no momento da confirmação. A venda de pacote entra somente no caixa. A produção considera a parcela por crédito com ajuste dos centavos. Uma falta posterior preserva um pagamento real. Se necessário, anule o lançamento no menu da agenda ou do pacote. Anular o registro no painel não transfere dinheiro. Os lançamentos anulados permanecem auditáveis. O sistema não deduz recebimentos históricos. Registros sem preço salvo usam a tabela atual com aviso. Serviços com “corte” no nome contam como um corte. A previsão usa os preços de tabela das reservas ainda sem crédito aplicado.

## Reversão sem perda de histórico

1. Suspenda temporariamente o serviço web no Render para interromper o processo de conclusão e gravações. Pause somente o job desta versão, se instalado, com `SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname='bilhalva-finalizar';`.
2. Antes da reversão, capture uma nova cópia privada dos dados atuais, incluindo bilhalva.historico, bilhalva.recebimentos e movimentos_pacote. Compare as alterações pelo ID. Nunca substitua as tabelas ativas pelas cópias antigas. O banco anterior não conhecia faltas, novos ciclos nem pagamentos.
3. Restaure o deploy do Render `dep-dcm2jg942hec739nk270` ou faça um commit de reversão usando o código de backup. Preserve o esquema aditivo, os pagamentos, os ciclos e os históricos. Desabilite na versão antiga as rotas de conclusão e estorno manual até reconciliar os dados. Se a falha for só de interface, prefira reverter apenas os arquivos afetados.
4. Revise os IDs desta consulta antes de qualquer correção. Sob uma transação com `SELECT pg_advisory_xact_lock(110027);`, corrija apenas registros identificados, registrando compensações e respeitando novas alterações. Não reenvie avisos já enviados. Cancele a transação se houver divergência.
5. Confira permissões, totais por status, saldos e caixa, valide o serviço e retome o tráfego. Para reativar esta versão, preserve a migração existente e reagende apenas o job.

```sql
SELECT a.id,b.status AS antes,a.status AS atual
FROM public.agendamentos a JOIN backup_bilhalva_dbd5f61.agendamentos b USING(id)
WHERE a.status IS DISTINCT FROM b.status;
```
