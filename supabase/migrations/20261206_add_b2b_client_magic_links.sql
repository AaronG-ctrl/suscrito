ALTER TABLE public.b2b_clients
  ADD COLUMN IF NOT EXISTS access_token text;

ALTER TABLE public.b2b_clients
  ALTER COLUMN access_token SET DEFAULT encode(gen_random_bytes(16), 'hex');

UPDATE public.b2b_clients
SET access_token = encode(gen_random_bytes(16), 'hex')
WHERE access_token IS NULL OR length(trim(access_token)) = 0;

CREATE UNIQUE INDEX IF NOT EXISTS b2b_clients_access_token_idx
  ON public.b2b_clients (access_token)
  WHERE access_token IS NOT NULL;
