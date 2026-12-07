ALTER TABLE public.b2b_orders
  ADD COLUMN IF NOT EXISTS credit_days integer;

ALTER TABLE public.b2b_clients
  ALTER COLUMN payment_terms_days SET DEFAULT 14;
