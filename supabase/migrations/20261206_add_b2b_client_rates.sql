-- Add per-client preferred exchange rate & per-order/payment rate metadata

alter table public.b2b_clients
  add column if not exists preferred_rate_type text not null default 'USD',
  add column if not exists custom_rate_bs numeric(12, 2) null;

alter table public.b2b_clients
  drop constraint if exists b2b_clients_preferred_rate_type_check;

alter table public.b2b_clients
  add constraint b2b_clients_preferred_rate_type_check
  check (
    preferred_rate_type in (
      'USD',
      'EUR',
      'USDT',
      'AVG_USD_USDT',
      'AVG_EUR_USDT',
      'AVG_USD_EUR',
      'CUSTOM'
    )
  );

alter table public.b2b_orders
  add column if not exists exchange_rate_type text not null default 'USD',
  add column if not exists exchange_rate_label text null;

alter table public.b2b_client_payments
  add column if not exists exchange_rate_type text not null default 'USD',
  add column if not exists exchange_rate_label text null;
