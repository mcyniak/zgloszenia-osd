/* Okno „Sprawdź odczyt”: przy każdym polu wycinek skanu, z którego pochodzi wartość. Nic nie trafia do sprawy bez zatwierdzenia. */
(function (g) {
  const O = (g.OSD = g.OSD || {}), { el, guzik, wybor } = O.ui;

  // [nazwa odczytu, etykieta, kontrolki: [klucz, etykieta, szerokość, cyfry?]]
  const KLIENT = [
    ['nazwa', 'Imię i nazwisko', null, 'Sprawdź litera po literze.'],
    ['adres', 'Adres', [['kod', 'Kod', 1, 1], ['poczta', 'Poczta', 2], ['miejscowosc', 'Miejscowość', 3], ['ulica', 'Ulica', 4], ['nr', 'Nr domu', 1], ['lokal', 'Nr lokalu', 1]]],
    ['ppe', 'Numer PPE'], ['licznik', 'Numer licznika'], ['moc', 'Moc przyłączeniowa [kW]'], ['zabezp', 'Zabezpieczenie'], ['pesel', 'PESEL'],
    ['email', 'E-mail', null, 'Sprawdź litera po literze.'], ['tel', 'Telefon'],
  ];
  const NOWE = [['falownik', 'Falownik'], ['ile', 'Liczba nowych modułów'], ['magazyn', 'Magazyn energii']];
  const STARE = [['moduly', 'Moduły: producent i model'], ['ileStarych', 'Liczba modułów'], ['mocPV', 'Moc instalacji [kW]'], ['staryFalownik', 'Falownik: producent i model']];

  /* { pola, obrazy }, czy w sprawie są już urządzenia -> zatwierdzone wartości albo null */
  O.oknoOdczytu = ({ pola, obrazy }, saUrzadzenia) => new Promise(ok => {
    const wart = structuredClone(Object.fromEntries(Object.entries(pola).map(([k, p]) => [k, p.v])));
    wart.adres ||= { kod: '', poczta: '', miejscowosc: '', ulica: '', nr: '', lokal: '' };
    const pole = (nazwa, et, o, k, cyfry) => el('input', { value: o[k] || '', name: nazwa, ariaLabel: et, className: cyfry ? 'cyfry' : '', oninput: e => { o[k] = e.target.value; } });
    const wiersz = ([n, et, czesci, uwaga]) => {
      const p = pola[n], jest = p.stan !== 'brak';
      let kontrolka;
      if (czesci) kontrolka = el('div', { className: 'siatka' }, czesci.map(([k, e, s, c]) => el('label', { className: 'pole s' + s }, e, pole(n + '.' + k, et + ': ' + e, wart[n], k, c))));
      else if (n === 'falownik' || n === 'magazyn') {
        const l = O.katalog[n], s = wybor([['', jest && !p.model ? 'nie ma w bibliotece: ' + p.v : 'nie dodawaj'], ...l.map(x => [x.id, x.model])], p.model, () => { wart[n + 'Model'] = s.value; });
        s.name = n; s.ariaLabel = et; wart[n + 'Model'] = p.model;
        kontrolka = el('div', { className: 'pole' }, s);
      } else kontrolka = el('div', { className: 'pole' }, pole(n, et, wart, n, ['ppe', 'licznik', 'pesel', 'tel', 'moc'].includes(n)));
      const opis = !jest ? 'Nie udało się odczytać.' : [p.opis, uwaga].filter(Boolean).join(' ');
      return el('div', { className: 'odczyt ' + p.stan }, el('strong', { textContent: et }), el('img', { src: obrazy[n], alt: 'Wycinek skanu: ' + et }), kontrolka,
        opis && el('p', { className: 'kom' + (p.stan === 'ok' ? ' dobrze' : ''), textContent: opis }));
    };
    // Potwierdzone cyfrą kontrolną albo rachunkiem są zwinięte, żeby zostało tylko to, co trzeba porównać
    const pewne = [...KLIENT, ...NOWE, ...STARE].filter(([n]) => pola[n].stan === 'ok'), doSprawdzenia = l => l.filter(([n]) => pola[n].stan !== 'ok').map(wiersz);
    const urz = el('input', { type: 'checkbox', checked: !saUrzadzenia, name: 'urzadzenia' });
    let wynik = null;
    const f = el('form', { onsubmit: e => { e.preventDefault(); wynik = { ...wart, wstawUrzadzenia: urz.checked }; d.close(); } },
      el('h2', { textContent: 'Sprawdź odczyt' }),
      el('p', { className: 'opis', textContent: 'Porównaj każde pole z wycinkiem skanu nad nim. Najłatwiej o pomyłkę w nazwisku i e-mailu.' }),
      pewne.length ? el('details', {}, el('summary', { textContent: 'Potwierdzone, nie trzeba porównywać: ' + pewne.map(([n, et]) => et + ' ' + pola[n].v).join(', ') }), pewne.map(wiersz)) : '',
      doSprawdzenia(KLIENT), el('h3', { textContent: 'Nowa instalacja' }), doSprawdzenia(NOWE), el('h3', { textContent: 'Istniejąca fotowoltaika' }), doSprawdzenia(STARE),
      el('label', { className: 'zaznacz' }, urz, saUrzadzenia ? ' Zastąp urządzenia wpisane już w sprawie' : ' Dodaj urządzenia do sprawy'),
      el('menu', {}, guzik('Odrzuć odczyt', () => d.close()), el('button', { textContent: 'Wstaw do sprawy', className: 'glowny' })));
    const d = el('dialog', { className: 'szeroki okno-odczytu' }, f);
    d.onclose = () => { d.remove(); ok(wynik); };
    document.body.append(d); d.showModal(); d.scrollTop = 0;
  });
})(globalThis);
