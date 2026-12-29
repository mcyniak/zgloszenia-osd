# Zgłoszenia OSD (Energa)

Aplikacja w jednym pliku HTML. Działa w Chrome lub Edge bez internetu, serwera i instalacji.

## Uruchomienie

1. Otwórz `dist/Zgloszenia-OSD.html`. Obok powinien leżeć `profil-firmy.js`, z którego przy pierwszym uruchomieniu powstaje Biblioteka.
2. Kliknij **Wybierz folder** i wskaż miejsce na sprawy, np. zasób sieciowy. Przeglądarka blokuje foldery systemowe, m.in. AppData. Program z dysku sieciowego otwieraj przez literę dysku (`Z:\…`), bo spod adresu `\\serwer\…` Chrome nie pozwala zapisywać.
3. Upuść na listę spraw pliki klienta, kilka naraz albo cały folder. Aplikacja rozpozna, co jest czym, i poprosi o potwierdzenie. Skany „Dane do zgłoszenia” kilku klientów utworzą kilka spraw, które odczytają się po kolei.
4. Karty katalogowe, pełnomocnictwo firmowe i uprawnienia SEP dodaje się raz, w sprawie albo w **Bibliotece**. Potem dołączają się same do każdej pasującej sprawy.

Przeglądarka pamięta folder, ale po ponownym otwarciu może poprosić o zgodę jednym kliknięciem.

Pracownicy otwierają aplikację ze strony https://mcyniak.github.io/narzedzia/zgloszenia-osd/. Jest tam sam program, bez `profil-firmy.js`: osoby, karty i sprawy bierze ze wskazanego folderu. Nową wersję wgrywa `dodaj-osd.mjs` w repozytorium `narzedzia`.

## Ekran sprawy

Cała sprawa jest na jednym ekranie: pliki klienta, uzupełnienie danych, druk i podpisy, wysyłka. W danych widać tylko pola, których brakuje albo które trzeba sprawdzić; resztę odsłania „Pokaż wszystkie dane”. „Drukuj formularz” zapisuje PDF i otwiera okno druku. Gdy dane zmienią się po wydruku, aplikacja prosi o ponowny wydruk.

## Odczyt skanu

Po dodaniu skanu aplikacja sama czyta druk „Dane do zgłoszenia instalacji do OSD” wypełniony odręcznie. Trwa to około minuty i działa bez internetu: modele są w pliku `odczyt.js` obok aplikacji, a skan nie opuszcza komputera. Wartości trzeba porównać z wycinkami skanu i zatwierdzić. PPE i PESEL z poprawną cyfrą kontrolną są zwinięte jako potwierdzone, a nazwy miejscowości dobiera lista kodów pocztowych. Nazwisko i e-mail często wymagają poprawki.

Bez `odczyt.js` reszta aplikacji działa normalnie, a wrzucone pliki rozpoznaje tylko po nazwie. Przy ręcznym wpisywaniu adresu kod podpowiada miejscowości, a miejscowość kody.

## Układ folderu

```
Sprawy/<data>_<klient>_<kod>/sprawa.json      dane sprawy
                            /Zgloszenie_*.pdf  formularz do podpisu
                            /Pliki/            skany i załączniki sprawy
                            /Do wyslania/      ponumerowane pliki dla Energi
Biblioteka/biblioteka.json, Pliki/             osoby, instalatorzy, urządzenia, stałe dokumenty
```

Sprawę usuwa się, kasując jej folder. Gdy dwie osoby zmienią tę samą sprawę, aplikacja zapyta, którą wersję zostawić.

## Kod

| Plik | Zawartość |
|---|---|
| `src/logika.js` | reguły, walidacja, terminy, mapowanie na pola PDF |
| `src/katalog.js` | urządzenia wbudowane; własne dodaje się w Bibliotece |
| `src/pdf.js` | wypełnianie formularza, scalanie skanów, ZIP |
| `src/odczyt.js` | położenie pól na druku, wybór i sprawdzanie odczytanych wartości |
| `src/ocr.js`, `odczyt-okno.js` | rozpoznawanie pisma w wątkach, okno sprawdzania |
| `src/pliki.js` | rozpoznawanie, czym jest wrzucony plik |
| `src/adresy.js` | podpowiadanie kodów i miejscowości |
| `src/folder.js` | zapis w folderze |
| `src/app.js`, `biblioteka.js`, `ui.js` | interfejs |
| `szablon/` | pusty formularz Energi, wersja od 15.07.2026 |

## Zmiany

```
npm install
npm test                                   # reguły i PDF
npm run build                              # składa dist/Zgloszenia-OSD.html
node narzedzia/wydaj.cjs "<folder roboczy>"  # aktualizuje aplikację w folderze, nie rusza spraw
node testy/przegladarka.cjs <katalog>      # przejście w przeglądarce, fikcyjne dane
node testy/odczyt-przegladarka.cjs <katalog> # odczyt zmyślonego skanu
node testy/wrzucanie-przegladarka.cjs <katalog> # wiele plików naraz, zapamiętywanie kart, adres; katalog poza AppData
```

Nowa wersja formularza: `node narzedzia/przygotuj-szablon.cjs "<plik.pdf>"`, potem testy. Jeśli Energa zmieni nazwy pól, trzeba poprawić `mapa()` w `logika.js`.

## Poufność

Aplikacja nie łączy się z siecią (blokuje to też CSP w pliku HTML) i zapisuje dane tylko we wskazanym folderze. PESEL klienta nie jest zapisywany w `sprawa.json`, ale widać go na skanach. O dostępie do folderu decydują uprawnienia zasobu, na którym leży. Katalogi `dist/`, `szablon/` i `modele/` są w `.gitignore`.

## Ograniczenia

- tylko Energa, wzór formularza od 15.07.2026
- odczyt pisma działa tylko z jednym drukiem i wymaga sprawdzenia przez człowieka
- podpisy i wysyłka poza aplikacją

## Po sklonowaniu z GitHuba

W repozytorium jest sam kod. Szablon formularza i profil firmy powstają lokalnie:

```
npm install
node narzedzia/przygotuj-szablon.cjs "<formularz Energi.pdf>"
pip install onnx numpy
python narzedzia/przygotuj-modele.py        # pobiera modele i listę kodów
node narzedzia/build-odczyt.cjs             # składa dist/odczyt.js
npm run build
node narzedzia/utworz-profil.cjs "<formularz z danymi firmy.pdf>" <data ważności SEP rrrr-mm-dd>
```

## Źródła

Modele: PaddleOCR (Apache 2.0). Biblioteki: ONNX Runtime Web (MIT), PDF.js (Apache 2.0), pdf-lib (MIT). Kody pocztowe: [GeoNames](https://www.geonames.org) (CC BY 4.0).
