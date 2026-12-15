# Banco de dados — MS Barbearia 1.1

## Ambientes e segurança

A auditoria confirmou 8 tabelas e a restrição existente agendamentos_sem_conflito (GiST, função intervalo_agendamento). Não criar uma restrição concorrente. A versão candidata antiga 001 foi retirada desta branch.

- baseline-v10.sql: reconstrução das 8 tabelas, 61 colunas, 25 restrições, índices e função de intervalo, a partir de metadados do Supabase. Para banco NOVO e vazio de desenvolvimento, não é um dump completo de Supabase. Não inclui dados, armazenamento, usuários do serviço, políticas/ACLs completas, sequences personalizadas ou funções gerenciadas.
- 002_v11.sql: migração aditiva para a estrutura atual confirmada. Preserva reservas e adiciona validação de duração, agenda, acessos, pacotes, fila e índices.
- 003_security_review.sql: candidata de segurança. Revisar função administrativa e privilégios antes de aplicar.

Para homologação, use instância/projeto separados, usuário de aplicação próprio, dados fictícios, backup verificável e credenciais exclusivas. Em um banco novo, execute baseline-v10.sql, depois 002_v11.sql, depois 003_security_review.sql após revisão. Em cópia de V1.0 existente, não execute o baseline; verifique diferenças e aplique somente as migrações incrementais. Não foram aplicadas migrações neste ambiente.

Conceda somente privilégios necessários ao usuário de conexão do backend, confirme ownership/RLS e acesso às sequences e mantenha anon/authenticated sem acesso direto a dados internos. O RLS não substitui a autorização do backend. Não mova btree_gist sem testar suas dependências.

## Critérios antes de publicar

1. Exportar esquema e backup real, testar restauração em banco isolado.
2. Executar migração em cópia fictícia; comparar contagens/estrutura e confirmar que não há perda.
3. Testar duas reservas simultâneas, bloqueio concorrente e intervalos adjacentes; preservar SQLSTATE 23P01.
4. Testar conta cliente, admin e barbeiro delegado, inclusive revogação.
5. Testar compra manual, congelamento de condições, consumo simultâneo, saldo e estorno.
6. Revisar plano de migração compatível com rollback de código. Não excluir novas tabelas após uso: backup e decisão explícita.

Execute o teste SQL com psql -v ON_ERROR_STOP=1 -f backend/test/v11-db-smoke.sql em banco descartável cujo nome começa com ms_v11_test. Ele faz rollback e ainda não foi executado. O teste verifica sobreposição, adjacência, duração, histórico e duplicação de movimento.
