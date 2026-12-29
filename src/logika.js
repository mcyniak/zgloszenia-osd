/* Reguły, walidacja i mapowanie na pola PDF. Bez DOM, testowane w testy/. */
(function (g) {
  const O = (g.OSD = g.OSD || {});
  const cyfry = s => String(s || '').replace(/\D/g, '');
  const liczba = v => {
    if (typeof v === 'number') return v;
    const s = String(v ?? '').trim().replace(/\s/g, '').replace(',', '.');
    return /^\d+(\.\d+)?$/.test(s) ? parseFloat(s) : NaN;
  };
  const kw = (x, n = 2) => x.toLocaleString('pl-PL', { minimumFractionDigits: n, maximumFractionDigits: Math.max(n, 3), useGrouping: false });
  const dataPL = iso => (/^\d{4}-\d\d-\d\d$/.test(iso || '') ? iso.split('-').reverse().join('.') : '');
  const dni = (a, b) => Math.round((Date.parse(b + 'T00:00Z') - Date.parse(a + 'T00:00Z')) / 864e5);
  const dzis = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };

  /* Sumy kontrolne */
  const peselOk = s => {
    if (!/^\d{11}$/.test(s)) return false;
    const w = [1, 3, 7, 9, 1, 3, 7, 9, 1, 3];
    return (10 - (w.reduce((a, x, i) => a + x * +s[i], 0) % 10)) % 10 === +s[10];
  };
  const nipOk = s => /^\d{10}$/.test(s) && [6, 5, 7, 2, 3, 4, 5, 6, 7].reduce((a, x, i) => a + x * +s[i], 0) % 11 === +s[9];
  const ppeKontrolna = s17 => (10 - ([...s17].reverse().reduce((a, c, i) => a + +c * (i % 2 ? 1 : 3), 0) % 10)) % 10;
  const ppeOk = s => /^\d{18}$/.test(s) && ppeKontrolna(s.slice(0, 17)) === +s[17];

  const DOTYCZY = [
    ['Check Box19', 'przyłączenia mikroinstalacji z wykorzystaniem instalacji projektowanego obiektu'],
    ['Check Box20', 'przyłączenia mikroinstalacji do instalacji istniejącego obiektu'],
    ['Check Box21', 'przyłączenia mikroinstalacji bezpośrednio do sieci (bez udziału instalacji obiektu)'],
    ['Check Box22', 'przyłączenia mikroinstalacji, której część stanowi magazyn energii elektrycznej'],
    ['Check Box23', 'przyłączenia magazynu energii elektrycznej do przyłączonej mikroinstalacji'],
    ['Check Box60', 'aktualizacji danych przyłączonej mikroinstalacji'],
    ['Check Box61', 'zwiększenia mocy przyłączeniowej istniejącej instalacji'],
  ];
  const STATUSY = [
    ['przygotowanie', 'W przygotowaniu'], ['podpis', 'Do podpisu'], ['wysylka', 'Do wysłania'], ['wyslane', 'Wysłane'],
    ['uzupelnienie', 'Wezwanie do uzupełnienia'], ['przylaczone', 'Przyłączone'], ['zamknieta', 'Zamknięta'],
  ];
  const dodajDni = (iso, n) => new Date(Date.parse(iso + 'T00:00Z') + n * 864e5).toISOString().slice(0, 10);

  /* Najbliższy termin w sprawie albo null */
  const termin = (s, dz = dzis()) => {
    const o = s.obieg, t = (data, tekst) => ({ data, tekst, poTerminie: data < dz, blisko: data >= dz && dni(dz, data) <= 7 });
    if (o.status === 'uzupelnienie') return o.terminUzup ? t(o.terminUzup, 'uzupełnić do') : null;
    if (o.status === 'wyslane') return o.wyslano ? t(dodajDni(o.wyslano, 30), '30 dni mija') : null;
    // Termin rozpoczęcia musi przypadać co najmniej 30 dni po dostarczeniu zgłoszenia
    if (['przygotowanie', 'podpis', 'wysylka'].includes(o.status)) return s.zgl.termin ? t(dodajDni(s.zgl.termin, -30), 'wysłać do') : null;
    return null;
  };

  /* Biblioteka: osoby, instalatorzy, własne urządzenia i stałe dokumenty */
  const pustaBiblioteka = (profil = {}) => {
    const k = profil.kontakt, i = profil.instalator, pel = profil.pelnomocnicy || [];
    const osoba = (x, ma) => ({ nazwa: '', email: '', tel: '', forma: '', ...x, pelnomocnictwo: ma, pliki: [] });
    const zgl = k && k.nazwa ? [osoba(k, pel.includes(k.nazwa))] : [];
    for (const n of pel) if (!zgl.some(z => z.nazwa === n)) zgl.push(osoba({ nazwa: n }, true));
    return { wersja: 1, zglaszajacy: zgl, instalatorzy: i && i.nazwa ? [{ ...nowaSprawa().instalator, ...i, pliki: [] }] : [], urzadzenia: [], karty: {} };
  };
  const ustawKatalog = bib => {
    const k = Object.fromEntries(Object.entries(O.katalogBazowy).map(([r, l]) => [r, [...l]]));
    for (const u of bib.urzadzenia) {
      if (!k[u.rodzaj]) continue;
      const n = k[u.rodzaj].findIndex(x => x.id === u.id);
      if (n < 0) k[u.rodzaj].push(u); else k[u.rodzaj][n] = u;
    }
    O.katalog = k;
  };
  const taSama = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
  const pelnomocnicy = bib => bib.zglaszajacy.filter(z => z.pelnomocnictwo).map(z => z.nazwa);
  /* Dokumenty z biblioteki pasujące do sprawy: { miejsce: { pliki, brak } } */
  const zBiblioteki = (s, bib) => {
    const wynik = {}, dodaj = (id, pliki, brak = []) => {
      const w = (wynik[id] ||= { pliki: [], brak: [] });
      for (const p of pliki) if (!w.pliki.some(x => x.plik === p.plik)) w.pliki.push(p);
      w.brak.push(...brak);
    };
    const osoba = bib.zglaszajacy.find(z => taSama(z.nazwa, s.kontakt.nazwa)), inst = bib.instalatorzy.find(z => taSama(z.nazwa, s.instalator.nazwa));
    if (osoba?.pliki.length) dodaj('pelnFirma', osoba.pliki);
    if (inst?.pliki.length) dodaj('sep', inst.pliki);
    for (const u of s.urzadzenia.filter(x => x.status === 'nowy')) {
      const k = (u.model && bib.karty[u.rodzaj + ':' + u.model]) || [];
      dodaj(u.rodzaj, k, k.length ? [] : [u.model || u.opis || 'bez nazwy']);
    }
    const integ = O.katalog.integrator.find(x => taSama(x.producent, s.integrator.producent) && taSama(x.typ, s.integrator.typ));
    const ki = (integ && bib.karty['integrator:' + integ.id]) || [];
    if (ki.length) dodaj('integrator', ki);
    return wynik;
  };

  const POLA_C = ['producent', 'typ', 'technologia', 'mocZ', 'mocL', 'liczba', 'poj', 'spraw', 'lad', 'rozl', 'typFal', 'fazy'];
  const pustyZalC = () => Object.fromEntries(POLA_C.map(k => [k, '']));
  /* Każdy działający magazyn ma osobny Załącznik C, także przy kilku sztukach w jednej pozycji */
  const magazyny = s => s.urzadzenia.flatMap(u => (u.rodzaj === 'magazyn' && u.status !== 'zdemontowany' ? Array(Math.min(20, Math.max(0, Math.floor(liczba(u.ile) || 0)))).fill(u.zalC || pustyZalC()) : []));

  const nowaSprawa = (profil = {}) => ({
    wersja: 1,
    klient: { typ: 'osoba', nazwa: '', id: '', kod: '', poczta: '', miejscowosc: '', ulica: '', nr: '', lokal: '', email: '', tel: '' },
    koresp: { taki: true, adres: '' },
    lok: { taki: true, gmina: '', miejscowosc: '', kod: '', ulica: '', nr: '' },
    siec: { ppe: '', licznik: '', moc: '', zabezp: '', taryfa: 'G', fazy: '1' },
    urzadzenia: [],
    liczenie: 'auto',
    integrator: { producent: '', typ: '' },
    zgl: { tryb: '3', nieruchomosc: 'nieruchomosc', dotyczy: [], termin: '', rozpoczecie: 'dostarczanie', prosument: 'tak', cel: 'Choice4', uwagi: '-', przerwyAw: false, przerwyPl: false, sprzedawca: '', sprzedawcaNazwa: '', postacEl: '' },
    kontakt: { nazwa: '', email: '', tel: '', ...(profil.kontakt || {}) },
    podpis: { miejscowosc: '', data: dzis(), forma: '' },
    instalator: { firma: '', nazwa: '', id: '', ulica: '', nr: '', lokal: '', kod: '', miejscowosc: '', gmina: '', tel: '', email: '', certOze: '', dozor: '', eksploatacja: '', budowlane: '', wazneDo: '', ...(profil.instalator || {}) },
    potw: { dane: false, osd: false, podpis: false, ptpiree: false },
    obieg: { status: 'przygotowanie', wydruk: '', wyslano: '', numer: '', terminUzup: '', notatki: '' },
    jedenSkan: true,
  });

  /* „00-001 Poczta, Wieś 7A” albo „00-001 Miasto, Ulica 7/2” */
  const adresKlienta = k => {
    const nr = k.nr.trim() + (k.lokal.trim() ? '/' + k.lokal.trim() : '');
    const poczta = k.poczta.trim() || k.miejscowosc.trim();
    const m = k.miejscowosc.trim() || poczta;
    const ulica = k.ulica.trim();
    const glowa = (k.kod.trim() + ' ' + poczta).trim();
    const cz = [];
    if (m !== poczta) cz.push(ulica ? m : (m + ' ' + nr).trim());
    if (ulica) cz.push((ulica + ' ' + nr).trim());
    if (!cz.length) return (glowa + ' ' + nr).trim();
    return [glowa, ...cz].filter(Boolean).join(', ');
  };

  /* Łączna moc według uwagi z części V formularza */
  const oblicz = s => {
    const akt = s.urzadzenia.filter(u => u.status !== 'zdemontowany');
    const suma = r => O.zaokr(akt.filter(u => u.rodzaj === r).reduce((a, u) => a + (liczba(u.moc) || 0) * (liczba(u.ile) || 0), 0), 4);
    const sztuk = r => akt.filter(u => u.rodzaj === r).reduce((a, u) => a + (liczba(u.ile) || 0), 0);
    const pv = suma('modul'), fal = suma('falownik'), mag = suma('magazyn');
    const warA = mag <= pv, warB = fal <= pv;
    const auto = mag > 0 && !(warA && warB);
    const wlicz = mag > 0 && (s.liczenie === 'auto' ? auto : s.liczenie === 'tak');
    const ileFal = sztuk('falownik');
    return { pv, fal, mag, warA, warB, auto, wlicz, lacznie: O.zaokr(pv + (wlicz ? mag : 0), 4), ileFal, ileMag: sztuk('magazyn'), integrator: ileFal > 1 };
  };

  const zalaczniki = s => {
    const o = oblicz(s);
    const nowe = r => s.urzadzenia.some(u => u.rodzaj === r && u.status === 'nowy');
    const l = [
      { id: 'zgloszenie', grupa: 'skan', nazwa: 'Podpisane zgłoszenie z załącznikami' },
      { id: 'pelnKlient', grupa: 'skan', nazwa: 'Pełnomocnictwo klienta' },
      { id: 'pelnFirma', grupa: 'skan', nazwa: 'Pełnomocnictwo firmowe osoby zgłaszającej' },
      { id: 'sep', grupa: 'skan', nazwa: 'Uprawnienia SEP instalatora' },
    ];
    const karta = (id, nazwa, plik, uwaga) => l.push({ id, grupa: 'karta', nazwa, plik, uwaga });
    if (nowe('falownik')) karta('falownik', 'Falownik: karta katalogowa i certyfikat', 'falownik_karta_certyfikat', s.potw.ptpiree ? 'Certyfikat niekonieczny, falownik jest w wykazie PTPiREE.' : 'Certyfikat jest potrzebny, jeśli falownika nie ma w wykazie PTPiREE.');
    if (nowe('magazyn')) karta('magazyn', 'Magazyn energii: karta katalogowa', 'magazyn_karta');
    if (nowe('modul')) karta('modul', 'Moduły PV: karta katalogowa', 'moduly_karta');
    if (o.integrator) karta('integrator', 'Integrator: karta katalogowa', 'integrator_karta');
    if (s.siec.taryfa === 'BC2') karta('schemat', 'Schemat instalacji elektrycznej', 'schemat');
    if (s.zgl.prosument === 'nie') l.push({ id: 'umowa', grupa: 'karta', nazwa: 'Umowa sprzedaży energii', plik: 'umowa_sprzedazy', uwaga: 'Potrzebna tylko, jeśli jest już podpisana.', opcjonalny: true });
    return l;
  };

  /* Zwraca [{ poziom: 'blad' | 'uwaga', krok, pole, tekst }] */
  const sprawdz = (s, profil = {}) => {
    const w = [], k = s.klient, i = s.instalator, o = oblicz(s);
    const B = (krok, pole, tekst) => w.push({ poziom: 'blad', krok, pole, tekst });
    const U = (krok, pole, tekst) => w.push({ poziom: 'uwaga', krok, pole, tekst });
    const wym = (krok, pole, v, nazwa) => {
      if (String(v ?? '').trim()) return true;
      B(krok, pole, 'Uzupełnij: ' + nazwa);
      return false;
    };
    const kod = (krok, pole, v) => {
      if (wym(krok, pole, v, 'kod pocztowy') && !/^\d\d-\d{3}$/.test(v.trim())) B(krok, pole, 'Kod pocztowy ma mieć postać 00-000');
    };
    const mail = (krok, pole, v, kto) => {
      if (!v.trim()) U(krok, pole, 'Brak adresu e-mail (' + kto + ')');
      else if (!/^[^\s@,;]+@[^\s@,;]+\.[a-z]{2,}$/i.test(v.trim())) B(krok, pole, 'Nieprawidłowy adres e-mail (' + kto + ')');
    };
    const tel = (krok, pole, v, kto) => {
      if (!v.trim()) U(krok, pole, 'Brak telefonu (' + kto + ')');
      else if (!/^(48)?\d{9}$/.test(cyfry(v))) B(krok, pole, 'Telefon ma mieć 9 cyfr (' + kto + ')');
    };

    /* Krok 1: klient */
    wym(1, 'klient.nazwa', k.nazwa, k.typ === 'firma' ? 'nazwa firmy' : 'imię i nazwisko');
    if (k.id.trim()) {
      const c = cyfry(k.id);
      if (k.typ === 'firma' ? !nipOk(c) : !peselOk(c)) B(1, 'klient.id', (k.typ === 'firma' ? 'NIP' : 'PESEL') + ' ma błędną cyfrę kontrolną lub długość. Porównaj ze skanem.');
    }
    kod(1, 'klient.kod', k.kod);
    wym(1, 'klient.miejscowosc', k.miejscowosc, 'miejscowość');
    wym(1, 'klient.nr', k.nr, 'numer domu');
    mail(1, 'klient.email', k.email, 'klient');
    tel(1, 'klient.tel', k.tel, 'klient');
    if (!s.koresp.taki) wym(1, 'koresp.adres', s.koresp.adres, 'adres korespondencyjny');
    if (!s.lok.taki) {
      wym(1, 'lok.gmina', s.lok.gmina, 'gmina');
      wym(1, 'lok.miejscowosc', s.lok.miejscowosc, 'miejscowość instalacji');
      kod(1, 'lok.kod', s.lok.kod);
      wym(1, 'lok.nr', s.lok.nr, 'numer budynku lub działki');
    }
    const ppe = cyfry(s.siec.ppe);
    if (s.siec.ppe.trim()) {
      if (ppe.length !== 18) B(1, 'siec.ppe', 'Numer PPE ma mieć 18 cyfr, jest ' + ppe.length);
      else if (!ppeOk(ppe)) B(1, 'siec.ppe', 'Numer PPE ma błędną cyfrę kontrolną. Porównaj ze skanem.');
      else if (!ppe.startsWith('590243')) U(1, 'siec.ppe', 'Numer PPE nie zaczyna się od 590243. Sprawdź, czy to na pewno sieć Energi.');
    } else if (s.siec.licznik.trim()) U(1, 'siec.ppe', 'Brak PPE, do formularza trafi numer licznika.');
    else B(1, 'siec.ppe', 'Uzupełnij: numer PPE lub numer licznika');
    const mp = liczba(s.siec.moc);
    if (!String(s.siec.moc).trim()) U(1, 'siec.moc', 'Bez mocy przyłączeniowej nie da się sprawdzić, czy wystarczy zgłoszenie.');
    else if (!(mp > 0)) B(1, 'siec.moc', 'Moc przyłączeniowa ma być liczbą');
    if (!s.potw.dane) U(1, 'potw.dane', 'Nie potwierdzono zgodności nazwiska i PESEL/NIP z pełnomocnictwem klienta.');
    if (!s.potw.osd) U(1, 'potw.osd', 'Nie potwierdzono, że na pełnomocnictwie zaznaczono Energę.');
    if (!s.potw.podpis) U(1, 'potw.podpis', 'Nie potwierdzono podpisu i daty na pełnomocnictwie klienta.');

    /* Krok 2: urządzenia */
    const akt = s.urzadzenia.filter(u => u.status !== 'zdemontowany');
    const zdem = s.urzadzenia.length - akt.length;
    if (!akt.some(u => u.rodzaj === 'modul')) B(2, 'urzadzenia', 'Dodaj moduły PV (nowe lub istniejące)');
    if (!akt.some(u => u.rodzaj === 'falownik')) B(2, 'urzadzenia', 'Dodaj falownik');
    if (akt.length > 8) B(2, 'urzadzenia', 'Formularz mieści 8 działających pozycji, jest ' + akt.length);
    if (zdem > 4) B(2, 'urzadzenia', 'Formularz mieści 4 zdemontowane pozycje, jest ' + zdem);
    s.urzadzenia.forEach((u, n) => {
      const p = 'urzadzenia.' + n, poz = 'Pozycja ' + (n + 1) + ': ';
      const m = liczba(u.moc), il = liczba(u.ile);
      if (!u.opis.trim()) B(2, p + '.opis', poz + 'wpisz producenta i model');
      if (!(m > 0 && m <= 100)) B(2, p + '.moc', poz + 'podaj moc jednej sztuki w kW');
      else if (u.rodzaj === 'modul' && m > 1) B(2, p + '.moc', poz + 'moc jednego modułu wygląda na podaną za cały zestaw albo w W');
      if (!(Number.isInteger(il) && il > 0 && il <= 1000)) B(2, p + '.ile', poz + 'podaj liczbę sztuk');
    });
    if (o.lacznie > 50) B(2, 'lacznie', 'Łączna moc ' + kw(o.lacznie) + ' kW przekracza 50 kW, to nie jest mikroinstalacja');
    else if (mp > 0 && o.lacznie > mp) U(2, 'lacznie', 'Łączna moc ' + kw(o.lacznie) + ' kW jest większa od mocy przyłączeniowej ' + kw(mp) + ' kW. Zwykłe zgłoszenie może nie wystarczyć.');
    if (o.mag > 0 && s.liczenie !== 'auto' && (s.liczenie === 'tak') !== o.auto) U(2, 'liczenie', 'Ręcznie zmieniono liczenie magazynu, wynik różni się od reguły z formularza.');
    if (o.integrator) {
      wym(2, 'integrator.producent', s.integrator.producent, 'producent integratora (są co najmniej 2 falowniki)');
      wym(2, 'integrator.typ', s.integrator.typ, 'typ integratora');
      const integ = O.katalog.integrator.find(x => taSama(x.typ, s.integrator.typ));
      if (integ?.maks && o.ileFal > integ.maks) U(2, 'integrator.typ', integ.typ + ' obsługuje do ' + integ.maks + ' falowników, w zgłoszeniu jest ' + o.ileFal);
    }
    s.urzadzenia.forEach((u, n) => {
      if (u.rodzaj !== 'magazyn' || u.status === 'zdemontowany') return;
      const c = u.zalC || pustyZalC(), sc = 'urzadzenia.' + n + '.zalC.';
      for (const [p, n] of [['producent', 'producent'], ['typ', 'typ'], ['technologia', 'technologia'], ['typFal', 'typ falownika'], ['fazy', 'liczba faz falownika']]) wym(2, sc + p, c[p], 'Załącznik C, ' + n);
      for (const [p, n] of [['mocZ', 'moc zasobnika'], ['mocL', 'łączna moc'], ['liczba', 'liczba zasobników'], ['poj', 'pojemność'], ['spraw', 'sprawność'], ['lad', 'moc ładowania'], ['rozl', 'moc rozładowania']]) {
        if (!(liczba(c[p]) > 0)) B(2, sc + p, 'Załącznik C: podaj liczbę w polu „' + n + '”');
      }
      const mz = liczba(c.mocZ) * liczba(c.liczba), ml = liczba(c.mocL);
      if (mz > 0 && ml > 0 && Math.abs(mz - ml) > 0.1) U(2, sc + 'mocL', 'Załącznik C: ' + c.liczba + ' × ' + c.mocZ + ' kW nie daje łącznej mocy ' + c.mocL + ' kW');
      if (ml > 0 && liczba(u.moc) > 0 && Math.abs(ml - liczba(u.moc)) > 0.001) U(2, sc + 'mocL', 'Załącznik C: łączna moc różni się od mocy magazynu w tabeli (' + kw(liczba(u.moc)) + ' kW)');
      if (liczba(c.spraw) > 100) B(2, sc + 'spraw', 'Sprawność nie może przekraczać 100%');
      else if (liczba(c.spraw) === 90 && /ECS2900/.test(c.typ)) U(2, sc + 'spraw', 'Karta ECS2900 podaje sprawność ponad 95%. 90% to głębokość rozładowania.');
    });
    const dp = s.podpis.data || dzis();
    if (!s.potw.ptpiree) {
      for (const u of s.urzadzenia.filter(x => x.rodzaj === 'falownik' && x.status === 'nowy' && x.model)) {
        const f = O.katalog.falownik.find(x => x.id === u.model);
        if (!f) continue;
        if (!f.cert) U(2, 'potw.ptpiree', f.model + ': ' + (f.uwaga || 'brak certyfikatu w bibliotece. Sprawdź wykaz PTPiREE.'));
        else if (f.cert.wazny < dp) U(2, 'potw.ptpiree', f.model + ': certyfikat ' + f.cert.nr + ' stracił ważność ' + dataPL(f.cert.wazny) + '. Potrzebny nowszy lub wpis w wykazie PTPiREE.');
        else if (dni(dp, f.cert.wazny) <= 30) U(2, 'potw.ptpiree', f.model + ': certyfikat ' + f.cert.nr + ' wygasa ' + dataPL(f.cert.wazny) + '. Poszukaj nowszego lub sprawdź wykaz PTPiREE.');
        else if (f.cert.oprogramowanie) U(2, 'potw.ptpiree', f.model + ': certyfikat ' + f.cert.nr + ' dotyczy oprogramowania ' + f.cert.oprogramowanie + '. Sprawdź wersję w falowniku.');
      }
    }

    /* Krok 3: zgłoszenie i podpisy */
    if (!s.zgl.dotyczy.length) B(3, 'zgl.dotyczy', 'Zaznacz, czego dotyczy zgłoszenie (część VI)');
    if (wym(3, 'zgl.termin', s.zgl.termin, 'przewidywany termin rozpoczęcia') && dni(dp, s.zgl.termin) < 30) B(3, 'zgl.termin', 'Termin musi przypadać co najmniej 30 dni po dostarczeniu zgłoszenia');
    if (s.zgl.prosument === 'nie' && !s.zgl.sprzedawca) U(3, 'zgl.sprzedawca', 'Klient nie jest prosumentem. Wybierz, komu zaoferuje energię (część XII).');
    if (s.zgl.prosument === 'nie' && s.zgl.sprzedawca) wym(3, 'zgl.sprzedawcaNazwa', s.zgl.sprzedawcaNazwa, 'nazwa sprzedawcy');
    if ((s.zgl.przerwyAw || s.zgl.przerwyPl) && !k.email.trim() && !k.tel.trim()) B(3, 'zgl.przerwy', 'Zgoda na powiadomienia wymaga e-maila lub telefonu klienta');
    if (wym(3, 'kontakt.nazwa', s.kontakt.nazwa, 'osoba zgłaszająca')) {
      const uprawnieni = (profil.pelnomocnicy || []).map(x => x.trim().toLowerCase());
      if (!uprawnieni.includes(s.kontakt.nazwa.trim().toLowerCase())) U(3, 'kontakt.nazwa', s.kontakt.nazwa.trim() + ': brak na liście osób z pełnomocnictwem firmowym do Energi.');
    }
    mail(3, 'kontakt.email', s.kontakt.email, 'osoba zgłaszająca');
    tel(3, 'kontakt.tel', s.kontakt.tel, 'osoba zgłaszająca');
    wym(3, 'podpis.miejscowosc', s.podpis.miejscowosc, 'miejscowość przy podpisach');
    if (wym(3, 'podpis.data', s.podpis.data, 'data przy podpisach') && s.obieg.status === 'przygotowanie' && s.podpis.data < dzis()) U(3, 'podpis.data', 'Data przy podpisach jest wcześniejsza niż dzisiejsza.');
    if (!s.podpis.forma) U(3, 'podpis.forma', 'Nie wybrano formy „zapoznałem/zapoznałam”, trzeba będzie skreślić ręcznie.');
    wym(3, 'instalator.firma', i.firma, 'firma instalatora');
    wym(3, 'instalator.nazwa', i.nazwa, 'imię i nazwisko instalatora');
    const ii = cyfry(i.id);
    if (wym(3, 'instalator.id', i.id, 'PESEL/NIP instalatora') && !nipOk(ii) && !peselOk(ii)) B(3, 'instalator.id', 'PESEL/NIP instalatora jest błędny');
    wym(3, 'instalator.nr', i.nr, 'numer domu instalatora');
    kod(3, 'instalator.kod', i.kod);
    wym(3, 'instalator.miejscowosc', i.miejscowosc, 'miejscowość instalatora');
    mail(3, 'instalator.email', i.email, 'instalator');
    tel(3, 'instalator.tel', i.tel, 'instalator');
    if (!i.certOze.trim() && !i.budowlane.trim() && !(i.dozor.trim() && i.eksploatacja.trim())) B(3, 'instalator.dozor', 'Podaj uprawnienia instalatora: certyfikat OZE, świadectwa D i E albo uprawnienia budowlane');
    if (i.dozor.trim() || i.eksploatacja.trim()) {
      if (!i.wazneDo) U(3, 'instalator.wazneDo', 'Brak daty ważności uprawnień SEP');
      else if (i.wazneDo < dp) B(3, 'instalator.wazneDo', 'Uprawnienia SEP straciły ważność ' + dataPL(i.wazneDo));
    }
    if (s.obieg.status === 'wyslane' && !s.obieg.wyslano) U(5, 'obieg.wyslano', 'Wpisz datę wysłania, aby pilnować 30 dni.');
    if (s.obieg.status === 'uzupelnienie' && !s.obieg.terminUzup) U(5, 'obieg.terminUzup', 'Wpisz termin uzupełnienia z pisma Energi.');
    return w;
  };

  /* Stan sprawy -> wartości pól PDF */
  const mapa = s => {
    const t = {}, l = {}, z = [], r = {}, x = {};
    const k = s.klient, i = s.instalator, o = oblicz(s);
    const ppe = cyfry(s.siec.ppe) || s.siec.licznik.trim();

    // I–IV
    t['Imie_Nazwisko_Nazwa'] = t['Imie_Nazwisko_Nazwa_ośw'] = k.nazwa;
    t['Adres'] = adresKlienta(k);
    t['Adres e-mail'] = k.email;
    t['Nr telefonu'] = k.tel;
    t['Imie_nazwisko_up'] = s.kontakt.nazwa;
    t['Adres_e-mail_up'] = s.kontakt.email;
    t['Nr_telefonu_up'] = s.kontakt.tel;
    if (s.koresp.taki) z.push('Check Box2'); else t['Adres_korespondencyjny'] = s.koresp.adres;
    if (s.lok.taki) z.push('Check Box3');
    else Object.assign(t, { Gmina: s.lok.gmina, Miejscowosc: s.lok.miejscowosc, Kod_pocztowy: s.lok.kod, Ulica: s.lok.ulica, Nr_bud_lok_dz: s.lok.nr });

    // V. Kreska z NOWY skreśla słowo „Nowy”, z ISTN słowo „istniejący”.
    const NOWY = [60, 61, 62, 63, 64, 65, 66, 67], ISTN = [75, 68, 69, 70, 71, 72, 73, 74];
    const wiersz = (u, n) => {
      t['Typ_jednostki_wytw' + n] = u.opis;
      if (liczba(u.moc) > 0) l['Moc_Pi' + n] = [liczba(u.moc), 4];
      if (liczba(u.ile) > 0) l['Ile' + n] = [liczba(u.ile), 0];
    };
    z.push('Check Box10');
    s.urzadzenia.filter(u => u.status !== 'zdemontowany').slice(0, 8).forEach((u, n) => {
      wiersz(u, n + 1);
      x['Text' + (u.status === 'nowy' ? ISTN : NOWY)[n]] = true;
    });
    s.urzadzenia.filter(u => u.status === 'zdemontowany').slice(0, 4).forEach((u, n) => wiersz(u, n + 9));
    if (o.lacznie > 0) l['Łączna_moc'] = [o.lacznie, 4];
    if (o.integrator) Object.assign(t, { Prod_int: s.integrator.producent, Typ_int: s.integrator.typ });

    // VI–XI
    z.push(...s.zgl.dotyczy);
    t['nr_licznika_kod_ppe'] = t['Nr_licznika_kod_ppe_ośw'] = t['Nr_licznika_kod_ppe_inst'] = ppe;
    t['Termin_rozp'] = dataPL(s.zgl.termin);
    if (s.zgl.przerwyAw) z.push('Check Box367');
    if (s.zgl.przerwyPl) z.push('Check Box368');
    if (s.zgl.przerwyAw || s.zgl.przerwyPl) {
      t['Adres e-mail planowane przerwy'] = k.email;
      t['Nr telefonu planowane przerwy'] = k.tel;
    }
    t['Uwagi'] = s.zgl.uwagi;
    r['Group1'] = s.zgl.tryb;
    r['Group4'] = s.siec.fazy;
    r['Group479'] = s.zgl.prosument === 'tak' ? 'Choice1' : '2';
    r['Group2'] = s.zgl.cel;
    if (s.zgl.prosument === 'nie' && s.zgl.sprzedawca) {
      r['Group3'] = s.zgl.sprzedawca;
      t[s.zgl.sprzedawca === 'Choice1' ? 'Sprzedawca' : 'Sprzedawca_zobowiazany'] = s.zgl.sprzedawcaNazwa;
    }

    // Załączniki A i B, daty
    const d = dataPL(s.podpis.data), m = s.podpis.miejscowosc;
    t['data1'] = t['data20'] = t['data30'] = d;
    t['miejscowosc_zgl_ośw'] = t['miejscowosc_inst'] = m;
    const kp = i.kod.trim().split('-');
    Object.assign(t, {
      'Nazwa firmy inst': i.firma, 'Imie_nazwisko_inst': i.nazwa, 'PESEL_NIP_inst': cyfry(i.id).slice(0, 11),
      'Ulica_inst': i.ulica, 'Nr_d_inst': i.nr, 'Nr_l_inst': i.lokal,
      'Kod_p1_inst': (kp[0] || '').slice(0, 2), 'Kod_p2_inst': (kp[1] || '').slice(0, 3),
      'Miasto_inst': i.miejscowosc, 'Gmina_inst': i.gmina, 'Nr_tel_inst': i.tel, 'Adres e-mail_ins': i.email,
      'nr_certyfikatu': i.certOze, 'nr_upr_doz': i.dozor, 'nr_upr_eksp': i.eksploatacja, 'nr_upr_bud': i.budowlane,
    });

    // Załączniki C: pierwszy na stronie 11, kolejne jako dodatkowe strony
    const p = v => String(v).replace('.', ','), mag = magazyny(s);
    const [pierwszy, ...dodatkoweC] = mag.map((c, n) => ({
        'Text9': String(n + 1), 'Text10': String(mag.length), 'Prod_zaso': c.producent, 'Typ_zasob': c.typ, 'Technologia_mag': c.technologia,
        'Moc_znam': p(c.mocZ), 'Łączna_moc_mag': p(c.mocL), 'Liczba_zasob': p(c.liczba), 'Pojemność_mag': p(c.poj),
        'Znam_spraw': p(c.spraw), 'Max_moc_mag': p(c.lad), 'Max_moc_rozł': p(c.rozl),
        'Typ_falow_mag': c.typFal, 'Liczba_faz_falow': p(c.fazy), 'Miejscowość_magazyn': m, 'data40': d,
    }));
    Object.assign(t, pierwszy);

    // Skreślenia „*”. Gwiazdka na końcu klucza oznacza całą grupę pól:
    // Text14.* to słowa „wniosek/wnioskodawca”, Text15.* to „zgłoszenie/zgłaszający”.
    if (s.zgl.tryb === '3') x['Text14.*'] = true;
    if (s.zgl.tryb === '4') x['Text15.*'] = true;
    if (k.typ === 'osoba') x['Text17'] = x['Text91'] = true; // „nazwa podmiotu”
    else x['Text16'] = x['Text90'] = true; // „imię i nazwisko”
    for (const [w, p] of [['nieruchomosc', 'Text23'], ['obiekt', 'Text24'], ['lokal', 'Text25']]) if (w !== s.zgl.nieruchomosc) x[p] = true;
    x[s.zgl.rozpoczecie === 'dostarczanie' ? 'Text3' : 'Text8'] = true;
    x['Text4'] = x['Text1'] = true; // „upoważnienie”, bo działamy na podstawie pełnomocnictwa
    if (s.podpis.forma) x[s.podpis.forma === 'm' ? 'Text7' : 'Text6'] = true;
    if (s.zgl.postacEl) x[s.zgl.postacEl === 'tak' ? 'Text29' : 'Text28'] = true; // część XIII
    return { teksty: t, liczby: l, zaznacz: z, radio: r, skresl: x, dodatkoweC };
  };

  Object.assign(O, { cyfry, liczba, kw, dataPL, dni, dzis, peselOk, nipOk, ppeOk, ppeKontrolna, DOTYCZY, STATUSY, dodajDni, termin, pustyZalC, magazyny, pustaBiblioteka, ustawKatalog, pelnomocnicy, zBiblioteki, nowaSprawa, adresKlienta, oblicz, zalaczniki, sprawdz, mapa });
})(globalThis);
