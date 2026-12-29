/* Wrzucanie wielu plików naraz: co jest czym (bez DOM, testowane w testy/) i okno, w którym człowiek to zatwierdza. */
(function (g) {
  const O = (g.OSD = g.OSD || {});
  const RODZAJE = [
    ['skan', 'Skan „Dane do zgłoszenia”'], ['zgloszenie', 'Podpisane zgłoszenie (skan)'], ['pelnKlient', 'Pełnomocnictwo klienta'], ['pelnFirma', 'Pełnomocnictwo firmowe'], ['sep', 'Uprawnienia SEP'],
    ['falownik', 'Karta lub certyfikat falownika'], ['magazyn', 'Karta magazynu energii'], ['modul', 'Karta modułów PV'], ['integrator', 'Karta integratora'], ['schemat', 'Schemat instalacji'], ['umowa', 'Umowa sprzedaży energii'],
  ];
  // Bez wielkości liter, polskich znaków i odstępów; j, l i 1 to i, bo odczyt skanu często je myli
  const luzno = s => String(s || '').replace(/ł/g, 'l').replace(/Ł/g, 'L').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/[jl1]/g, 'i');
  const ile = (t, wzory) => wzory.reduce((a, w) => a + t.split(luzno(w)).length - 1, 0);
  const KARTY = {
    falownik: ['falownik', 'inwerter', 'inverter', 'certificate of conformity', 'jednostki wytwórcze', 'MPPT'],
    magazyn: ['magazyn energii', 'magazynowania energii', 'akumulator', 'LiFePO4', 'zasobnik', 'głębokość rozładowania', 'battery system'],
    modul: ['fotowoltaicz', 'PV module', 'half-cell', 'TOPCon', 'moduły PV', 'monokrystal', 'ogniw'],
    integrator: ['Smart EMS', 'integrator', 'zarządzania energią', 'energy management'],
  };
  const NAZWY = { falownik: ['falownik', 'inwerter', 'certyfikat'], magazyn: ['magazyn', 'bateri'], modul: ['modul', 'panel'], integrator: ['integrator', 'EMS'] };

  /* { tekst, druk, zKomputera } z ocr.js, nazwiska osób zgłaszających i instalatorów -> { rodzaj, uwaga }; rodzaj '' = nie wiadomo */
  O.rodzajPliku = (nazwa, { tekst = '', druk = false, zKomputera = false } = {}, osoby = [], instalatorzy = []) => {
    const t = luzno(tekst), n = luzno(nazwa), ma = (...w) => ile(t, w) > 0, wNazwie = (...w) => ile(n, w) > 0;
    const nazwisko = l => l.some(o => wNazwie(o.trim().split(/\s+/).pop() || '\n'));
    const w = (rodzaj, uwaga = '') => ({ rodzaj, uwaga });
    if (druk) return w('skan');
    if (ma('wypełnij drukowanymi literami', 'dane wnioskodawcy', 'przyłączenia mikroinstalacji do sieci') || (!t && wNazwie('zgłoszenie energa', 'podpisane zgłoszenie'))) return w('zgloszenie', zKomputera ? 'To plik z komputera, a nie skan. Sprawdź, czy są na nim podpisy.' : '');
    if (ma('pełnomocnictwo', 'upoważniam firmę') || (!t && wNazwie('pełnomocnictwo'))) {
      const firma = ile(t, ['naszych klientów', 'prezes', 'udzielam pełnomocnictwa pracownikowi']) - 2 * ile(t, ['upoważniam firmę', 'podpis klienta', 'nr dowodu osobistego']);
      return w(wNazwie('klient') ? 'pelnKlient' : firma > 0 || (firma === 0 && nazwisko(osoby)) || wNazwie('firmowe') ? 'pelnFirma' : 'pelnKlient');
    }
    if (ma('świadectwo kwalifikacyjne', 'komisja kwalifikacyjna', 'SEP D1', 'SEP E1') || (ma('eksploatac') && ma('dozor')) || /(^|[^a-z])sep([^a-z]|$)/i.test(nazwa)) return w('sep');
    if (!t && wNazwie('dane do zgłoszenia')) return w('skan');
    // Karty: liczba charakterystycznych słów, mocniej licząc modele z biblioteki i nazwę pliku
    const punkty = Object.keys(KARTY).map(r => [r, ile(t, KARTY[r]) * (r === 'integrator' ? 2 : 1) + 12 * ile(n, NAZWY[r]) + (r === 'modul' ? 0 : 6 * O.katalog[r].filter(x => ma(r === 'integrator' ? x.typ : x.model)).length)]).sort((a, b) => b[1] - a[1]);
    if (punkty[0][1] >= 3 && punkty[0][1] > punkty[1][1]) return w(punkty[0][0]);
    if (wNazwie('schemat')) return w('schemat');
    if (instalatorzy.length && nazwisko(instalatorzy)) return w('sep');
    return w('', 'Nie wiadomo, co to jest. Wybierz z listy.');
  };

  /* lista: [{ nazwa, bajty, rodzaj, uwaga, wBib }]; wiele = skany różnych klientów, z każdego powstanie sprawa. Zwraca listę z wybranym rodzajem albo null. */
  O.oknoPlikow = (lista, wiele = false) => new Promise(ok => {
    const { el, guzik, wybor, pokazPlik } = O.ui, blad = el('p', { className: 'kom blad' });
    const wybrane = lista.map(p => (p.wBib || (wiele && p.rodzaj !== 'skan') ? '' : p.rodzaj)), zapisz = el('button', { className: 'glowny' });
    const opcje = [['', 'nie dodawaj'], ...(wiele ? RODZAJE.slice(0, 1) : RODZAJE)];
    const ilu = () => wybrane.filter(Boolean).length;
    const podpis = () => { zapisz.textContent = wiele ? 'Utwórz sprawy (' + ilu() + ')' : 'Dodaj do sprawy (' + ilu() + ')'; zapisz.disabled = !ilu(); };
    let wynik = null;
    const f = el('form', { onsubmit: e => {
      e.preventDefault();
      if (!wiele && wybrane.filter(x => x === 'skan').length > 1) { blad.textContent = 'Jedna sprawa ma jeden skan „Dane do zgłoszenia”. Skany kilku klientów wrzuć na liście spraw.'; return; }
      wynik = lista.map((p, i) => ({ ...p, rodzaj: wybrane[i] })).filter(p => p.rodzaj); d.close();
    } }, el('h2', { textContent: wiele ? 'Skany kilku klientów' : 'Sprawdź, co jest czym' }),
      el('p', { className: 'opis', textContent: wiele ? 'Z każdego skanu „Dane do zgłoszenia” powstanie osobna sprawa, a dane odczytają się po kolei. Pełnomocnictwa i pozostałe pliki dodasz w sprawie danego klienta.' : 'Aplikacja rozpoznała pliki po treści. Popraw, jeśli coś się nie zgadza.' }),
      el('ul', { className: 'wrzucone' }, lista.map((p, i) => {
        const s = wybor(opcje, wybrane[i], () => { wybrane[i] = s.value; blad.textContent = ''; podpis(); });
        s.ariaLabel = 'Czym jest ' + p.nazwa;
        const uwaga = p.wBib ? 'Jest już w Bibliotece. Dodaj go tylko wtedy, gdy mimo to brakuje go w sprawie.' : wiele && p.rodzaj !== 'skan' ? 'Dodaj go później w sprawie klienta.' : p.uwaga;
        return el('li', {}, guzik(p.nazwa, () => pokazPlik(p.bajty, p.nazwa), 'odnosnik'), s, uwaga && el('p', { className: 'kom' + (p.wBib ? ' dobrze' : ''), textContent: uwaga }));
      })), blad, el('menu', {}, guzik('Anuluj', () => d.close()), zapisz));
    podpis();
    const d = el('dialog', { className: 'szeroki' }, f);
    d.onclose = () => { d.remove(); ok(wynik); };
    document.body.append(d); d.showModal();
  });
  O.NAZWY_PLIKOW = Object.fromEntries(RODZAJE);
})(globalThis);
