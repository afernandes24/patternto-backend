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

Pod adresem `/edytor` (pliki w `store/`) działa edytor napisany od zera w czystym JavaScript:

- wymiary druku jak w szablonach Gelato: strona **216 × 286 mm**, okładka **(472 + grzbiet) × 326 mm** (grzbiet 6 mm do 50 stron, 11 mm przy 100)
- 20–100 stron (co 2), kierunek i liczba stron z adresu: `/edytor?kraj=GR&strony=40`
- 7 układów stron, kadrowanie zdjęć (przeciąganie + powiększenie), ostrzeżenie o słabej jakości (< 150 dpi)
- podpisy z kontrolą, czy tekst się mieści, 3 wielkości i 2 czcionki, kolory tekstu i tła
- naklejki z `assets/stickers` i kształty (prostokąt, koło, łuk, serce, gwiazda, plama, linia) – kolor, rozmiar, obrót, krycie, nad/pod zdjęciami
- ramki zdjęć (prostokąt / zaokrąglone / owal, obramowanie i kolor), tło strony: kolor + 9 wzorów
- okładka: nazwa kierunku, pod nią mniejszy rok po prawej, kolory, wzory tła, pole na środku (zdjęcie albo grafika; kwadrat, koło, łuk), napis na grzbiecie
- cofnij / ponów, autozapis w przeglądarce (stan w localStorage, zdjęcia w IndexedDB)
- podgląd całego albumu jak w książce, sprawdzenie projektu przed drukiem
- PDF do druku: okładka + wyklejki + strony w jednym pliku (`@page` o różnych rozmiarach), zdjęcia przycięte do 200 dpi, czcionki wklejone w plik

Do sprawdzenia z Gelato: liczba wyklejek (`ENDPAPER_PAGES`) i grubość grzbietu dla dowolnej liczby stron (`spineMm`).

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
