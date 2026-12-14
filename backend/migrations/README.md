# Migrações PostgreSQL — revisão antes de aplicar

O banco hospedado ainda não foi inspecionado. Não execute a migração de exemplo em produção automaticamente. Primeiro exporte o esquema atual (sem dados), revise tipos, restrições, extensões e políticas de acesso, e versione esse baseline.

## Verificação do agendamento

No banco de homologação, consulte:

```sql
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'agendamentos';

SELECT conname, contype, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conrelid = 'public.agendamentos'::regclass;
```

A aplicação espera SQLSTATE 23P01 para conflitos entre intervalos de um mesmo barbeiro. Se já existe uma restrição de exclusão que cobre os agendamentos ativos, preserve-a e registre-a no baseline; não duplique a restrição. A migração candidata nesta pasta pressupõe data_hora timestamptz, duracao_minutos integer, barbeiro_id integer ou bigint e status compatível com 'agendado'. Revise o tratamento de outros estados e conflitos existentes antes de executar.

Faça backup, teste em uma cópia isolada, incluindo duas requisições simultâneas para o mesmo horário, e valide cancelamento e intervalos adjacentes. A migração não substitui o esquema completo nem foi executada neste banco.
