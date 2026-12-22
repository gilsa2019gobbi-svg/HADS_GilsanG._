# Sessões persistentes — Bilhalva
- Cliente: 60 dias consecutivos sem requisição autenticada; admin/equipe com acesso de gestão: 30 dias.
- Cada requisição autenticada válida renova a expiração do JWT e do cookie. Nenhuma senha é armazenada no aparelho pelo sistema. Cookies HttpOnly/SameSite=Lax, Secure em produção.
- Sair remove a sessão daquele dispositivo; senha, perfil ou bloqueio invalidam a versão anterior. As sessões antigas (sem sid) exigirão novo login uma vez.
- Prazo longo é uma decisão de usabilidade; não há confirmação adicional para ações administrativas sensíveis nesta alteração nem limite absoluto independente da atividade. Avaliar essas proteções antes de produção.
- O campo bloqueado permite revogação no banco; este trabalho não adiciona uma interface administrativa de bloqueio.
- A migração 004_persistent_sessions.sql deve ser aplicada em homologação primeiro, após 002_v11.sql. Confirmar que a conta de conexão do backend tem acesso à tabela com RLS; não conceder acesso público. Aplicar em produção apenas após homologação e backup, antes de publicar o backend.
- Testar em banco real: login, /api/me, expiração editando ultimo_uso em sessão de teste, renovação, logout com token capturado, troca de senha, bloqueio/desbloqueio e permissão de equipe. Não modificar sessões reais no teste.
- Limpeza periódica: remover sessões com ultimo_uso anterior a 60 dias ou versão inválida por tarefa de manutenção, para não acumular registros.
