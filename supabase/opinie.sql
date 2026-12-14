-- ═══════════════════════════════════════════════════════════════════
--  OPINIE KLIENTÓW (jak w Aktach) – z oceną 1–5 i zdjęciem albumu.
--  Uruchom RAZ w Supabase → SQL Editor (cały plik). Bezpieczne do ponownego uruchomienia.
-- ═══════════════════════════════════════════════════════════════════
create table if not exists public.reviews (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references public.orders (id) on delete cascade,
  order_number bigint,
  email        text not null,
  dests        text[] not null default '{}',     -- kraje albumów z zamówienia (np. {IT,GR})
  rating       smallint not null check (rating between 1 and 5),
  body         text not null check (char_length(body) between 10 and 1500),
  author_name  text not null check (char_length(author_name) between 2 and 40),
  photo        text,                              -- plik w /data/media/opinie
  status       text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  thanks_code  text,                              -- kod −20% w podziękowaniu
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (order_id)
);
create index if not exists reviews_status_idx on public.reviews (status, created_at desc);
alter table public.reviews enable row level security;
grant all on public.reviews to service_role;

-- Ustawienia: rabat za opinię (zmieniasz w panelu: Admin → Opinie)
insert into public.settings (key, value) values ('reviews', '{"thanksPercent": 20, "thanksDays": 90}')
on conflict (key) do nothing;
