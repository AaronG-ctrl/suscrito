alter table public.b2b_suppliers
  add column if not exists pago_movil_bank text null,
  add column if not exists pago_movil_phone text null,
  add column if not exists pago_movil_document text null,
  add column if not exists pago_movil_qr_url text null;

update public.b2b_suppliers
set
  pago_movil_bank = coalesce(pago_movil_bank, 'Banco Provincial'),
  pago_movil_phone = coalesce(pago_movil_phone, '04123036279'),
  pago_movil_document = coalesce(pago_movil_document, '14518040')
where slug = 'insumos-fasano';

alter table public.b2b_client_payments
  add column if not exists ai_precheck jsonb null,
  add column if not exists reviewed_by_user_id uuid null references public.users(id) on delete set null,
  add column if not exists reviewed_at timestamptz null,
  add column if not exists rejection_reason text null;

create index if not exists idx_b2b_client_payments_supplier_status
  on public.b2b_client_payments (supplier_id, status, created_at desc);
