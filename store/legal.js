/* PatternTo – dokumenty prawne.
 * ════════════════════════════════════════════════════════════════════
 *  DANE SPRZEDAWCY – uzupełnij tutaj, a wszystkie dokumenty zmienią się same.
 *  Pola [DO UZUPEŁNIENIA …] są podświetlone na stronie.
 * ════════════════════════════════════════════════════════════════════
 */
(() => {
'use strict';

const TODO = (what) => `<span class="todo">[DO UZUPEŁNIENIA: ${what}]</span>`;

const SELLER = {
  name: 'Aleksander Fernandes',
  businessType: 'działalność nierejestrowana (art. 5 ustawy Prawo przedsiębiorców)',
  address: 'ul. Ogrodowa 43G, 81-198 Mosty',
  email: 'kontakt@patternto.pl',
  phone: '',
  shopName: 'PatternTo',
  shopUrl: 'https://patternto.pl',
  effectiveDate: '13 grudnia 2026 r', // zmień na dzień startu sklepu
  shipDays: 'zwykle 5–6 dni roboczych od opłacenia zamówienia*',
  shipNote: '* To typowy czas realizacji, a nie termin gwarantowany. Na termin mogą wpłynąć m.in. kolejka w drukarni naszego partnera (Gelato), okresy przedświąteczne i wyprzedażowe, opóźnienia firmy kurierskiej lub inne okoliczności, na które nie mamy wpływu. O dłuższym opóźnieniu poinformujemy Cię e-mailem.',
};

const S = () => {
  const email = SELLER.email || (window.PT_CONTACT_EMAIL || '') || TODO('adres e-mail sklepu');
  return {
    ...SELLER,
    email: email.includes('@') && !email.includes('<') ? `<a href="mailto:${email}">${email}</a>` : email,
    effectiveDate: SELLER.effectiveDate || TODO('data wejścia w życie'),
    shipDays: SELLER.shipDays || TODO('czas druku i dostawy'),
  };
};

const sellerBlock = (s) => `<p><strong>${s.name}</strong>, prowadzący ${s.businessType} pod nazwą <strong>${s.shopName}</strong>, ${s.address}, e-mail: ${s.email}${s.phone ? `, tel. ${s.phone}` : ''}.</p>`;

const DOCS = {
  '/regulamin': {
    title: 'Regulamin sklepu',
    body: (s) => `
<p>Obowiązuje od ${s.effectiveDate}.</p>
<h2>§1. Postanowienia ogólne</h2>
<ol>
<li>Sklep internetowy ${s.shopName}, działający pod adresem ${s.shopUrl}, prowadzi:</li>
</ol>
${sellerBlock(s)}
<ol start="2">
<li>Regulamin określa zasady korzystania ze Sklepu, w tym z edytora albumów, zawierania umów sprzedaży i składania reklamacji.</li>
<li>Kontakt ze Sprzedawcą: e-mailem (${s.email}) lub przez formularz na stronie <a href="/kontakt">Kontakt</a>.</li>
</ol>
<h2>§2. Definicje</h2>
<ul>
<li><strong>Klient</strong> – osoba fizyczna, osoba prawna lub jednostka organizacyjna, która korzysta ze Sklepu lub składa zamówienie.</li>
<li><strong>Konsument</strong> – Klient będący osobą fizyczną, który zawiera umowę niezwiązaną bezpośrednio z jego działalnością gospodarczą lub zawodową.</li>
<li><strong>Produkt</strong> – album ze zdjęciami w twardej oprawie, drukowany według projektu przygotowanego przez Klienta w Edytorze.</li>
<li><strong>Edytor</strong> – narzędzie w Sklepie do przygotowania projektu albumu: okładki i stron ze zdjęciami Klienta, tekstami i dodatkami.</li>
<li><strong>Projekt</strong> – treść albumu przygotowana przez Klienta (zdjęcia, teksty, układ, wybrane grafiki).</li>
</ul>
<h2>§3. Wymagania techniczne</h2>
<ol>
<li>Do korzystania ze Sklepu potrzebne jest urządzenie z dostępem do internetu i aktualną przeglądarką (Chrome, Firefox, Safari lub Edge) z włączoną obsługą JavaScript i pamięci przeglądarki.</li>
<li>Projekt zapisuje się w pamięci przeglądarki na urządzeniu Klienta. Wyczyszczenie danych przeglądarki lub zmiana urządzenia może spowodować utratę niezamówionego Projektu.</li>
</ol>
<h2>§4. Konto</h2>
<ol>
<li>Założenie konta jest dobrowolne i bezpłatne. Wymaga podania adresu e-mail i hasła oraz potwierdzenia adresu e-mail.</li>
<li>Klient może w każdej chwili usunąć konto, pisząc na ${s.email}. Umowa o prowadzenie konta zostaje wtedy rozwiązana.</li>
</ol>
<h2>§5. Projekt i treści Klienta</h2>
<ol>
<li>Klient odpowiada za treść Projektu. Przesyłając zdjęcia i teksty, Klient oświadcza, że ma do nich prawa lub zgodę osób uprawnionych, w tym osób widocznych na zdjęciach.</li>
<li>Zabronione jest umieszczanie w Projekcie treści niezgodnych z prawem, naruszających dobra osobiste lub prawa autorskie osób trzecich. Sprzedawca może odmówić realizacji takiego zamówienia i zwrócić zapłaconą kwotę.</li>
<li>Sprzedawca nie poprawia zdjęć ani tekstów Klienta. Edytor ostrzega o zdjęciach w niskiej jakości i tekstach, które nie mieszczą się w polu – decyzja o złożeniu zamówienia mimo ostrzeżeń należy do Klienta.</li>
<li>Kolory na wydruku mogą nieznacznie różnić się od kolorów na ekranie – zależą od ustawień monitora i nie stanowią wady Produktu.</li>
<li>Grafiki, wzory i naklejki udostępnione w Edytorze są chronione prawem autorskim i mogą być użyte wyłącznie w albumach zamawianych w Sklepie.</li>
</ol>
<h2>§6. Zamówienia i zawarcie umowy</h2>
<ol>
<li>Aby złożyć zamówienie, Klient przygotowuje Projekt, dodaje album do koszyka, podaje dane do wysyłki i opłaca zamówienie.</li>
<li>Umowa sprzedaży zostaje zawarta z chwilą otrzymania przez Klienta e-maila z potwierdzeniem przyjęcia zamówienia.</li>
<li>Po opłaceniu zamówienia Projekt jest przekazywany do druku i nie można go już zmienić.</li>
</ol>
<h2>§7. Ceny i płatności</h2>
<ol>
<li>Ceny podane w Sklepie są cenami brutto w złotych polskich. Cena albumu zależy od liczby stron. Koszt dostawy jest pokazywany przed złożeniem zamówienia.</li>
<li>Płatności obsługuje Stripe Payments Europe, Ltd. Dostępne metody płatności są widoczne na stronie płatności.</li>
<li>Kody rabatowe można wykorzystać zgodnie z warunkami podanymi przy kodzie. Kodów nie można wymienić na gotówkę ani łączyć, chyba że warunki kodu stanowią inaczej. Kod typu „drugi album −X%” obniża o X% cenę tańszego albumu z każdej pary albumów w zamówieniu.</li>
<li>Osobisty kod z newslettera (np. kod powitalny) jest jednorazowy i ważny do daty podanej w mailu.</li>
</ol>
<h2>§8. Realizacja i dostawa</h2>
<ol>
<li>Album jest drukowany na zamówienie przez partnera drukarskiego Sprzedawcy i wysyłany na adres podany przez Klienta. Szczegóły na stronie <a href="/dostawa">Dostawa</a>.</li>
<li>Przewidywany czas realizacji: ${s.shipDays}.</li>
<li>${s.shipNote}</li>
<li>Album jest drukowany i doręczany przez zewnętrznych partnerów (drukarnię i firmę kurierską). Sprzedawca nie odpowiada za opóźnienia wynikające z okoliczności, na które nie ma wpływu, w szczególności siły wyższej i zdarzeń po stronie przewoźnika. Postanowienie to nie ogranicza uprawnień Konsumenta wynikających z przepisów prawa, w tym prawa do odstąpienia od umowy, jeżeli album nie zostanie dostarczony w dodatkowym terminie wyznaczonym przez Konsumenta (art. 543<sup>1</sup> Kodeksu cywilnego).</li>
</ol>
<h2>§9. Brak prawa odstąpienia od umowy</h2>
<ol>
<li>Album jest wykonywany według specyfikacji Konsumenta i służy zaspokojeniu jego zindywidualizowanych potrzeb (zawiera zdjęcia, teksty i układ przygotowane przez Klienta). Zgodnie z art. 38 ust. 1 pkt 3 ustawy z dnia 30 maja 2014 r. o prawach konsumenta <strong>prawo odstąpienia od umowy zawartej na odległość nie przysługuje</strong>.</li>
<li>Nie wpływa to na prawa Klienta w razie niezgodności Produktu z umową (§10).</li>
</ol>
<h2>§10. Niezgodność z umową i reklamacje</h2>
<ol>
<li>Sprzedawca odpowiada wobec Konsumenta za zgodność Produktu z umową na zasadach ustawy o prawach konsumenta, przez 2 lata od dostarczenia.</li>
<li>Niezgodnością z umową jest w szczególności uszkodzenie albumu, wada druku lub oprawy albo wydruk niezgodny z zatwierdzonym Projektem. Nie jest nią niska jakość zdjęcia przesłanego przez Klienta ani błąd w tekście wpisanym przez Klienta.</li>
<li>Reklamację można złożyć e-mailem na ${s.email} lub przez <a href="/kontakt">formularz kontaktowy</a>, podając numer zamówienia, opis problemu i zdjęcia wady. Szczegóły na stronie <a href="/zwroty-i-reklamacje">Zwroty i reklamacje</a>.</li>
<li>Sprzedawca odpowiada na reklamację w ciągu 14 dni od jej otrzymania. Uznana reklamacja jest rozpatrywana przez ponowny druk albumu albo – gdy nie jest to możliwe – obniżenie ceny lub zwrot pieniędzy.</li>
</ol>
<h2>§11. Przedsiębiorcy na prawach konsumenta</h2>
<p>Postanowienia dotyczące Konsumenta stosuje się także do osoby fizycznej zawierającej umowę bezpośrednio związaną z jej działalnością gospodarczą, gdy umowa nie ma dla niej charakteru zawodowego (art. 385<sup>5</sup> Kodeksu cywilnego).</p>
<h2>§12. Pozasądowe rozwiązywanie sporów</h2>
<p>Konsument może skorzystać z pomocy miejskiego lub powiatowego rzecznika konsumentów, organizacji konsumenckich oraz wojewódzkich inspektoratów Inspekcji Handlowej. Informacje: <a href="https://uokik.gov.pl" rel="noopener" target="_blank">uokik.gov.pl</a>.</p>
<h2>§13. Dane osobowe</h2>
<p>Zasady przetwarzania danych opisuje <a href="/polityka-prywatnosci">Polityka prywatności</a>.</p>
<h2>§14. Postanowienia końcowe</h2>
<ol>
<li>W sprawach nieuregulowanych stosuje się przepisy prawa polskiego, w szczególności Kodeksu cywilnego i ustawy o prawach konsumenta.</li>
<li>Sprzedawca może zmienić Regulamin z ważnych przyczyn (np. zmiana przepisów). Do zamówień złożonych przed zmianą stosuje się wersję obowiązującą w dniu zamówienia.</li>
</ol>`,
  },

  '/polityka-prywatnosci': {
    title: 'Polityka prywatności',
    body: (s) => `
<p>Obowiązuje od ${s.effectiveDate}.</p>
<h2>1. Administrator danych</h2>
${sellerBlock(s)}
<h2>2. Jakie dane i w jakim celu przetwarzamy</h2>
<ul>
<li><strong>Konto</strong> – e-mail, imię, hasło (zaszyfrowane): prowadzenie konta (art. 6 ust. 1 lit. b RODO).</li>
<li><strong>Zamówienie</strong> – imię i nazwisko, adres dostawy, e-mail, telefon (jeśli podany), treść zamówienia: zawarcie i wykonanie umowy, w tym druk i wysyłka (art. 6 ust. 1 lit. b RODO).</li>
<li><strong>Projekt albumu</strong> – zdjęcia i teksty Klienta: wydruk albumu. Podczas pracy Projekt zapisuje się tylko w przeglądarce Klienta. Po kliknięciu „Dodaj do koszyka” tworzymy z niego plik do druku na naszym serwerze.</li>
<li><strong>Płatności i rozliczenia</strong> – dane o transakcji: obowiązki podatkowe i rachunkowe (art. 6 ust. 1 lit. c RODO).</li>
<li><strong>Kontakt i reklamacje</strong> – dane z wiadomości: odpowiedź i obsługa reklamacji (art. 6 ust. 1 lit. b, c i f RODO).</li>
<li><strong>Newsletter</strong> – adres e-mail i data zgody: wysyłka newslettera z inspiracjami, promocjami i kodami rabatowymi, na podstawie Twojej zgody (art. 6 ust. 1 lit. a RODO). Zapis potwierdzasz linkiem w mailu. Zgodę możesz wycofać w każdej chwili linkiem „Wypisz się” w każdym mailu – nie wpływa to na zgodność z prawem wcześniejszej wysyłki.</li>
<li><strong>Mail po zakupie</strong> – kilka dni po wysyłce albumu możemy zapytać, jak się podoba, i poprosić o opinię (nasz prawnie uzasadniony interes, art. 6 ust. 1 lit. f RODO). Możesz się temu sprzeciwić, odpisując na maila.</li>
<li><strong>Opinie</strong> – ocena, treść, podpis i (jeśli dodasz) zdjęcie albumu: publikacja opinii na stronie po naszym sprawdzeniu, na podstawie Twojej zgody wyrażonej przez wysłanie opinii (art. 6 ust. 1 lit. a RODO). Na stronie nie pokazujemy adresu e-mail. Opinię usuniemy na Twoją prośbę – wystarczy napisać.</li>
<li><strong>Statystyki odwiedzin</strong> – odwiedzona strona, skąd przyszedłeś (np. wyszukiwarka, reklama, link w mailu), rodzaj urządzenia oraz przybliżona lokalizacja (kraj, region, miasto) ustalana przez Cloudflare z adresu IP. Nie zapisujemy adresu IP ani nie używamy do tego plików cookies – rozpoznajemy tylko odwiedziny z tego samego dnia za pomocą skrótu, który codziennie się zmienia i nie pozwala ustalić, kim jesteś. Cel: sprawdzenie, które strony i reklamy działają (art. 6 ust. 1 lit. f RODO). Przy zamówieniu zapisujemy też, skąd przyszedł kupujący.</li>
</ul>
<h2>3. Komu przekazujemy dane</h2>
<p>Dane przekazujemy tylko firmom, które pomagają nam prowadzić sklep:</p>
<ul>
<li><strong>Gelato AS</strong> (Norwegia, EOG) i jej partnerzy drukarscy – druk albumu i wysyłka (dane do wysyłki i plik albumu).</li>
<li><strong>Railway Corporation</strong> – serwer strony i przechowywanie plików do druku.</li>
<li><strong>Supabase Inc.</strong> – baza danych i logowanie (serwery w UE).</li>
<li><strong>Stripe Payments Europe, Ltd.</strong> (Irlandia) – obsługa płatności, jako odrębny administrator danych płatniczych.</li>
<li><strong>Resend Inc.</strong> (USA, Data Privacy Framework / standardowe klauzule umowne) – wysyłka e-maili z potwierdzeniami i odpowiedziami.</li>
<li><strong>Cloudflare Inc.</strong> – obsługa domeny, ochrona strony i przekazywanie poczty na adres sklepu.</li>
<li><strong>Telegram</strong> – powiadomienia dla obsługi sklepu o nowych zamówieniach i wiadomościach (imię, e-mail, treść wiadomości).</li>
</ul>
<p>Jeżeli dane trafiają poza Europejski Obszar Gospodarczy, odbywa się to na podstawie standardowych klauzul umownych Komisji Europejskiej lub programu Data Privacy Framework.</p>
<h2>4. Jak długo przechowujemy dane</h2>
<ul>
<li>Dane konta – do usunięcia konta.</li>
<li>Pliki albumów, które nie zostały zamówione – do 60 dni od wygenerowania, potem są usuwane automatycznie.</li>
<li>Pliki do druku z opłaconych zamówień – do 180 dni (na wypadek reklamacji i ponownego druku), potem są usuwane automatycznie.</li>
<li>Dane zamówień – przez okres wymagany przepisami podatkowymi i przedawnienia roszczeń (zwykle 5–6 lat).</li>
<li>Wiadomości z formularza – do zakończenia sprawy, nie dłużej niż 3 lata.</li>
<li>Newsletter – do wypisania się; potem przechowujemy tylko informację o wypisie i zgodzie (na wypadek pytań o jej udzielenie).</li>
<li>Statystyki odwiedzin – 13 miesięcy, potem są usuwane automatycznie.</li>
<li>Opinie i zdjęcia albumów – do czasu usunięcia na Twoją prośbę albo zamknięcia sklepu.</li>
</ul>
<h2>5. Twoje prawa</h2>
<p>Masz prawo dostępu do danych, ich sprostowania, usunięcia, ograniczenia przetwarzania, przeniesienia oraz sprzeciwu. Napisz na ${s.email}. Możesz też złożyć skargę do Prezesa Urzędu Ochrony Danych Osobowych (ul. Stawki 2, 00-193 Warszawa).</p>
<p>Podanie danych jest dobrowolne, ale bez danych do wysyłki nie zrealizujemy zamówienia.</p>
<h2>6. Pliki cookies i pamięć przeglądarki</h2>
<p>Szczegóły w <a href="/polityka-cookies">Polityce cookies</a>.</p>`,
  },

  '/polityka-cookies': {
    title: 'Polityka cookies',
    body: (s) => `
<p>Obowiązuje od ${s.effectiveDate}.</p>
<h2>Co zapisujemy w Twojej przeglądarce</h2>
<p>Sklep korzysta tylko z niezbędnej pamięci przeglądarki (localStorage i IndexedDB) i niezbędnych plików cookies, bez których strona nie działałaby poprawnie:</p>
<ul>
<li><strong>Projekt albumu</strong> – układ stron, teksty i Twoje zdjęcia, żeby projekt nie zniknął po zamknięciu karty.</li>
<li><strong>Koszyk</strong> – lista albumów dodanych do koszyka.</li>
<li><strong>Sesja logowania</strong> – informacja o zalogowaniu (Supabase).</li>
<li><strong>Kod rabatowy z linku</strong> – jeśli wejdziesz przez link z kodem (np. z newslettera), zapamiętujemy go, żeby wpisał się sam w koszyku.</li>
<li><strong>Źródło wejścia</strong> – na czas otwartej karty (sessionStorage) zapamiętujemy, skąd przyszedłeś (np. link w mailu), żeby przypisać zamówienie do właściwego źródła.</li>
<li><strong>Newsletter</strong> – informacja, że już się zapisałeś albo zamknąłeś okienko zapisu, żeby nie pokazywać go ponownie.</li>
</ul>
<p>Nie używamy plików cookies reklamowych ani analitycznych. Statystyki odwiedzin działają bez cookies (szczegóły w <a href="/polityka-prywatnosci">Polityce prywatności</a>). Jeżeli to się zmieni, poprosimy o zgodę i zaktualizujemy tę stronę.</p>
<h2>Jak usunąć dane</h2>
<p>Możesz je usunąć w ustawieniach przeglądarki (czyszczenie danych witryny). Uwaga: usunie to też niezamówiony projekt albumu.</p>
<p>Pytania: ${s.email}.</p>`,
  },

  '/zwroty-i-reklamacje': {
    title: 'Zwroty i reklamacje',
    body: (s) => `
<h2>Zwroty – brak możliwości zwrotu</h2>
<p>Każdy album jest <strong>produktem personalizowanym</strong>: drukujemy go na zamówienie z Twoich zdjęć, tekstów i układu. Dlatego – zgodnie z art. 38 ust. 1 pkt 3 ustawy o prawach konsumenta – <strong>nie przysługuje prawo odstąpienia od umowy (14-dniowy zwrot)</strong>.</p>
<p>Zanim zamówisz, obejrzyj album w podglądzie w edytorze i zwróć uwagę na ostrzeżenia o jakości zdjęć i zbyt długim tekście.</p>
<h2>Reklamacje – gdy coś jest nie tak z albumem</h2>
<p>Jeżeli album dotarł uszkodzony, ma wadę druku lub oprawy albo wygląda inaczej niż zatwierdzony projekt – zgłoś to. Odpowiadamy za zgodność albumu z umową przez 2 lata od dostarczenia.</p>
<h3>Jak zgłosić reklamację</h3>
<ol>
<li>Napisz przez <a href="/kontakt">formularz kontaktowy</a> (temat „Reklamacja”) albo na ${s.email}.</li>
<li>Podaj numer zamówienia i opisz problem.</li>
<li>Dołącz zdjęcia wady i – przy uszkodzeniu w transporcie – zdjęcia paczki.</li>
</ol>
<p>Odpowiadamy w ciągu 14 dni. Gdy reklamacja jest zasadna, drukujemy album ponownie bez opłat, a jeśli to niemożliwe – obniżamy cenę lub zwracamy pieniądze.</p>
<h3>Czego nie obejmuje reklamacja</h3>
<ul>
<li>niskiej jakości zdjęć przesłanych przez Ciebie (edytor ostrzega przed takimi zdjęciami),</li>
<li>literówek i błędów w tekstach wpisanych przez Ciebie,</li>
<li>niewielkich różnic kolorów między ekranem a wydrukiem.</li>
</ul>`,
  },

  '/dostawa': {
    title: 'Dostawa',
    body: (s) => `
<h2>Jak powstaje i dociera album</h2>
<p>Po opłaceniu zamówienia Twój album trafia do druku u naszego partnera drukarskiego (Gelato), w drukarni możliwie blisko adresu dostawy. Gotowy album wysyłamy kurierem lub pocztą na podany adres.</p>
<h2>Czas realizacji</h2>
<p>${s.shipDays.charAt(0).toUpperCase() + s.shipDays.slice(1)}. Numer przesyłki wyślemy e-mailem, gdy tylko album zostanie nadany.</p>
<p class="small">${s.shipNote}</p>
<h2>Gdzie wysyłamy</h2>
<p>Do Polski i większości krajów Europy: wszystkie kraje Unii Europejskiej oraz Norwegia, Szwajcaria i Wielka Brytania. Przy wysyłce poza UE odbiorca może zapłacić cło lub podatek importowy.</p>
<h2>Koszt dostawy</h2>
<p>Koszt dostawy widzisz w koszyku przed zapłatą.</p>
<h2>Uszkodzona paczka</h2>
<p>Jeżeli paczka jest uszkodzona, zrób jej zdjęcia i – jeśli możesz – spisz protokół szkody z kurierem. Potem zgłoś reklamację na stronie <a href="/zwroty-i-reklamacje">Zwroty i reklamacje</a>.</p>`,
  },

  '/nota-prawna': {
    title: 'Nota prawna',
    body: (s) => `
<h2>Właściciel serwisu</h2>
${sellerBlock(s)}
<h2>Prawa autorskie</h2>
<p>Treści, grafiki, wzory okładek, naklejki i kod serwisu ${s.shopName} są chronione prawem autorskim. Można z nich korzystać wyłącznie w ramach zamawiania albumów w sklepie.</p>
<p>Zdjęcia i teksty dodane przez Klienta do projektu należą do Klienta lub osób, od których Klient uzyskał zgodę.</p>
<h2>Kontakt</h2>
<p>${s.email} · <a href="/kontakt">formularz kontaktowy</a></p>`,
  },
};

function render() {
  const root = document.getElementById('legalRoot');
  if (!root) return;
  const path = (window.PT_ROUTE || location.pathname).replace(/\/$/, '');
  const doc = DOCS[path] || DOCS['/regulamin'];
  document.title = `${doc.title} – PatternTo`;
  const nav = window.PT.LEGAL_LINKS.map(([href, label]) => `<a href="${href}"${href === path ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  root.innerHTML = `<h1>${doc.title}</h1><nav class="legal-nav" aria-label="Dokumenty">${nav}</nav><div class="prose prose-paper">${doc.body(S())}</div>`;
}

window.PTLegal = { render };
window.PT.getConfig().then((cfg) => { if (cfg.contactEmail) window.PT_CONTACT_EMAIL = cfg.contactEmail; render(); });
render();
})();
