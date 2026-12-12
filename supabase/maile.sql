-- ═══════════════════════════════════════════════════════════════════
--  MAILE I ROZMOWY Z KLIENTAMI – uruchom raz w Supabase → SQL Editor.
--  Bezpieczne do ponownego uruchomienia (jest też w schema.sql).
-- ═══════════════════════════════════════════════════════════════════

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
