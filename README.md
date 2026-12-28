# Zgłoszenia OSD (Energa)

Aplikacja w jednym pliku HTML. Działa w Chrome lub Edge bez internetu, serwera i instalacji.

## Uruchomienie

1. Otwórz `dist/Zgloszenia-OSD.html`. Obok powinien leżeć `profil-firmy.js`, z którego przy pierwszym uruchomieniu powstaje Biblioteka.
2. Kliknij **Wybierz folder** i wskaż miejsce na sprawy, np. zasób sieciowy. Przeglądarka blokuje foldery systemowe, m.in. AppData.
3. W **Bibliotece** dodaj raz: pełnomocnictwo firmowe, uprawnienia SEP i karty katalogowe. Dołączą się do każdej pasującej sprawy.

Przeglądarka pamięta folder, ale po ponownym otwarciu może poprosić o zgodę jednym kliknięciem.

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
```

Nowa wersja formularza: `node narzedzia/przygotuj-szablon.cjs "<plik.pdf>"`, potem testy. Jeśli Energa zmieni nazwy pól, trzeba poprawić `mapa()` w `logika.js`.

## Poufność

Aplikacja nie łączy się z siecią (blokuje to też CSP w pliku HTML) i zapisuje dane tylko we wskazanym folderze. PESEL klienta nie jest zapisywany w `sprawa.json`, ale widać go na skanach. O dostępie do folderu decydują uprawnienia zasobu, na którym leży. Katalogi `dist/` i `szablon/` są w `.gitignore`.

## Ograniczenia

- tylko Energa, wzór formularza od 15.07.2026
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
