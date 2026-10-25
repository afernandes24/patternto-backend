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
- 🛡️ **Ochrona przed path traversal** przy serwowaniu plików
- 🔁 **Migracja z Vercel na Railway** – z funkcji serverless na stały serwer Express (limity czasu i pamięci przy dużych albumach)
- 🗄️ **PostgreSQL** – schemat i migracje pod zapis roboczych wersji albumów klienta (`migrations/`)
- 🎨 **300+ naklejek** do edytora serwowanych jako statyczne pliki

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
