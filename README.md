# MS Barbearia

Aplicação de agendamentos com frontend HTML/CSS/JavaScript e API Node.js/Express com PostgreSQL e Supabase Storage.

## Desenvolvimento

- Utilize Node.js 22 ou superior (verifique os requisitos das dependências).
- Execute `cd backend` e `npm ci`.
- Crie um arquivo `.env` local baseado em `.env.example`. Não faça commit de valores reais.
- Configure o banco de dados e Supabase Storage para um ambiente isolado. Consulte `backend/migrations/README.md` antes de qualquer alteração no banco.
- Execute `npm start` e acesse `http://localhost:3000` (ou a porta configurada).
- Execute `npm test` para os testes de regressão.

## Segurança e implantação

O servidor publica somente páginas HTML conhecidas e os diretórios de assets públicos. A política CSP das páginas está inicialmente em modo de relatório para evitar bloquear scripts inline existentes; revisar e aplicar uma política efetiva após a migração desses scripts. As rotas da API mantêm a política anterior.

O limitador de login usa memória do processo: 60 tentativas por IP e 10 por combinação IP/e-mail a cada 15 minutos. Reinícios e múltiplas instâncias exigem armazenamento compartilhado e proteção de borda. Só configure TRUST_PROXY_HOPS após verificar o caminho real das requisições e que o proxy confiável sobrescreve os cabeçalhos encaminhados.

Em produção, utilize HTTPS, NODE_ENV=production, chaves exclusivas por ambiente, backups e banco de homologação. Nunca versione arquivos .env.

## Checklist de homologação

- Acesso normal às páginas, CSS, JS, imagens, formulários e links.
- Arquivos internos não são servidos (backend, configuração, cópias).
- Login válido/inválido, proteção 429 e cabeçalhos de segurança.
- Clientes não acessam APIs administrativas nem cancelam agendamentos de terceiros.
- Horários não ficam desatualizados durante trocas rápidas de seleção.
- Duas requisições concorrentes para um mesmo intervalo: uma criação e uma resposta 409.
- Recuperação de senha, expiração e invalidação de sessões.

Os testes automatizados atuais são unitários/de regressão, não substituem a integração com o banco e a homologação.

## V1.1 — desenvolvimento em branch separada

Acesse /gestao-v11.html (link no painel administrativo e, para profissional vinculado, no histórico do cliente). A aba Agenda permite criar, cancelar e concluir atendimentos; Horários permite configurar expediente semanal, pausas e intervalo de reservas; Bloqueios permite folgas e feriados; Pacotes permite modelos editáveis, compras manuais, saldo e estorno; Acessos vincula uma conta comum a um barbeiro, com permissões de agendar e concluir. Administradores existentes mantêm acesso administrativo. A área Meus Agendamentos exibe os pacotes do cliente sob demanda.

Regras propostas: pacotes são adquiridos manualmente e congelam nome, preço, quantidade, serviço e vencimento; crédito é consumido somente ao concluir um atendimento, mediante seleção explícita de pacote; estorno é administrativo e não apaga histórico. Confirmar com o proprietário durante homologação. Bloqueios conflitantes são rejeitados e mudanças semanais preservam reservas existentes. A identidade visual e o CRUD de serviços e profissionais existentes são reaproveitados.

### Banco e execução
Consulte backend/migrations/README.md. O aplicativo V1.1 requer a migração 002 antes de acessar as novas rotas. Não aponte a branch de desenvolvimento para o banco de produção. Configure DATABASE_URL e chaves Supabase de homologação.

### Notificações
A fila tem confirmações, lembretes 24h antes e cancelamentos, com chave única, até três tentativas e Message-ID estável. A entrega SMTP fica DESABILITADA por padrão. Para teste isolado configure V11_NOTIFICATIONS_ENABLED=true e V11_NOTIFICATION_TEST_RECIPIENT com um endereço de teste (e SMTP_*). O proprietário também precisa ativar o recurso nas configurações. Não habilite destinatários reais antes de aprovação; SMTP não oferece garantia absoluta de entrega exatamente uma vez, e mensagens já em transmissão não podem ser revogadas. WhatsApp não foi implementado: requer provedor e autorização.

### Verificação
Execute node --test dentro de backend. Os testes atuais incluem simulação de rotas e navegador, sem conexão de produção. Teste integração com PostgreSQL real, dependências npm, navegador mobile, desempenho, upload de fotos, SMTP isolado, backup/restore e deploy preview antes da publicação. O Render publica automaticamente a main: não fazer merge sem aprovação.

### Limitações conhecidas
A proteção de login continua em memória de uma instância. A CSP de páginas está em relatório. A otimização real deve ser medida com rede/navegador. Não há integração Pix, cobrança recorrente ou WhatsApp. A branch não foi implantada; migrações e teste de integração ainda precisam de homologação.

Novos agendamentos armazenam preço e duração do serviço no momento da reserva. Nos antigos, o preço real não foi registrado; a API indica quando o valor histórico não está confirmado.
