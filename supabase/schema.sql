-- Khata — Supabase schema (free tier)
-- Paste this whole file into: Supabase dashboard → SQL Editor → New query → Run.
--
-- Design notes:
--  * ids are text, generated on the phone, so a row can be created offline and keep its id.
--  * created_at / updated_at are epoch milliseconds (bigint) — the same clock the device uses,
--    which is what the last-write-wins merge compares.
--  * deletes are soft (deleted_at), so a delete on one phone reaches the other phone.
--  * every table is owned by one auth user and locked down with row level security.

create table if not exists public.customers (
  id          text primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  name        text not null,
  phone       text not null default '',
  village     text,
  notes       text,
  created_at  bigint not null,
  updated_at  bigint not null,
  deleted_at  bigint
);

create table if not exists public.payment_accounts (
  id          text primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  name        text not null,
  type        text not null default 'other',
  is_active   int  not null default 1,
  sort_order  int  not null default 0,
  created_at  bigint not null,
  updated_at  bigint not null
);

create table if not exists public.transactions (
  id                 text primary key,
  user_id            uuid not null references auth.users (id) on delete cascade,
  customer_id        text not null,
  type               text not null check (type in ('purchase','payment','opening_balance','adjustment')),
  amount             numeric(14,2) not null,
  description        text,
  transaction_date   date not null,
  payment_mode       text,
  payment_account_id text,
  notes              text,
  created_at         bigint not null,
  updated_at         bigint not null,
  deleted_at         bigint,
  device_id          text
);

-- Sync pulls "everything changed since last time", so these are the indexes that matter.
create index if not exists customers_sync_idx        on public.customers        (user_id, updated_at);
create index if not exists payment_accounts_sync_idx on public.payment_accounts (user_id, updated_at);
create index if not exists transactions_sync_idx     on public.transactions     (user_id, updated_at);
create index if not exists transactions_customer_idx on public.transactions     (user_id, customer_id);

-- ---------------------------------------------------------------------------
-- Row level security: a signed-in user can only ever see and write their own rows.
-- Without these policies the anon key would expose the whole table, so do not skip this.
-- ---------------------------------------------------------------------------

alter table public.customers        enable row level security;
alter table public.payment_accounts enable row level security;
alter table public.transactions     enable row level security;

drop policy if exists customers_own on public.customers;
create policy customers_own on public.customers
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists payment_accounts_own on public.payment_accounts;
create policy payment_accounts_own on public.payment_accounts
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists transactions_own on public.transactions;
create policy transactions_own on public.transactions
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
