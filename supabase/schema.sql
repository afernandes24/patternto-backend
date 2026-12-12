-- ═══════════════════════════════════════════════════════════════════
--  PATTERNTO — schemat bazy danych (Supabase / PostgreSQL)
--  Uruchom raz w: Supabase → SQL Editor → New query → wklej → Run
--  Skrypt można bezpiecznie uruchomić ponownie.
-- ═══════════════════════════════════════════════════════════════════

-- ─── Profile użytkowników (tak samo jak w Akta Detektywa) ──────────
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  full_name   text,
  is_admin    boolean not null default false,
  created_at  timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, nullif(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false);
$$;

-- ─── Zamówienia (zapisuje je serwer po płatności Stripe) ───────────
create table if not exists public.orders (
  id             uuid primary key default gen_random_uuid(),
  number         bigint generated always as identity,
  user_id        uuid references auth.users (id) on delete set null,
  email          text not null,
  full_name      text,
  shipping       jsonb,                       -- adres dostawy
  items          jsonb not null default '[]', -- [{ albumId, dest, pages, price, pdfUrl }]
  total_grosze   integer not null default 0,
  currency       text not null default 'PLN',
  discount_code  text,
  status         text not null default 'nowe', -- nowe | oplacone | w_druku | wyslane | dostarczone | anulowane
  pdf_urls       text[] not null default '{}',
  gelato_order_id text,
  gelato_status  text,
  stripe_session_id text unique,
  admin_note     text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists orders_created_idx on public.orders (created_at desc);
create index if not exists orders_user_idx on public.orders (user_id);

-- ─── Wiadomości z formularza kontaktowego ─────────────────────────
create table if not exists public.messages (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  email       text not null,
  topic       text,
  order_number text,
  body        text not null,
  status      text not null default 'nowa',   -- nowa | przeczytana | odpowiedziana | zamknieta
  admin_note  text,
  user_id     uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists messages_created_idx on public.messages (created_at desc);

-- ─── Rozmowy z klientami (maile) ─────────────────────────────────
-- Link do rozmowy dla klienta (/wiadomosc/<token>) i czas ostatniej aktywności
alter table public.messages add column if not exists token uuid not null default gen_random_uuid();
alter table public.messages add column if not exists last_activity_at timestamptz not null default now();
create unique index if not exists messages_token_idx on public.messages (token);

-- Odpowiedzi w rozmowie (Twoje z panelu i klienta ze strony)
create table if not exists public.message_replies (
  id          uuid primary key default gen_random_uuid(),
  message_id  uuid not null references public.messages (id) on delete cascade,
  author      text not null check (author in ('admin', 'client')),
  body        text not null,
  email_sent  boolean,
  created_at  timestamptz not null default now()
);
create index if not exists message_replies_msg_idx on public.message_replies (message_id, created_at);

alter table public.message_replies enable row level security;
drop policy if exists "odpowiedzi: admin" on public.message_replies;
create policy "odpowiedzi: admin" on public.message_replies for select using (public.is_admin());
grant all on public.message_replies to service_role;

-- ─── Kody rabatowe ────────────────────────────────────────────────
create table if not exists public.discount_codes (
  code        text primary key,               -- zawsze WIELKIMI literami
  percent     integer check (percent between 1 and 90),
  amount_grosze integer check (amount_grosze > 0),
  max_uses    integer,                         -- null = bez limitu
  used        integer not null default 0,
  valid_until date,
  active      boolean not null default true,
  note        text,
  created_at  timestamptz not null default now(),
  constraint one_kind check ((percent is null) <> (amount_grosze is null))
);

-- ─── Ustawienia sklepu (np. cennik) ───────────────────────────────
create table if not exists public.settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);
insert into public.settings (key, value)
values ('prices', '{"basePLN": 119, "perTwoPagesPLN": 3, "shippingPLN": 0}')
on conflict (key) do nothing;

-- ─── Uprawnienia (RLS) ────────────────────────────────────────────
-- Zapisy zamówień, wiadomości, kodów i ustawień wykonuje wyłącznie serwer (service_role).
alter table public.profiles       enable row level security;
alter table public.orders         enable row level security;
alter table public.messages       enable row level security;
alter table public.discount_codes enable row level security;
alter table public.settings       enable row level security;

drop policy if exists "profil: własny lub admin" on public.profiles;
create policy "profil: własny lub admin" on public.profiles
  for select using (id = auth.uid() or public.is_admin());

-- Użytkownik może zmienić tylko imię — nigdy flagi is_admin
drop policy if exists "profil: zmiana imienia" on public.profiles;
create policy "profil: zmiana imienia" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid() and is_admin = (select p.is_admin from public.profiles p where p.id = auth.uid()));

drop policy if exists "zamówienia: własne lub admin" on public.orders;
create policy "zamówienia: własne lub admin" on public.orders
  for select using (user_id = auth.uid() or public.is_admin());

drop policy if exists "wiadomości: admin" on public.messages;
create policy "wiadomości: admin" on public.messages
  for select using (public.is_admin());

drop policy if exists "rabaty: admin" on public.discount_codes;
create policy "rabaty: admin" on public.discount_codes
  for select using (public.is_admin());

drop policy if exists "ustawienia: odczyt" on public.settings;
create policy "ustawienia: odczyt" on public.settings
  for select using (true);

-- ─── Dostęp do tabel przez API (nowe projekty Supabase nie zawsze nadają go same) ───
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant select, update on public.profiles to authenticated;
grant select on public.orders to authenticated;
grant select on public.settings to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated, service_role;

-- ─── Nadanie roli administratora ──────────────────────────────────
-- Po założeniu konta na stronie uruchom (podmień e-mail):
--   update public.profiles set is_admin = true where email = 'twoj@email.pl';
