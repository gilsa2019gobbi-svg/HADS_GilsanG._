-- Executar após a migração e a validação do deploy no Supabase.
CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.schedule('bilhalva-finalizar','* * * * *','SELECT bilhalva.finalizar()');
