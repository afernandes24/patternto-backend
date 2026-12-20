-- PatternTo: numery zamówień od 1000 (klient widzi np. „Zamówienie nr 1000”, a nie „nr 2”).
-- Uruchom raz w Supabase → SQL Editor. Kolejne zamówienie dostanie numer 1000
-- (albo następny wolny, jeśli w bazie jest już zamówienie z wyższym numerem).
select setval(
  pg_get_serial_sequence('public.orders', 'number'),
  greatest(999, coalesce((select max(number) from public.orders), 0))
);
