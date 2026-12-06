-- Tabla de seguimientos periódicos por WhatsApp para clientes B2B (Insumos Fasano)
CREATE TABLE IF NOT EXISTS public.b2b_client_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id uuid NOT NULL REFERENCES public.b2b_suppliers(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.b2b_clients(id) ON DELETE CASCADE,
  frequency_days integer NOT NULL CHECK (frequency_days >= 1 AND frequency_days <= 180),
  next_due_date date NOT NULL,
  last_contacted_at timestamptz,
  suggested_products text[] NOT NULL DEFAULT '{}',
  custom_note text,
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'smart_suggestion')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT b2b_client_followups_supplier_client_unique UNIQUE (supplier_id, client_id)
);

CREATE INDEX IF NOT EXISTS idx_b2b_client_followups_due
  ON public.b2b_client_followups (supplier_id, active, next_due_date);

CREATE INDEX IF NOT EXISTS idx_b2b_client_followups_client
  ON public.b2b_client_followups (client_id);

ALTER TABLE public.b2b_client_followups ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Proveedor gestiona seguimientos B2B" ON public.b2b_client_followups;
CREATE POLICY "Proveedor gestiona seguimientos B2B"
  ON public.b2b_client_followups
  FOR ALL
  USING ((SELECT public.is_b2b_supplier_member(b2b_client_followups.supplier_id)))
  WITH CHECK ((SELECT public.is_b2b_supplier_member(b2b_client_followups.supplier_id)));
