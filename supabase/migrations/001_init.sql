-- Voice Khata – initial schema
-- Run this in Supabase SQL Editor (Project → SQL Editor → New Query).
-- It is idempotent: re-running on a project that already has these tables is safe.

-- ── Drop old prototype tables if they exist ───────────────────────────────
drop table if exists transactions  cascade;
drop table if exists ledger_entries cascade;
drop table if exists customers      cascade;
drop table if exists shops          cascade;
drop table if exists profiles       cascade;

-- ── Core tables ───────────────────────────────────────────────────────────
create table profiles (
  id                uuid primary key references auth.users on delete cascade,
  full_name         text,
  preferred_language text not null default 'hi-IN',
  created_at        timestamptz not null default now()
);

create table shops (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null unique references auth.users on delete cascade,
  shop_name  text not null default 'Meri Dukaan'
               check(length(trim(shop_name)) between 1 and 80),
  created_at timestamptz not null default now()
);

create table customers (
  id            uuid primary key default gen_random_uuid(),
  shop_id       uuid not null references shops on delete cascade,
  customer_name text not null check(length(trim(customer_name)) between 1 and 80),
  phone_number  text check(phone_number ~ '^[0-9]{10}$'),
  created_at    timestamptz not null default now(),
  unique(id, shop_id)
);

create table ledger_entries (
  id               uuid primary key default gen_random_uuid(),
  shop_id          uuid not null references shops on delete cascade,
  customer_id      uuid not null,
  transaction_type text not null check(transaction_type in ('credit','payment')),
  amount           integer not null check(amount > 0 and amount <= 1000000),
  description      text,
  created_at       timestamptz not null default now(),
  created_by       uuid not null default auth.uid() references auth.users,
  voided_at        timestamptz,
  voided_by        uuid references auth.users,
  check((voided_at is null) = (voided_by is null)),
  foreign key(customer_id, shop_id) references customers(id, shop_id) on delete cascade
);

-- ── Indexes ────────────────────────────────────────────────────────────────
create index on customers(shop_id);
create index on ledger_entries(shop_id, created_at desc);
create index on ledger_entries(customer_id, created_at desc);

-- ── Helper: current shop id (used in RLS policies) ─────────────────────────
create or replace function my_shop()
returns uuid language sql stable security definer
set search_path = public as $$
  select id from shops where owner_id = auth.uid()
$$;

-- ── View: balances (credit − payment, excluding voided entries) ────────────
create or replace view customer_balances with(security_invoker = true) as
select
  c.id,
  c.shop_id,
  c.customer_name,
  c.phone_number,
  coalesce(
    sum(
      case when e.transaction_type = 'credit' then e.amount else -e.amount end
    ) filter (where e.voided_at is null),
    0
  )::int as balance,
  max(e.created_at) filter (where e.voided_at is null) as last_entry_at
from customers c
left join ledger_entries e on e.customer_id = c.id
group by c.id;

-- ── Immutable-ledger trigger ───────────────────────────────────────────────
create or replace function ledger_guard()
returns trigger language plpgsql as $$
begin
  if old.voided_at is not null then
    raise exception 'entry already voided';
  end if;
  if new.shop_id       <> old.shop_id       or
     new.customer_id   <> old.customer_id   or
     new.transaction_type <> old.transaction_type or
     new.amount        <> old.amount        or
     new.created_at    <> old.created_at    or
     new.created_by    <> old.created_by    or
     new.description   is distinct from old.description then
    raise exception 'ledger entries are immutable';
  end if;
  if new.voided_at is not null then
    new.voided_at := now();
    new.voided_by := auth.uid();
  end if;
  return new;
end;
$$;

drop trigger if exists ledger_guard on ledger_entries;
create trigger ledger_guard
  before update on ledger_entries
  for each row execute function ledger_guard();

-- ── Auto-create profile + shop on sign-up ─────────────────────────────────
create or replace function handle_new_user()
returns trigger language plpgsql security definer
set search_path = public as $$
begin
  insert into profiles(id, full_name)
    values (new.id, new.raw_user_meta_data->>'full_name')
    on conflict do nothing;
  insert into shops(owner_id, shop_name)
    values (
      new.id,
      coalesce(nullif(trim(new.raw_user_meta_data->>'shop_name'), ''), 'Meri Dukaan')
    )
    on conflict do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- Back-fill for existing users (safe to run multiple times)
insert into profiles(id)
  select id from auth.users on conflict do nothing;
insert into shops(owner_id)
  select id from auth.users on conflict do nothing;

-- ── Row Level Security ────────────────────────────────────────────────────
alter table profiles      enable row level security;
alter table shops         enable row level security;
alter table customers     enable row level security;
alter table ledger_entries enable row level security;

-- profiles
drop policy if exists own_profile on profiles;
create policy own_profile on profiles
  for all to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- shops: readable + updatable by owner only; no insert via client (trigger handles it)
drop policy if exists own_shop_read   on shops;
drop policy if exists own_shop_update on shops;
create policy own_shop_read   on shops for select to authenticated using (owner_id = auth.uid());
create policy own_shop_update on shops for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- customers
drop policy if exists own_customers on customers;
create policy own_customers on customers
  for all to authenticated
  using (shop_id = my_shop())
  with check (shop_id = my_shop());

-- ledger_entries: read + insert + void (update); no delete ever
drop policy if exists own_ledger_read   on ledger_entries;
drop policy if exists own_ledger_insert on ledger_entries;
drop policy if exists own_ledger_void   on ledger_entries;
create policy own_ledger_read on ledger_entries
  for select to authenticated using (shop_id = my_shop());
create policy own_ledger_insert on ledger_entries
  for insert to authenticated
  with check (shop_id = my_shop() and created_by = auth.uid() and voided_at is null);
create policy own_ledger_void on ledger_entries
  for update to authenticated
  using (shop_id = my_shop())
  with check (shop_id = my_shop());

-- Revoke anon access entirely
revoke all on profiles, shops, customers, ledger_entries, customer_balances from anon;
