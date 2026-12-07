ALTER TABLE public.b2b_orders
  ADD COLUMN IF NOT EXISTS scheduled_delivery_date date;

CREATE INDEX IF NOT EXISTS b2b_orders_scheduled_delivery_idx
  ON public.b2b_orders (supplier_id, scheduled_delivery_date)
  WHERE delivery_status IN ('RECIBIDO', 'PREPARANDO', 'EN_RUTA');
