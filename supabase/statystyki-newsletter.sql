-- ═══════════════════════════════════════════════════════════════════
--  PANEL ADMINA jak w Aktach: statystyki z mapą, newsletter, maile
--  automatyczne, limit Resend, ewidencja sprzedaży, kody QR, rabat
--  „drugi album −X%”.
--  Uruchom RAZ w Supabase → SQL Editor (cały plik). Bezpieczne do
--  ponownego uruchomienia – nic się nie zepsuje.
-- ═══════════════════════════════════════════════════════════════════

-- ─── Statystyki odwiedzin (bez cookies; bez adresów IP – tylko dzienny anonimowy skrót) ───
create table if not exists public.page_views (
  id            bigint generated always as identity primary key,
  at            timestamptz not null default now(),
  path          text not null,
  visitor       text not null,          -- skrót (IP+przeglądarka+dzień), zmienia się codziennie
  source        text not null,          -- google / instagram / facebook / bezpośrednio / inne domeny
  referrer_host text,
  utm_source    text,
  utm_medium    text,
  utm_campaign  text,
  utm_content   text,
  click_id      text,                   -- fb (fbclid) / g (gclid) / tt (ttclid)
  device        text not null,          -- telefon / tablet / komputer
  country       text,
  region        text,                   -- województwo (np. PM)
  city          text,
  lat           double precision,
  lon           double precision
);
create index if not exists page_views_at_idx on public.page_views (at desc);
create index if not exists page_views_visitor_idx on public.page_views (visitor);
alter table public.page_views enable row level security;

-- ─── Zamówienia: data płatności, skąd przyszedł kupujący, lokalizacja ───
alter table public.orders add column if not exists paid_at      timestamptz;
alter table public.orders add column if not exists src_channel  text;
alter table public.orders add column if not exists src_source   text;
alter table public.orders add column if not exists src_medium   text;
alter table public.orders add column if not exists src_campaign text;
alter table public.orders add column if not exists src_content  text;
alter table public.orders add column if not exists src_landing  text;
alter table public.orders add column if not exists visitor      text;
alter table public.orders add column if not exists geo_country  text;
alter table public.orders add column if not exists geo_region   text;
alter table public.orders add column if not exists geo_city     text;
alter table public.orders add column if not exists geo_lat      double precision;
alter table public.orders add column if not exists geo_lon      double precision;
alter table public.orders add column if not exists followup_sent_at timestamptz; -- mail po zakupie
-- Dotychczasowe opłacone zamówienia: data płatności = ostatnia zmiana
update public.orders set paid_at = coalesce(updated_at, created_at)
where paid_at is null and status in ('oplacone', 'w_druku', 'wyslane', 'dostarczone', 'zwrocone');

-- ─── Kody rabatowe: „drugi album −X%” i minimalna liczba albumów ───
alter table public.discount_codes add column if not exists second_percent integer check (second_percent between 1 and 100);
alter table public.discount_codes add column if not exists min_items integer not null default 1;
alter table public.discount_codes drop constraint if exists one_kind;
alter table public.discount_codes drop constraint if exists discount_codes_one_kind;
alter table public.discount_codes add constraint discount_codes_one_kind
  check (num_nonnulls(percent, amount_grosze, second_percent) = 1);

-- ─── Newsletter (zapis z potwierdzeniem mailem) ───
create table if not exists public.newsletter_subscribers (
  id               uuid primary key default gen_random_uuid(),
  email            text not null unique check (email = lower(email)),
  status           text not null default 'pending' check (status in ('pending', 'confirmed', 'unsubscribed')),
  token            uuid not null unique default gen_random_uuid(),
  consent_text     text not null,
  consent_at       timestamptz not null default now(),
  confirmed_at     timestamptz,
  unsubscribed_at  timestamptz,
  source           text,
  created_at       timestamptz not null default now()
);
alter table public.newsletter_subscribers enable row level security;

-- Kto dostał który mail (newsletter tygodnia, seria powitalna, mail po zakupie) – każdy raz
create table if not exists public.newsletter_sends (
  campaign  text not null,
  email     text not null,
  sent_at   timestamptz not null default now(),
  primary key (campaign, email)
);
alter table public.newsletter_sends enable row level security;

-- ─── Licznik wysłanych maili (limit Resend: rezerwa na zakupy, równomierny marketing) ───
create table if not exists public.email_log (
  id          bigserial primary key,
  kind        text not null check (kind in ('order', 'system', 'marketing')),
  ok          boolean not null default true,
  status      int,
  created_at  timestamptz not null default now()
);
create index if not exists email_log_created_idx on public.email_log (created_at desc);
alter table public.email_log enable row level security;

-- ─── Ewidencja sprzedaży (działalność nierejestrowana) ───
create table if not exists public.sales_ledger (
  id             bigint generated always as identity primary key,
  order_id       uuid not null references public.orders (id) on delete restrict,
  order_number   bigint,
  kind           text not null check (kind in ('sale', 'refund')),
  amount_grosze  integer not null,
  occurred_at    timestamptz not null default now(),
  entry_date     date not null,
  created_at     timestamptz not null default now(),
  unique (order_id, kind)
);
create index if not exists sales_ledger_date_idx on public.sales_ledger (entry_date);
alter table public.sales_ledger enable row level security;

-- Uzupełnienie wstecz: zamówienia opłacone przed włączeniem ewidencji (bez zamówień testowych z kont adminów)
insert into public.sales_ledger (order_id, order_number, kind, amount_grosze, occurred_at, entry_date)
select o.id, o.number, 'sale', o.total_grosze, o.paid_at, (o.paid_at at time zone 'Europe/Warsaw')::date
from public.orders o
where o.paid_at is not null and o.total_grosze > 0
  and o.status in ('oplacone', 'w_druku', 'wyslane', 'dostarczone', 'zwrocone')
  and not exists (select 1 from public.profiles p where p.is_admin and (p.id = o.user_id or lower(p.email) = lower(o.email)))
on conflict (order_id, kind) do nothing;

-- ─── Kody QR (np. ulotka w paczce) – cel można zmienić bez drukowania od nowa ───
create table if not exists public.qr_codes (
  code          text primary key check (code ~ '^[a-z0-9-]{2,40}$'),
  label         text not null default '',
  target        text not null,
  scans         integer not null default 0,
  last_scan_at  timestamptz,
  created_at    timestamptz not null default now()
);
alter table public.qr_codes enable row level security;

-- Tylko serwer (service_role) zapisuje i czyta te tabele
grant all on public.page_views, public.newsletter_subscribers, public.newsletter_sends, public.email_log, public.sales_ledger, public.qr_codes to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Ustawienia domyślne (zmieniasz w panelu: Admin → Maile)
insert into public.settings (key, value) values
  ('newsletter', '{"welcomePercent": 20, "welcomeDays": 30}'),
  ('weekly', '{"auto": false, "dow": 4, "hour": 18, "kind": "second", "percent": 20, "min": 2, "code": ""}'),
  ('followup', '{"auto": false, "days": 7, "code": ""}'),
  ('limit', '{"otherGrosze": 0}')
on conflict (key) do nothing;
