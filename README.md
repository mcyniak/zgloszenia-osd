# Zgłoszenia OSD: prototyp (Energa)

Aplikacja w jednym pliku HTML. Działa w Chrome lub Edge bez internetu, serwera i instalacji.

## Uruchomienie

Otwórz `dist/Zgloszenia-OSD.html`. Obok musi leżeć `profil-firmy.js` z danymi firmy, instalatora i osoby zgłaszającej. Na inny komputer przenieś oba pliki.

## Co gdzie jest

| Plik | Zawartość |
|---|---|
| `dist/profil-firmy.js` | stałe dane firmy, instalatora i lista osób z pełnomocnictwem; edycja w Notatniku |
| `src/katalog.js` | urządzenia i certyfikaty |
| `src/logika.js` | reguły, walidacja, mapowanie na pola PDF |
| `src/pdf.js` | wypełnianie formularza, scalanie skanów, ZIP |
| `src/app.js`, `index.html`, `styl.css` | interfejs |
| `szablon/` | pusty formularz Energi, wersja od 15.07.2026 |

## Zmiany

```
npm install
npm test                                   # reguły i PDF
npm run build                              # składa dist/Zgloszenia-OSD.html
node testy/przegladarka.cjs <katalog>      # przejście w przeglądarce, fikcyjne dane
```

Nowa wersja formularza: `node narzedzia/przygotuj-szablon.cjs "<plik.pdf>"`, potem testy. Jeśli Energa zmieni nazwy pól, trzeba poprawić `mapa()` w `logika.js`.

## Poufność

Aplikacja nie łączy się z siecią (blokuje to też CSP w pliku HTML) i sama niczego nie zapisuje. Zapisana sprawa `.osd.json` zawiera dane klienta bez PESEL. Katalogi `dist/` i `szablon/` są w `.gitignore`.

## Ograniczenia

- tylko Energa, jeden magazyn w sprawie
- część XII (sprzedaż energii poza systemem prosumenckim) i XIII do uzupełnienia ręcznie
- skan pisma odręcznego przepisuje człowiek
- podpisy i wysyłka poza aplikacją

## Po sklonowaniu z GitHuba

W repozytorium jest sam kod. Szablon formularza i profil firmy powstają lokalnie:

```
npm install
node narzedzia/przygotuj-szablon.cjs "<formularz Energi.pdf>"
npm run build
node narzedzia/utworz-profil.cjs "<formularz z danymi firmy.pdf>" <data ważności SEP rrrr-mm-dd>
```
