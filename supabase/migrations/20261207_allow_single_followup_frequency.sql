-- Permitir frequency_days = 0 para seguimientos únicos (sin periodicidad)
ALTER TABLE public.b2b_client_followups
  DROP CONSTRAINT IF EXISTS b2b_client_followups_frequency_days_check;

ALTER TABLE public.b2b_client_followups
  ADD CONSTRAINT b2b_client_followups_frequency_days_check
  CHECK (frequency_days >= 0 AND frequency_days <= 180);
