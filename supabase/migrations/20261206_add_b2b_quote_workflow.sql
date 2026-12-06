ALTER TABLE public.b2b_orders
  DROP CONSTRAINT IF EXISTS b2b_orders_delivery_status_check;

ALTER TABLE public.b2b_orders
  ADD CONSTRAINT b2b_orders_delivery_status_check
  CHECK (delivery_status = ANY (ARRAY[
    'POR_COTIZAR'::text,
    'COTIZADO'::text,
    'RECIBIDO'::text,
    'PREPARANDO'::text,
    'EN_RUTA'::text,
    'ENTREGADO'::text,
    'CANCELADO'::text
  ]));

ALTER TABLE public.b2b_orders
  ADD COLUMN IF NOT EXISTS quoted_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS client_approved_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS client_rejected_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS quote_notes text NULL;
