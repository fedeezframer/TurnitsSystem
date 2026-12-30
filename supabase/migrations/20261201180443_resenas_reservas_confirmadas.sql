BEGIN;

ALTER TABLE public.resenas
  ALTER COLUMN consumidor_id DROP NOT NULL,
  ADD COLUMN reserva_resena_id uuid UNIQUE,
  ADD CONSTRAINT resenas_autor_o_reserva CHECK (consumidor_id IS NOT NULL OR reserva_resena_id IS NOT NULL);

COMMIT;
