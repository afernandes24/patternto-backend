# PatternTo – backend do generowania albumów PDF

Serwer, który zamienia album zaprojektowany przez klienta w edytorze na stronie [patternto.com](https://patternto.com) w gotowy do druku plik PDF. Plik trafia potem automatycznie do drukarni (Gelato, print-on-demand).

> Część mojego sklepu e-commerce **PatternTo** (Shopify) – personalizowane albumy ze zdjęciami w twardej oprawie, sprzedawane w całej Europie. Backend, edytor albumów i integracje zbudowałem samodzielnie.

## Jak to działa

```
Klient w edytorze (Shopify, JS)
        │  HTML albumu ze zdjęciami
        ▼
POST /api/generate-pdf ── Puppeteer + Chromium ──▶ PDF (okładka + strony w różnych rozmiarach)
        │
        ▼
Railway Volume /files/album_….pdf ──▶ link w zamówieniu Shopify ──▶ Gelato drukuje i wysyła
```

## Najciekawsze elementy

- 🖨️ **PDF gotowy do druku** – `preferCSSPageSize` pozwala mieć w jednym pliku okładkę i strony w różnych formatach (reguły `@page` z edytora)
- 🖼️ **Ciężkie dane** – zdjęcia osadzone jako base64, żądania do 50 MB, czekanie na dekodowanie obrazów przed renderem
- 🧹 **Automatyczne sprzątanie** – PDF-y starsze niż N dni są usuwane, żeby dysk się nie zapychał
- 🛡️ **Bezpieczeństwo** – generowanie PDF tylko z domeny sklepu (Origin/CORS), limit zapytań na IP, blokada SSRF w Chromium (`file://`, localhost, sieć wewnętrzna), ochrona przed path traversal (`security.js`)
- 🔁 **Migracja z Vercel na Railway** – z funkcji serverless na stały serwer Express (limity czasu i pamięci przy dużych albumach)
- 🗄️ **PostgreSQL** – schemat i migracje pod zapis roboczych wersji albumów klienta (`migrations/`)
- 🎨 **300+ naklejek** do edytora serwowanych jako statyczne pliki

## Nowy sklep (bez Shopify)

- `/` – strona główna: wyszukiwarka kierunku z podpowiedziami, popularne kierunki, mapka Europy z zaznaczonym krajem, liczba stron 20–100, podgląd albumu (`store/home.*`)
- `/edytor` – edytor albumu (niżej)
- `/koszyk` – koszyk zapisany w przeglądarce; płatności Stripe w kolejnym kroku (`store/cart.*`)
- ceny w `store/common.js` (`PRICE`) są PRZYKŁADOWE – do ustalenia

### Edytor albumu

Pod adresem `/edytor` (pliki w `store/`). Wszystko na stronie jest **elementem**: ramka na zdjęcie, tekst, kształt, naklejka, a na okładce nazwa kierunku, rok i pole na środku.

- zaznacz → przesuń; 8 uchwytów zmienia rozmiar i proporcje (Shift na narożniku zachowuje proporcje); obrót, warstwy, duplikowanie, strzałki przesuwają
- tekst edytuje się bezpośrednio na stronie (klik w zaznaczony tekst albo dwuklik); dowolna liczba pól tekstowych
- zdjęcia: kadrowanie (dwuklik), powiększenie, kształt ramki (prostokąt, zaokrąglona, owal, łuk), obramowanie
- 16 układów stron – po wybraniu wszystko dalej da się przesuwać
- kolory ustawia się po kliknięciu w element (tło strony – po kliknięciu w puste miejsce)
- okładka: nazwa kierunku i liczba stron przychodzą ze strony głównej; rok pod nazwą po prawej; wzory tła z `assets/wzory`, grafiki na środek z `assets/okladki` (wystarczy wrzucić pliki – lista z `/api/media/<folder>`)
- wymiary druku: strona **216 × 286 mm**, okładka **(472 + grzbiet) × 326 mm**; PDF: okładka + wyklejki + strony, zdjęcia przycięte do 200 dpi, czcionki w pliku
- cofnij/ponów, autozapis w przeglądarce, podgląd całego albumu, sprawdzenie projektu przed drukiem

Do sprawdzenia z Gelato: liczba wyklejek (`ENDPAPER_PAGES`) i grubość grzbietu dla dowolnej liczby stron (`spineMm`).


### Strony sklepu

`/jak-to-dziala`, `/o-nas`, `/faq`, `/kontakt` (formularz → panel admina), polityki: `/regulamin`, `/polityka-prywatnosci`, `/polityka-cookies`, `/zwroty-i-reklamacje` (brak zwrotów – produkt personalizowany, art. 38 ust. 1 pkt 3 ustawy o prawach konsumenta), `/dostawa`, `/nota-prawna`. Dane sprzedawcy i pola do uzupełnienia: na górze `store/legal.js`.

### Logowanie i panel admina (jak w Akta Detektywa)

Supabase Auth: e-mail + hasło, potwierdzenie e-maila, reset hasła, `/konto` (zamówienia, dane, zmiana hasła). Panel `/admin` tylko dla `profiles.is_admin = true` – serwer sprawdza token przy każdym zapytaniu. Działy: pulpit, zamówienia (status, PDF, Gelato, notatki), wiadomości z kontaktu, wzory i grafiki okładek (wgrywanie na Railway Volume), użytkownicy, ceny, kody rabatowe.

**Uruchomienie krok po kroku**
1. Supabase → New project (region Frankfurt).
2. SQL Editor → wklej `supabase/schema.sql` → Run (tworzy tabele i uprawnienia).
3. Authentication → URL Configuration: Site URL = adres sklepu, Redirect URLs: `https://<adres>/konto`, `https://<adres>/konto/nowe-haslo`.
4. Railway → Variables: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (Project Settings → API), `CONTACT_EMAIL`.
5. Załóż konto na stronie (`/rejestracja`), potem w SQL Editor: `update public.profiles set is_admin = true where email = 'twoj@email.pl';`
6. Wejdź na `/admin`.

## Technologie

**Node.js** · **Express** · **Puppeteer** · **@sparticuz/chromium** · **PostgreSQL** · **Railway** (Nixpacks, Volumes) · **Shopify** · **Gelato**

## Endpointy

| Metoda | Ścieżka | Opis |
|---|---|---|
| `GET` | `/health` | Stan serwera |
| `POST` | `/api/generate-pdf` | Body `{ html }` → zwraca `{ fileUrl }` |
| `GET` | `/files/:filename` | Pobranie wygenerowanego PDF |
| `GET` | `/assets/...` | Logo i naklejki dla edytora |

## Uruchomienie

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # testowe wygenerowanie PDF
npm run migrate      # migracje bazy (wymaga DATABASE_URL)
```

Zmienne środowiskowe: `PDF_STORAGE_DIR`, `PUBLIC_BASE_URL`, `PDF_RETENTION_DAYS`, `DATABASE_URL` (opcjonalnie `CHROMIUM_PATH`).

Bezpieczeństwo (opcjonalne):

| Zmienna | Domyślnie | Opis |
|---|---|---|
| `ALLOWED_ORIGINS` | patternto.com, www, *.myshopify.com | Lista domen po przecinku; `*` wyłącza sprawdzanie |
| `PDF_API_KEY` | – | Klucz w nagłówku `X-API-Key` dla wywołań spoza przeglądarki |
| `PDF_RATE_LIMIT` / `PDF_RATE_WINDOW_MIN` | 30 / 15 | Maks. liczba PDF-ów z jednego IP w oknie czasu |
