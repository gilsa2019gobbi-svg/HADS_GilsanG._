BEGIN;
-- Preserve existing team subscriptions. Customer notifications always start disabled.
ALTER TABLE public.push_dispositivos
 ADD COLUMN cliente_novos boolean NOT NULL DEFAULT false,
 ADD COLUMN cliente_cancelamentos boolean NOT NULL DEFAULT false,
 ADD COLUMN cliente_lembretes boolean NOT NULL DEFAULT false;
COMMIT;
