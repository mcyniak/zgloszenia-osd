/* Ekrany aplikacji: lista spraw i edycja sprawy. Reguły są w logika.js, PDF w pdf.js, zapis w folder.js. */
(function () {
  const O = globalThis.OSD, F = O.folder;
  const { $, $$, el, guzik, wybor, zPrzecinkiem, powiedz, pasekDomyslny, zajety, zapytaj, TYPY, wczytajUpuszczone, wybierzPliki } = O.ui;
  const b64 = id => Uint8Array.from(atob($('#' + id).textContent.trim()), c => c.charCodeAt(0));
  const profilFirmy = globalThis.PROFIL_FIRMY || {};
  const bibPrzyklad = O.pustaBiblioteka(O.profilPrzyklad);
  const NAZWY = { modul: 'Moduły PV', falownik: 'Falownik', magazyn: 'Magazyn energii' }, STANY = { nowy: 'nowe', istniejacy: 'istniejące', zdemontowany: 'zdemontowane' };
  const NAZWA_STATUSU = Object.fromEntries(O.STATUSY);

  let bib = O.pustaBiblioteka(profilFirmy);
  let S = O.nowaSprawa(), pliki = {}, pdfAktualny = false, dotkniete = new Set();
  // Etap 2 pyta tylko o braki. pytane = pola już pokazane, nie znikają po wypełnieniu; wszystko = widać cały formularz
  let pytane = new Set(), wszystko = false, recznie = false, wszystkieBledy = false, strona = 1;
  // Odczyty skanów w tle: numer sprawy -> { bajty, stan, tekst, wynik }. zadanie = odczyt otwartej sprawy
  const odczyty = new Map(), STAN_ODCZYTU = { czeka: ['odczyt w kolejce', ''], czyta: ['odczytuję skan…', ''], gotowy: ['sprawdź odczyt', 'ok'], blad: ['odczyt się nie udał', 'zle'] };
  let zadanie = null;
  let ekran = 'sprawy', przyklad = false, id = null, rewizja = 0, brudne = false, konflikt = false, kolejka = Promise.resolve(), zegarZapisu;
  const adresy = {};

  const aktBib = () => (przyklad ? bibPrzyklad : bib);
  const profil = () => ({ pelnomocnicy: O.pelnomocnicy(aktBib()) });
  const wFolderze = () => F.podlaczony && !przyklad;
  const czytaj = p => p.split('.').reduce((o, k) => o?.[k], S);
  const ustaw = (p, v) => { const k = p.split('.'), ost = k.pop(); k.reduce((o, x) => o[x], S)[ost] = v; };
  const skrot = (n = S.klient.nazwa) => (n || 'bez_nazwy').replace(/ł/g, 'l').replace(/Ł/g, 'L').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'bez_nazwy';

  /* ---------- Zapis i odczyt ---------- */
  const doZapisu = (s = S, pl = pliki) => {
    const k = structuredClone(s);
    k.klient.id = ''; // PESEL/NIP służy tylko do kontroli
    return { aplikacja: 'zgloszenia-osd', ...k, pliki: Object.fromEntries(Object.entries(pl).map(([m, l]) => [m, l.filter(p => p.plik).map(({ nazwa, plik }) => ({ nazwa, plik }))])) };
  };
  // Z pliku bierzemy tylko znane pola o zgodnym typie.
  const scal = (wzor, dane) => {
    if (Array.isArray(wzor) || typeof wzor !== 'object') return typeof dane === typeof wzor && !Array.isArray(dane) ? dane : wzor;
    return Object.fromEntries(Object.entries(wzor).map(([k, v]) => [k, dane && typeof dane === 'object' && k in dane ? scal(v, dane[k]) : v]));
  };
  const stanZPliku = d => {
    if (d?.aplikacja !== 'zgloszenia-osd' || d.wersja !== 1) throw new Error('To nie jest plik sprawy z tej aplikacji.');
    const s = scal(O.nowaSprawa(), d), txt = v => (typeof v === 'string' ? v : '');
    s.zgl.dotyczy = (Array.isArray(d.zgl?.dotyczy) ? d.zgl.dotyczy : []).filter(x => O.DOTYCZY.some(([n]) => n === x));
    s.urzadzenia = (Array.isArray(d.urzadzenia) ? d.urzadzenia : []).filter(u => u && NAZWY[u.rodzaj] && STANY[u.status]).map(u => ({ rodzaj: u.rodzaj, status: u.status, model: txt(u.model), opis: txt(u.opis), moc: txt(u.moc), ile: txt(u.ile), ...(u.rodzaj === 'magazyn' ? { zalC: scal(O.pustyZalC(), u.zalC || d.zalC) } : {}) }));
    if (!NAZWA_STATUSU[s.obieg.status]) s.obieg.status = 'przygotowanie';
    return s;
  };
  const stanZapisu = t => { $('#stan-zapisu').textContent = t; };

  const zapisz = wymus => (kolejka = kolejka.then(async () => {
    if (!wFolderze() || !brudne || konflikt) return;
    if (!id) {
      const wpisujeNazwe = document.activeElement?.dataset?.p === 'klient.nazwa';
      if (!wymus && (!S.klient.nazwa.trim() || wpisujeNazwe)) return; // folder sprawy ma nazwisko w nazwie
      id = await F.nowaSprawa(skrot());
      if (zadanie) odczyty.set(id, zadanie);
    }
    brudne = false;
    stanZapisu('Zapisuję…');
    try {
      // Pliki dodane przed wpisaniem nazwiska czekały na folder sprawy
      for (const p of Object.values(pliki).flat()) if (!p.plik) p.plik = await F.dodajPlik(id, p.nazwa, p.bajty);
      rewizja = await F.zapiszSprawe(id, doZapisu(), rewizja);
      if ($('#pasek').textContent.startsWith('Nie udało się zapisać')) ustawPasek();
      if (!brudne) stanZapisu('Zapisano ' + new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }));
    } catch (e) {
      brudne = true;
      stanZapisu('Niezapisane');
      if (!e.konflikt) zegarZapisu = setTimeout(() => zapisz(false), 15000); // np. chwilowy brak sieci
      if (e.konflikt) { konflikt = true; setTimeout(() => rozstrzygnij(e.rewizja)); } else throw e;
    }
  }).catch(e => { console.warn(e); powiedz('Nie udało się zapisać sprawy: ' + e.message + ' Spróbuję ponownie za 15 sekund.', true, 0); }));
  const rozstrzygnij = async obca => {
    const moja = await zapytaj('Ktoś zmienił tę sprawę w innym oknie lub na innym komputerze. Którą wersję zostawić?', 'Zostaw moją', 'Wczytaj tamtą');
    konflikt = false;
    if (moja) { rewizja = obca; brudne = true; zapisz(true); } else { brudne = false; await zajety(null, () => otworzSprawe(id)); }
  };
  const planujZapis = () => {
    brudne = true;
    if (!wFolderze()) return;
    stanZapisu(id || S.klient.nazwa.trim() ? 'Zapisuję…' : 'Zapis po wpisaniu nazwiska klienta');
    clearTimeout(zegarZapisu);
    zegarZapisu = setTimeout(() => zapisz(false), 1000);
  };
  /* Przed opuszczeniem sprawy: w folderze zapisz, poza folderem zapytaj */
  const moznaWyjsc = async () => {
    if (ekran !== 'sprawa' || !brudne) return true;
    if (przyklad) return true;
    if (wFolderze()) { clearTimeout(zegarZapisu); await zapisz(true); return !brudne || zapytaj('Nie udało się zapisać ostatnich zmian. Wyjść mimo to?', 'Wyjdź bez zapisu'); }
    return zapytaj('Sprawa ma niezapisane zmiany. Porzucić je?', 'Porzuć zmiany');
  };

  /* ---------- Ekrany ---------- */
  const ustawPasek = () => pasekDomyslny(() => {
    const p = $('#pasek'), t = ekran === 'sprawa' && przyklad ? 'To przykład z fikcyjnymi danymi. Nie zapisuje się w folderze.'
      : ekran === 'sprawa' && !F.podlaczony ? 'Pracujesz bez folderu. Zapisz sprawę do pliku przed zamknięciem.' : '';
    p.textContent = t; p.hidden = !t;
  });
  const pokazEkran = e => {
    ekran = e;
    document.body.classList.toggle('w-sprawie', e === 'sprawa');
    for (const x of ['sprawy', 'biblioteka', 'pomoc', 'sprawa']) $('#ekran-' + x).hidden = x !== e;
    $$('[data-ekran]').forEach(b => { if (b.dataset.ekran === e) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    ustawPasek();
  };
  const idzEkran = async e => {
    if (!(await moznaWyjsc())) return;
    brudne = false;
    pokazEkran(e);
    if (e === 'sprawy') await rysujSprawy();
    if (e === 'biblioteka') await rysujBib();
  };
  const wczytajBiblioteke = async () => { bib = (F.podlaczony && (await F.biblioteka())) || O.pustaBiblioteka(profilFirmy); O.ustawKatalog(bib); };
  const rysujBib = async () => {
    const m = $('#biblioteka-tresc');
    if (!F.podlaczony) return m.replaceChildren(el('section', { className: 'blok powitanie' }, el('h2', { textContent: 'Biblioteka potrzebuje folderu' }), el('p', { textContent: 'Karty katalogowe, pełnomocnictwa i uprawnienia są przechowywane razem ze sprawami. Najpierw wskaż folder.' }), guzik('Przejdź do wyboru folderu', () => idzEkran('sprawy'), 'glowny')));
    await zajety(null, wczytajBiblioteke);
    O.rysujBiblioteke(m, { bib: () => bib, zmien: async fn => { bib = await F.zmienBiblioteke(O.pustaBiblioteka(profilFirmy), fn); O.ustawKatalog(bib); } });
  };

  /* Lista spraw */
  let sprawy = [], zapamietany = null;
  const rysujSprawy = async () => {
    const jest = F.podlaczony;
    $('#wybor-folderu').hidden = jest; $('#lista-spraw').hidden = !jest; $('#zmien-folder').hidden = !jest;
    $('#folder-info').textContent = jest ? 'Folder: ' + F.nazwa : '';
    if (!jest) {
      const mozna = F.obslugiwany();
      $('#wybierz-folder').hidden = !mozna; $('#polacz-folder').hidden = !mozna || !zapamietany;
      $('#wybierz-folder').classList.toggle('glowny', !zapamietany);
      if (zapamietany) $('#polacz-folder').textContent = 'Otwórz folder „' + zapamietany.nazwa + '”';
      $('#brak-folderow').hidden = mozna; $('#adres-sieciowy').hidden = !F.zSieci;
      return;
    }
    await zajety($('#odswiez-liste'), async () => {
      await wczytajBiblioteke();
      sprawy = (await F.lista()).map(({ id, dane, blad }) => {
        try { if (blad) throw 0; const s = stanZPliku(dane); return { id, s, zapisano: dane.zapisano || '', termin: O.termin(s), moc: O.oblicz(s).lacznie, skan: String(dane.pliki?.skan?.[0]?.nazwa || '') }; } catch { return { id, blad: true }; }
      });
    });
    filtruj();
  };
  const filtruj = () => {
    const q = $('#szukaj').value.trim().toLowerCase(), f = $('#filtr').value, konc = ['przylaczone', 'zamknieta'];
    const l = sprawy.filter(x => x.blad || ((f === 'aktywne' ? !konc.includes(x.s.obieg.status) : !f || x.s.obieg.status === f) && (!q || [x.s.klient.nazwa, x.s.klient.miejscowosc, x.s.klient.poczta, x.s.siec.ppe, x.s.obieg.numer].join(' ').toLowerCase().includes(q))));
    l.sort((a, b) => (a.termin?.data || '9999').localeCompare(b.termin?.data || '9999') || (b.zapisano || '').localeCompare(a.zapisano || ''));
    $('#tabela-spraw').replaceChildren(...l.map(x => {
      if (x.blad) return el('tr', {}, el('td', { colSpan: 6 }, el('span', { className: 'znacznik zle', textContent: 'nie da się odczytać' }), ' ' + x.id));
      const o = STAN_ODCZYTU[odczyty.get(x.id)?.stan], otworz = guzik(x.s.klient.nazwa || (x.skan ? 'Bez nazwiska: ' + x.skan : 'Bez nazwy'), e => zajety(e.currentTarget, () => otworzSprawe(x.id)), 'odnosnik'), t = x.termin;
      return el('tr', { className: 'klikalny', onclick: e => { if (!e.target.closest('button')) otworz.click(); } }, el('td', {}, otworz, o && [' ', el('span', { className: 'znacznik ' + o[1], textContent: o[0] })]), el('td', { textContent: x.s.klient.miejscowosc }), el('td', {}, el('span', { className: 'znacznik st-' + x.s.obieg.status, textContent: NAZWA_STATUSU[x.s.obieg.status] })),
        el('td', {}, t ? [t.tekst + ' ', el('span', { className: t.poTerminie ? 'znacznik zle' : t.blisko ? 'znacznik blisko' : '', textContent: O.dataPL(t.data) })] : '–'),
        el('td', { className: 'cyfry', textContent: x.moc ? O.kw(x.moc) + ' kW' : '–' }), el('td', { textContent: x.zapisano ? new Date(x.zapisano).toLocaleDateString('pl-PL') : '' }));
    }));
    $('#lista-pusta').hidden = l.length > 0;
    $('#lista-pusta').textContent = sprawy.length ? 'Żadna sprawa nie pasuje do filtra.' : 'Nie ma jeszcze spraw. Zacznij od „Nowa sprawa”.';
  };

  /* Otwieranie sprawy */
  const zaladuj = (stan, op = {}) => {
    S = stan; pliki = op.pliki || {}; id = op.id || null; rewizja = op.rewizja || 0; przyklad = !!op.przyklad; konflikt = false; brudne = false;
    dotkniete = new Set(); pytane = new Set(); wszystko = recznie = wszystkieBledy = false; strona = 1; pdfAktualny = false; nauczone.clear(); zadanie = odczyty.get(id) || null;
    O.ustawKatalog(aktBib());
    for (const r of Object.keys(adresy)) { URL.revokeObjectURL(adresy[r]); delete adresy[r]; $(r).removeAttribute('src'); }
    rysujUrzadzenia(); rysujWybory(); wpiszPola();
    $$('[data-p$=".miejscowosc"]').forEach(e => (e.placeholder = '')); // podpowiedź dotyczyła poprzedniej sprawy
    $$('#dotyczy input').forEach(i => (i.checked = S.zgl.dotyczy.includes(i.value)));
    $('#zapisz').hidden = wFolderze();
    stanZapisu(id ? 'Zapisano' : '');
    $('#same').open = false; $('#przebieg').open = ['wyslane', 'uzupelnienie'].includes(S.obieg.status);
    pokazEkran('sprawa'); ustawWidok('skan');
    if (pliki.skan?.[0]) pokazSkan(pliki.skan[0].bajty);
    odswiez(); $('#formularz').scrollTop = 0;
    if (zadanie) pokazOdczyt();
  };
  const otworzSprawe = async nr => {
    const d = await F.wczytajSprawe(nr), s = stanZPliku(d), pl = {}, brak = [];
    for (const [m, l] of Object.entries(d.pliki || {})) for (const p of Array.isArray(l) ? l : []) {
      if (typeof p?.plik !== 'string' || /[\\/]/.test(p.plik)) continue;
      const bajty = await F.plikSprawy(nr, p.plik);
      if (bajty) (pl[m] ||= []).push({ nazwa: String(p.nazwa), plik: p.plik, bajty }); else brak.push(p.nazwa);
    }
    zaladuj(s, { id: nr, rewizja: d.rewizja || 0, pliki: pl });
    if (brak.length) powiedz('W folderze sprawy brakuje plików: ' + brak.join(', '), true, 0);
  };
  const wstawOsobe = (z, s = S) => { Object.assign(s.kontakt, { nazwa: z.nazwa, email: z.email, tel: z.tel }); s.podpis.forma = z.forma || ''; };
  const wstawInstalatora = (z, s = S) => { for (const k of Object.keys(s.instalator)) s.instalator[k] = z[k] ?? ''; };
  /* Nowa sprawa z domyślną osobą zgłaszającą i instalatorem */
  const swieza = () => {
    const s = O.nowaSprawa();
    if (bib.zglaszajacy[0]) wstawOsobe(bib.zglaszajacy[0], s);
    if (bib.instalatorzy[0]) wstawInstalatora(bib.instalatorzy[0], s);
    const zb = O.zBiblioteki(s, bib);
    s.jedenSkan = !(zb.pelnFirma && zb.sep); // stałe dokumenty dołącza biblioteka
    return s;
  };
  const polaczZapamietany = async () => {
    try { return await F.polacz(zapamietany.uchwyt); } catch (e) { if (e.brakFolderu) { zapamietany = null; await rysujSprawy(); } throw e; }
  };
  const zapytajOFolder = async nie => {
    if (F.podlaczony || !F.obslugiwany()) return;
    const jest = !!zapamietany;
    if (await zapytaj('Sprawy zapisują się w folderze, a teraz żaden nie jest otwarty.', jest ? 'Otwórz „' + zapamietany.nazwa + '”' : 'Wybierz folder', nie)) {
      if (jest) { if (!(await polaczZapamietany())) throw new Error('Bez zgody na zapis nie da się otworzyć folderu.'); } else await F.wybierz();
      await rysujSprawy();
    }
  };
  const nowaSprawa = async () => {
    if (!(await moznaWyjsc())) return false;
    await zapytajOFolder('Pracuj bez zapisywania'); // bez folderu sprawa zniknęłaby po zamknięciu okna
    if (F.podlaczony) await zajety(null, wczytajBiblioteke);
    zaladuj(swieza());
    return true;
  };

  /* ---------- Edycja sprawy ---------- */
  const wpiszPola = () => $$('[data-p]').forEach(e => { const v = czytaj(e.dataset.p); if (e.type === 'checkbox') e.checked = !!v; else e.value = v ?? ''; });
  const komunikatPola = e => { const pole = e.closest('.pole'); return pole && ($('.kom', pole) || pole.appendChild(el('span', { className: 'kom' }))); };
  const wstawWybor = (sel, lista, obecny, etykieta, naZmiane) => {
    const s = $(sel), l = lista.map(x => [etykieta(x), etykieta(x)]);
    s.replaceChildren(el('option', { value: '', textContent: lista.length ? 'wpisz ręcznie' : 'brak wpisów w bibliotece' }), ...l.map(([v, t]) => el('option', { value: v, textContent: t })));
    s.value = l.find(([v]) => v.toLowerCase() === obecny.trim().toLowerCase())?.[0] || '';
    s.onchange = () => { const x = lista.find(y => etykieta(y) === s.value); if (!x) return; naZmiane(x); wpiszPola(); zmiana(); };
  };
  const rysujWybory = () => {
    const b = aktBib(), n = x => x.nazwa;
    wstawWybor('#wybor-osoby', b.zglaszajacy, S.kontakt.nazwa, n, wstawOsobe);
    wstawWybor('#wybor-instalatora', b.instalatorzy, S.instalator.nazwa, n, wstawInstalatora);
    wstawWybor('#wybor-integratora', O.katalog.integrator, S.integrator.producent + ' ' + S.integrator.typ, x => x.producent + ' ' + x.typ, x => Object.assign(S.integrator, { producent: x.producent, typ: x.typ }));
  };

  /* Urządzenia */
  const nowyWiersz = (rodzaj, status = 'nowy') => ({ rodzaj, status, model: '', opis: '', moc: '', ile: rodzaj === 'modul' ? '' : '1', ...(rodzaj === 'magazyn' ? { zalC: O.pustyZalC() } : {}) });
  const uzupelnijFalownik = f => { for (const u of S.urzadzenia) if (u.zalC) { u.zalC.typFal ||= f.typ || ''; u.zalC.fazy ||= String(f.fazy || ''); } };
  const wstawMagazyn = (u, m) => {
    for (const k of ['producent', 'typ', 'technologia', 'mocZ', 'mocL', 'liczba', 'poj', 'spraw', 'lad', 'rozl']) u.zalC[k] = zPrzecinkiem(m.zalC?.[k]);
    const f = S.urzadzenia.map(y => O.katalog.falownik.find(x => y.rodzaj === 'falownik' && x.id === y.model)).find(Boolean);
    if (f) uzupelnijFalownik(f);
  };
  const POLA_C = [['producent', 'Producent', 2], ['typ', 'Typ zasobnika', 4], ['technologia', 'Technologia', 2], ['mocZ', 'Moc jednego zasobnika [kW]', 2, 1], ['liczba', 'Liczba zasobników', 2, 1], ['mocL', 'Łączna moc [kW]', 2, 1], ['poj', 'Pojemność nominalna [kWh]', 2, 1], ['spraw', 'Sprawność cyklu [%]', 2, 1], ['lad', 'Maks. ładowanie [kW]', 2, 1], ['rozl', 'Maks. rozładowanie [kW]', 2, 1], ['typFal', 'Typ falownika', 2], ['fazy', 'Liczba faz', 2, 1]];
  const rysujZalC = () => $('#zalC-lista').replaceChildren(...S.urzadzenia.flatMap((u, n) => (u.rodzaj !== 'magazyn' || u.status === 'zdemontowany' ? [] : [
    el('fieldset', {}, el('legend', { textContent: 'Załącznik C: ' + (u.opis || 'magazyn energii') }), el('p', { className: 'opis', textContent: 'Wartości z karty katalogowej uzupełniają się po wyborze modelu. Można je poprawić.' }),
      el('div', { className: 'siatka' }, POLA_C.map(([k, et, s, licz]) => { const i = el('input', { value: u.zalC[k] }); i.dataset.p = 'urzadzenia.' + n + '.zalC.' + k; if (licz) { i.inputMode = 'decimal'; i.className = 'cyfry'; } return el('label', { className: 'pole s' + s }, et, i); })))])));
  const rysujUrzadzenia = () => {
    rysujZalC();
    $('#urzadzenia').replaceChildren(...S.urzadzenia.map((u, n) => {
      const pole = (etykieta, kontrolka) => el('label', { className: 'pole' }, etykieta, kontrolka);
      const tekst = (p, tryb) => { const i = el('input', { value: u[p] }); i.dataset.p = 'urzadzenia.' + n + '.' + p; if (tryb) { i.inputMode = tryb; i.className = 'cyfry'; } return i; };
      const katalog = O.katalog[u.rodzaj], modele = katalog.map(k => [k.id, k.model]);
      if (u.model && !katalog.some(k => k.id === u.model)) modele.push([u.model, u.model + ' (spoza biblioteki)']);
      const rodzaj = wybor(Object.entries(NAZWY), u.rodzaj, () => { Object.assign(u, nowyWiersz(rodzaj.value, u.status)); rysujUrzadzenia(); zmiana(); });
      const status = wybor(Object.entries(STANY), u.status, () => { u.status = status.value; rysujZalC(); zmiana(); });
      const model = wybor([['', 'inny, wpisz niżej'], ...modele], u.model, () => {
        const k = katalog.find(x => x.id === model.value);
        u.model = model.value;
        if (k) { u.opis = k.opis; u.moc = zPrzecinkiem(k.moc); if (u.rodzaj === 'magazyn') wstawMagazyn(u, k); if (u.rodzaj === 'falownik') uzupelnijFalownik(k); }
        rysujUrzadzenia(); wpiszPola(); zmiana();
        $$('#urzadzenia .urzadzenie')[n].querySelector(k ? '[data-p$=".ile"]' : '[data-p$=".opis"]').focus();
        if (k && pliki[u.rodzaj]) zajety(null, naucz); // karta wrzucona, zanim było wiadomo, czyja jest
      });
      const usun = Object.assign(guzik('Usuń', () => { S.urzadzenia.splice(n, 1); for (const p of pytane) if (p.startsWith('urzadzenia.')) pytane.delete(p); rysujUrzadzenia(); zmiana(); }, 'usun'), { ariaLabel: 'Usuń pozycję ' + (n + 1) });
      return el('div', { className: 'urzadzenie' }, pole('Urządzenie', rodzaj), pole('Stan', status), pole('Model z biblioteki', model), usun,
        el('div', { className: 'dol' }, pole('Nazwa w formularzu', tekst('opis')), pole('Moc 1 szt. [kW]', tekst('moc', 'decimal')), pole('Sztuk', tekst('ile', 'numeric')), el('p', { className: 'karta-info' })));
    }));
  };

  /* Odświeżanie widoku po każdej zmianie */
  const odswiez = () => {
    const k = S.klient, o = O.oblicz(S), uwagi = O.sprawdz(S, profil()), kW = x => O.kw(x) + ' kW';
    $('#tytul-sprawy').textContent = k.nazwa.trim() || 'Nowa sprawa';
    $('#et-nazwa').textContent = k.typ === 'firma' ? 'Nazwa' : 'Imię i nazwisko';
    $('#et-id').textContent = k.typ === 'firma' ? 'NIP' : 'PESEL';
    $('#adres-wynik').textContent = O.adresKlienta(k) || '–';
    $$('[data-gdy]').forEach(e => { const [p, v] = e.dataset.gdy.split('='); e.hidden = String(czytaj(p)) !== v; });
    $('#sekcja-integrator').hidden = !o.integrator;
    $('#sekcja-certyfikat').hidden = !S.urzadzenia.some(u => u.rodzaj === 'falownik' && u.status === 'nowy');
    $('#b-reczne').hidden = o.mag === 0;
    $('#b-suma').textContent = kW(o.lacznie);
    $('#b-pv').textContent = kW(o.pv); $('#b-fal').textContent = kW(o.fal); $('#b-mag').textContent = kW(o.mag);
    const powody = [!o.warA && 'magazyn ma więcej mocy niż moduły', !o.warB && 'falowniki mają razem więcej mocy niż moduły'].filter(Boolean).join(' oraz ');
    $('#b-opis').textContent = !o.mag ? '' : o.auto ? 'Według formularza magazyn się dolicza, bo ' + powody + '.' : 'Według formularza magazynu się nie dolicza: ani magazyn, ani falowniki nie mają więcej mocy niż moduły.';
    const t = O.termin(S), zt = $('#termin-sprawy');
    zt.textContent = t ? t.tekst + ' ' + O.dataPL(t.data) : ''; zt.className = 'znacznik ' + (t?.poTerminie ? 'zle' : t?.blisko ? 'blisko' : ''); zt.hidden = !t;

    // Czy karta katalogowa dołączy się sama
    $$('#urzadzenia .urzadzenie').forEach((e, n) => {
      const u = S.urzadzenia[n], p = $('.karta-info', e), jest = u.status === 'nowy' && wFolderze() && (pliki[u.rodzaj]?.length ? 'Karta katalogowa jest dodana.' : u.model && bib.karty[u.rodzaj + ':' + u.model]?.length ? 'Karta katalogowa dołączy się sama z Biblioteki.' : '');
      p.textContent = jest || (u.status === 'nowy' && wFolderze() && (u.model || u.opis.trim()) ? 'Nie ma jeszcze karty tego urządzenia. Dodaj ją raz, a potem będzie dołączać się sama.' : '');
      p.classList.toggle('jest', !!jest); p.hidden = !p.textContent;
    });

    // Komunikaty przy polach. Samo „Uzupełnij” przy pustym polu pojawia się dopiero po dotknięciu pola albo próbie wydruku.
    const naPole = new Map(), pusta = v => v === '' || v === undefined || v === false || (Array.isArray(v) && !v.length && v !== S.urzadzenia);
    for (const u of uwagi) if (!naPole.has(u.pole)) naPole.set(u.pole, u);
    const pokaz = u => u && (wszystkieBledy || dotkniete.has(u.pole) || u.krok === 5 || u.pole === 'lacznie' || !pusta(czytaj(u.pole)) || (u.poziom === 'uwaga' && !wszystko && !/^potw\.(dane|osd|podpis)$/.test(u.pole)));
    const wstaw = (kom, u) => { const jest = pokaz(u); kom.textContent = jest ? u.tekst : ''; kom.classList.toggle('blad', !!jest && u.poziom === 'blad'); return jest; };
    $$('[data-p]').forEach(e => {
      const u = naPole.get(e.dataset.p), kom = u || e.closest('.pole')?.querySelector('.kom') ? komunikatPola(e) : null;
      if (!kom) return;
      const zle = !!wstaw(kom, u) && u.poziom === 'blad';
      e.closest('.pole').classList.toggle('zle', zle);
      e.setAttribute('aria-invalid', zle);
    });
    $$('[data-kom]').forEach(e => wstaw(e, naPole.get(e.dataset.kom)));
    rysujPytania(uwagi); rysujEtapy(uwagi, o);
  };

  /* Etap 2: tylko pola, których brakuje albo które trzeba sprawdzić */
  const czekaNaSkan = () => !recznie && !wszystko && !S.klient.nazwa.trim() && !S.siec.ppe.trim() && !S.urzadzenia.length;
  const rysujPytania = uwagi => {
    const dane = $('#dane'), czeka = czekaNaSkan(), nasze = uwagi.filter(u => u.krok < 4), widac = new Set(), znane = new Set(), jednostki = new Map();
    if (!wszystko && !czeka) nasze.forEach(u => pytane.add(u.pole));
    for (const e of $$('[data-p], [data-kom], [data-dla]', dane)) {
      const j = e.closest('[data-razem], .urzadzenie') || e.closest('.pole, .zaznacz') || e, p = e.dataset.p || e.dataset.kom || e.dataset.dla;
      znane.add(p); jednostki.set(j, jednostki.get(j) || wszystko || pytane.has(p));
    }
    for (const [j, jest] of jednostki) { j.classList.toggle('schowane', !jest); if (jest) widac.add(j); }
    $$('fieldset', dane).forEach(s => s.classList.toggle('schowane', ![...widac].some(j => s.contains(j))));
    dane.classList.toggle('tylko-braki', !wszystko);
    dane.hidden = czeka; $('#czekam').hidden = !czeka; $('#pokaz-wszystko').hidden = czeka; $('#podsumowanie').hidden = czeka || wszystko;
    const sekcje = [...$$('fieldset, .bilans', dane), $('#podsumowanie')], pierwsza = sekcje.find(s => !s.classList.contains('schowane') && !s.hidden);
    sekcje.forEach(s => s.classList.toggle('pierwszy', s === pierwsza)); // bez podwójnej linii pod nagłówkiem
    $('#pokaz-wszystko').textContent = wszystko ? 'Pokaż tylko to, czego brakuje' : 'Pokaż wszystkie dane'; $('#pokaz-wszystko').setAttribute('aria-expanded', wszystko);
    $('#inne-uwagi').replaceChildren(...(czeka ? [] : nasze.filter(u => !znane.has(u.pole)).map(u => el('li', { className: 'kom' + (u.poziom === 'blad' ? ' blad' : ''), textContent: u.tekst })))); // żeby nic nie przepadło, gdy uwaga nie ma swojego pola
    $('#czekam-opis').textContent = { czeka: 'Skan czeka w kolejce do odczytu. Dane pojawią się same.', czyta: 'Odczytuję skan. Potrwa to około minuty, a potem sprawdzisz dane.', gotowy: 'Skan jest odczytany. Kliknij „Sprawdź odczyt” wyżej.' }[zadanie?.stan]
      || (pliki.skan ? 'Skan jest dodany. Kliknij „Odczytaj dane ze skanu” wyżej.' : 'Dodaj skan „Dane do zgłoszenia”, a aplikacja sama wpisze z niego dane klienta i urządzenia.');
  };
  const rysujPodsumowanie = o => {
    const k = S.klient, zl = (...l) => l.map(x => String(x || '').trim()).filter(Boolean).join(', '), zMoca = u => (O.liczba(u.moc) > 0 ? ' (' + O.kw(O.liczba(u.moc)) + ' kW)' : '');
    const urz = S.urzadzenia.filter(u => u.opis.trim() || u.moc).map(u => el('div', { textContent: (u.ile || '?') + ' × ' + (u.opis.trim() || NAZWY[u.rodzaj]) + zMoca(u) + ', ' + STANY[u.status] }));
    const w = [['Klient', zl(k.nazwa, k.email, k.tel)], ['Adres', O.adresKlienta(k)], ['Przyłącze', zl(S.siec.ppe && 'PPE ' + S.siec.ppe, S.siec.licznik && 'licznik ' + S.siec.licznik, S.siec.moc && S.siec.moc + ' kW', S.siec.zabezp)],
      ['Urządzenia', urz.length ? urz : ''], ['Łączna moc', o.lacznie > 0 ? O.kw(o.lacznie) + ' kW' : ''], ['Integrator', o.integrator ? (S.integrator.producent + ' ' + S.integrator.typ).trim() : ''],
      ['Dotyczy', O.DOTYCZY.filter(([n]) => S.zgl.dotyczy.includes(n)).map(([, t]) => t).join('; ')], ['Rozpoczęcie', O.dataPL(S.zgl.termin)], ['Zgłasza', S.kontakt.nazwa], ['Instalator', zl(S.instalator.nazwa, S.instalator.firma)]];
    $('#wpisane').replaceChildren(...w.filter(([, v]) => v && v.length).map(([n, v]) => el('div', {}, el('dt', { textContent: n }), el('dd', {}, v))));
    const opcja = p => $('#dane [data-p="' + p + '"]').selectedOptions[0]?.textContent || '';
    $('#przyjeto').textContent = 'Tego nie ma na skanie, więc sprawdź: ' + [opcja('zgl.tryb'), 'instalacja ' + opcja('siec.fazy') + (S.lok.taki ? ' pod adresem klienta' : ' pod innym adresem'), 'taryfa ' + opcja('siec.taryfa'), S.zgl.prosument === 'tak' ? 'klient jest prosumentem' : 'klient nie jest prosumentem', 'energia na potrzeby: ' + opcja('zgl.cel')].join(', ') + '.';
  };

  /* Odcisk treści formularza: pozwala zauważyć, że dane zmieniono po wydruku */
  const odcisk = () => [...JSON.stringify(O.mapa(S))].reduce((a, c) => (Math.imul(a, 31) + c.codePointAt(0)) >>> 0, 7).toString(36);
  const rysujEtapy = (uwagi, o) => {
    const bl = uwagi.filter(u => u.poziom === 'blad').length, uw = uwagi.filter(u => u.poziom === 'uwaga' && u.krok < 4).length, f = wFolderze(), czeka = czekaNaSkan();
    const kol = O.STATUSY.map(x => x[0]), po = s => kol.indexOf(S.obieg.status) >= kol.indexOf(s), stary = po('podpis') && !!S.obieg.wydruk && S.obieg.wydruk !== odcisk();
    const w = rysujPliki(), brak = w.filter(q => !q.jest && !q.opcjonalny), brakPeln = brak.some(q => q.id === 'pelnKlient'), st = zadanie?.stan;
    if (!wszystko && !czeka) rysujPodsumowanie(o);
    const etapy = [
      [!!(pliki.skan || !czeka) && !brakPeln, czeka && !pliki.skan ? 'dodaj skan' : brakPeln ? 'brakuje pełnomocnictwa' : 'gotowe'],
      [!czeka && !bl, czeka ? ({ czeka: 'czeka na odczyt', czyta: 'odczytuję skan…', gotowy: 'sprawdź odczyt' }[st] || '') : bl ? 'do uzupełnienia: ' + bl : uw ? 'do sprawdzenia: ' + uw : 'gotowe', uw && !bl],
      [po('podpis') && !stary, stary ? 'wydrukuj ponownie' : po('podpis') ? 'wydrukowano' : ''],
      [po('wyslane'), po('wyslane') ? 'wysłane' : brak.length ? 'brakuje plików: ' + brak.length : 'komplet plików'],
    ];
    const teraz = etapy.findIndex(([ok]) => !ok);
    etapy.forEach(([ok, tekst, uwaga], n) => {
      const e = $('#etap-' + (n + 1)), s = $('.etap-stan', e);
      e.classList.toggle('zrobione', ok); e.classList.toggle('teraz', n === teraz);
      if (n === teraz) e.setAttribute('aria-current', 'step'); else e.removeAttribute('aria-current');
      s.textContent = tekst; s.className = 'etap-stan znacznik ' + (uwaga || (n === teraz && !ok) ? 'blisko' : ok ? 'ok' : ''); s.hidden = !tekst;
    });
    $('#status-sprawy').textContent = NAZWA_STATUSU[S.obieg.status]; $('#status-sprawy').className = 'znacznik st-' + S.obieg.status;

    const ileC = O.magazyny(S).length, strony = ['6', '8', ...(ileC ? ['11'] : []), ...(ileC > 1 ? [ileC > 2 ? 'dodatkowe na końcu' : 'dodatkową na końcu'] : [])], ost = strony.pop();
    $('#podpisy').textContent = 'Osoba zgłaszająca (' + (S.kontakt.nazwa.trim() || 'nie wpisano') + ') podpisuje strony ' + strony.join(', ') + ' i ' + ost + '. Instalator (' + (S.instalator.nazwa.trim() || 'nie wpisano') + ') podpisuje stronę 10.';
    $('#po-wydruku').textContent = stary ? 'Dane zmieniły się po wydruku. Wydrukuj formularz jeszcze raz.' : '';
    const d = $('#drukuj');
    d.textContent = bl && !czeka ? 'Drukuj szkic (do uzupełnienia: ' + bl + ')' : 'Drukuj formularz'; d.classList.toggle('szkic', !!bl && !czeka);
    d.disabled = $('#pobierz-pdf').disabled = czeka; $('#pobierz-pdf').textContent = f ? 'Tylko zapisz PDF' : 'Tylko pobierz PDF';
    const g = $('#pobierz-zip');
    g.disabled = !w.some(q => q.wlasne.length || q.bibl?.pliki.length);
    g.textContent = (f ? 'Przygotuj pliki do wysłania' : 'Pobierz komplet (ZIP)') + (brak.length ? ' (brakuje: ' + brak.length + ')' : ''); g.classList.toggle('szkic', !!brak.length);
    $('#wyslane').hidden = po('wyslane') || !po('podpis');
    $('#opis-plikow').textContent = f ? 'Aplikacja niczego nie wysyła. Pliki trafią do podfolderu „Do wyslania” w folderze sprawy.' : 'Aplikacja niczego nie wysyła. Pliki z paczki dołącz ręcznie.';
    stanCzytania();
  };
  const zmiana = () => { pdfAktualny = false; planujZapis(); odswiez(); oznaczPodglad(); };

  const doEtapu = n => $('#etap-' + n).scrollIntoView({ block: 'start' });

  /* Pliki sprawy: etap 1 i 4 */
  const wymagane = () => {
    const zb = O.zBiblioteki(S, aktBib());
    return O.zalaczniki(S).filter(z => !(S.jedenSkan && z.grupa === 'skan' && z.id !== 'zgloszenie')).map(z => {
      const wlasne = pliki[z.id] || [], b = zb[z.id];
      return { ...z, wlasne, bibl: wlasne.length ? null : b, jest: !!wlasne.length || !!(b?.pliki.length && !b.brak.length) };
    });
  };
  const wierszPliku = z => {
    const nazwa = S.jedenSkan && z.id === 'zgloszenie' ? 'Skan: podpisane zgłoszenie, oba pełnomocnictwa, uprawnienia SEP' : z.nazwa;
    const moje = z.wlasne.length > 0 || nauczone.has(z.id); // dodane w tej sprawie, więc można dołożyć kolejny albo usunąć
    const opis = z.wlasne.length ? z.wlasne.map(x => x.nazwa).join(', ') : z.bibl?.pliki.length ? 'Dołącza się samo z Biblioteki: ' + z.bibl.pliki.map(x => x.nazwa).join(', ') : '';
    const brak = z.wlasne.length ? '' : z.bibl?.pliki.length ? (z.bibl.brak.length ? 'Brak karty: ' + z.bibl.brak.join(', ') : '') : (z.opcjonalny ? '' : 'Brak pliku. ') + (z.uwaga || '');
    return el('li', {}, el('strong', { textContent: nazwa }), el('div', { className: 'przyciski' },
      guzik(moje ? 'Dodaj kolejny' : z.jest ? 'Użyj innego' : 'Wybierz plik', async e => { const b = e.currentTarget; const l = await wybierzPliki(); zajety(b, () => dodajPliki(z.id, l)); }),
      moje && guzik('Usuń', e => zajety(e.currentTarget, () => (z.wlasne.length ? usunPliki(z.id) : oducz(z.id))))),
    el('span', { className: 'stan' }, opis && el('span', { className: z.jest ? 'jest' : '', textContent: opis }), opis && brak ? '. ' : '', brak));
  };
  const rysujPliki = () => {
    const w = wymagane(), samo = z => z.jest && !z.wlasne.length && !nauczone.has(z.id), peln = w.filter(z => z.id === 'pelnKlient'), reszta = w.filter(z => z.id !== 'pelnKlient'), same = reszta.filter(samo);
    const skan = pliki.skan?.map(x => x.nazwa).join(', ');
    $('#pliki-klienta').replaceChildren(el('li', {}, el('strong', { textContent: 'Skan „Dane do zgłoszenia”' }), el('span', { className: 'stan' }, skan ? el('span', { className: 'jest', textContent: skan }) : czekaNaSkan() ? 'Brak pliku.' : 'Nie dodano.')), ...peln.map(wierszPliku));
    $('#zalaczniki').replaceChildren(...reszta.filter(z => !samo(z)).map(wierszPliku), ...Object.keys(pliki).filter(m => m !== 'skan' && pliki[m].length && !w.some(z => z.id === m)).map(m => el('li', {}, el('strong', { textContent: O.NAZWY_PLIKOW[m] || m }),
      el('div', { className: 'przyciski' }, guzik('Usuń', e => zajety(e.currentTarget, () => usunPliki(m)))), el('span', { className: 'stan', textContent: pliki[m].map(x => x.nazwa).join(', ') + '. Ta sprawa tego nie wymaga, więc plik nie trafi do wysyłki.' }))));
    $('#same').hidden = !same.length; $('#same summary').textContent = 'Dołączy się samo z Biblioteki: ' + same.length;
    $('#zalaczniki-same').replaceChildren(...same.map(wierszPliku));
    $('#jeden-skan-opis').textContent = S.jedenSkan ? 'Zgłoszenie, pełnomocnictwa i uprawnienia są w jednym skanie' : 'Jeden skan zawiera wszystkie podpisane dokumenty';
    return w;
  };
  const upewnijFolder = async () => { if (!wFolderze()) return false; brudne = true; await zapisz(true); if (!id) throw new Error('Nie udało się utworzyć folderu sprawy.'); return true; };
  const dodajPliki = async (miejsce, lista) => {
    if (!lista.length) return;
    (pliki[miejsce] ||= []).push(...lista);
    zmiana();
    await zapisz(false);
    await naucz();
  };
  const usunPliki = async (miejsce, l = pliki[miejsce] || []) => {
    pliki[miejsce] = (pliki[miejsce] || []).filter(p => !l.includes(p));
    if (!pliki[miejsce].length) delete pliki[miejsce];
    if (wFolderze() && id) for (const p of l) if (p.plik) await F.usunPlik(id, p.plik);
    zmiana();
  };

  /* Stały dokument dodany w sprawie przechodzi do Biblioteki i w kolejnych sprawach dołącza się sam.
     Tylko gdy wiadomo, czyj jest: brakuje go dokładnie jednemu urządzeniu albo osobie. */
  const nauczone = new Map(); // miejsce -> { lista: b => [], pliki: [] }
  const czyje = m => {
    const taSama = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase(), karta = (klucz, nazwa) => ({ nazwa, lista: b => (b.karty[klucz] ||= []) });
    if (m === 'pelnFirma' || m === 'sep') {
      const k = m === 'sep' ? 'instalatorzy' : 'zglaszajacy', x = bib[k].find(y => taSama(y.nazwa, S[m === 'sep' ? 'instalator' : 'kontakt'].nazwa));
      return x && !x.pliki.length ? { nazwa: x.nazwa, lista: b => b[k].find(y => y.nazwa === x.nazwa)?.pliki || [] } : null;
    }
    if (m === 'integrator') { const i = O.katalog.integrator.find(x => taSama(x.producent, S.integrator.producent) && taSama(x.typ, S.integrator.typ)); return i && !bib.karty['integrator:' + i.id]?.length ? karta('integrator:' + i.id, i.model) : null; }
    const l = S.urzadzenia.filter(u => u.rodzaj === m && u.status === 'nowy' && !(u.model && bib.karty[m + ':' + u.model]?.length)), nazwy = new Set(l.map(u => (u.model || u.opis).trim().toLowerCase()));
    if (!NAZWY[m] || nazwy.size !== 1 || nazwy.has('')) return null;
    const u = l[0], stary = O.katalog[m].find(x => taSama(x.id, u.model || u.opis)), nr = stary?.id || u.model || u.opis.trim();
    if (stary && bib.karty[m + ':' + nr]?.length) return null;
    if (!stary && !(O.liczba(u.moc) > 0)) return null;
    // Urządzenie wpisane ręcznie też zostaje w Bibliotece, następnym razem będzie na liście modeli
    const nowe = stary ? null : { id: nr, rodzaj: m, model: nr, opis: u.opis.trim(), moc: O.liczba(u.moc), ...(m === 'falownik' ? { fazy: S.siec.fazy === '1' ? 3 : 1, typ: '', cert: null } : {}), ...(m === 'magazyn' ? { zalC: structuredClone(u.zalC) } : {}) };
    return { ...karta(m + ':' + nr, nr), nowe, przypisz: () => l.forEach(x => { x.model = nr; }) };
  };
  let uczenie = Promise.resolve();
  const naucz = () => (uczenie = uczenie.then(nauczRaz, nauczRaz)); // po kolei, żeby jeden plik nie trafił do Biblioteki dwa razy
  const nauczRaz = async () => {
    if (!wFolderze()) return;
    const sprawa = S, co = [];
    for (const m of ['falownik', 'magazyn', 'modul', 'integrator', 'pelnFirma', 'sep']) {
      const l = [...(pliki[m] || [])], cel = l.length && (nauczone.get(m) || czyje(m));
      if (!cel) continue;
      const wpisy = [];
      bib = await F.zmienBiblioteke(O.pustaBiblioteka(profilFirmy), async b => {
        if (cel.nowe && !b.urzadzenia.some(x => x.rodzaj === m && x.id === cel.nowe.id)) b.urzadzenia.push(cel.nowe);
        for (const p of l) wpisy.push({ nazwa: p.nazwa, plik: (await F.wBibliotece(p.bajty)) || (await F.dodajDoBiblioteki(p.nazwa, p.bajty)) });
        cel.lista(b).push(...wpisy);
      });
      O.ustawKatalog(bib);
      if (S !== sprawa) return;
      cel.przypisz?.();
      nauczone.set(m, { nazwa: cel.nazwa, lista: cel.lista, pliki: [...(nauczone.get(m)?.pliki || []), ...wpisy] });
      await usunPliki(m, l);
      co.push(l.map(p => '„' + p.nazwa + '”').join(', ') + ' (' + cel.nazwa + ')');
    }
    if (!co.length) return;
    rysujUrzadzenia(); wpiszPola(); odswiez();
    const tekst = 'Zapamiętano w Bibliotece: ' + co.join('; ') + '. W kolejnych sprawach dołączy się samo.';
    powiedz(tekst, false, 12000);
    return tekst;
  };
  const oducz = async m => {
    const n = nauczone.get(m);
    bib = await F.zmienBiblioteke(O.pustaBiblioteka(profilFirmy), b => { const l = n.lista(b); l.splice(0, l.length, ...l.filter(p => !n.pliki.some(q => q.plik === p.plik))); });
    const uzywane = new Set([...bib.zglaszajacy, ...bib.instalatorzy].flatMap(x => x.pliki).concat(...Object.values(bib.karty)).map(p => p.plik));
    for (const p of n.pliki) if (!uzywane.has(p.plik)) await F.usunZBiblioteki(p.plik);
    nauczone.delete(m); O.ustawKatalog(bib); zmiana();
  };

  /* PDF i paczka */
  const pobierz = (bajty, nazwa, typ) => {
    const u = URL.createObjectURL(new Blob([bajty], { type: typ }));
    el('a', { href: u, download: nazwa }).click();
    setTimeout(() => URL.revokeObjectURL(u), 60000);
  };
  const zrobPdf = async () => {
    const r = await O.wypelnijPdf(S, b64('dane-szablon'), b64('dane-czcionka'));
    if (r.zaDlugie.length) powiedz('Tekst nie mieści się w polach: ' + r.zaDlugie.join(', ') + '. Skróć go.', true, 0);
    return r;
  };
  const posun = status => {
    const kol = O.STATUSY.map(x => x[0]);
    if (kol.indexOf(S.obieg.status) >= kol.indexOf(status)) return '';
    S.obieg.status = status; wpiszPola(); zmiana();
    return ' Status: ' + NAZWA_STATUSU[status].toLowerCase() + '.';
  };
  const wydaj = async druk => {
    if (O.sprawdz(S, profil()).some(u => u.poziom === 'blad')) { wszystkieBledy = true; odswiez(); }
    await naucz();
    const szkic = O.sprawdz(S, profil()).some(u => u.poziom === 'blad'), r = await zrobPdf(), nazwa = (szkic ? 'SZKIC_' : '') + 'Zgloszenie_Energa_' + skrot() + '.pdf', f = await upewnijFolder();
    if (f) await F.zapiszFormularz(id, nazwa, r.bajty).catch(x => { throw new Error('Nie da się zapisać „' + nazwa + '”. Zamknij ten plik, jeśli jest otwarty. (' + x.message + ')'); });
    else if (!druk) pobierz(r.bajty, nazwa, 'application/pdf');
    const drukuj = druk && !r.zaDlugie.length;
    if (f || druk) { pokazW('#ramka-pdf', drukuj ? await O.pdfDoDruku(r.bajty) : r.bajty, 'application/pdf', '#' + widokPdf()); pdfAktualny = true; ustawWidok('pdf'); }
    if (r.zaDlugie.length) return;
    let st = '';
    if (!szkic) { S.obieg.wydruk = odcisk(); st = posun('podpis'); if (!st) { planujZapis(); odswiez(); } pdfAktualny = true; oznaczPodglad(); }
    if (f) powiedz('Zapisano „' + nazwa + '” w folderze sprawy ' + id + '.' + st); else if (druk) powiedz('Otwieram okno druku.' + st);
  };
  $('#drukuj').onclick = e => zajety(e.currentTarget, () => wydaj(true));
  $('#pobierz-pdf').onclick = e => zajety(e.currentTarget, () => wydaj(false));
  $('#wyslane').onclick = () => { S.obieg.wyslano ||= O.dzis(); $('#przebieg').open = true; powiedz('Oznaczono jako wysłane.' + posun('wyslane') + ' Aplikacja pilnuje teraz 30 dni.'); };
  $('#pobierz-zip').onclick = e => zajety(e.currentTarget, async () => {
    await naucz();
    const w = wymagane(), braki = w.filter(z => !z.jest && !z.opcjonalny), out = [], nr = () => String(out.length + 1).padStart(2, '0') + '_';
    const tresc = async z => {
      if (z.wlasne.length) return z.wlasne;
      const l = [];
      for (const p of z.bibl?.pliki || []) { const b = await F.plikBiblioteki(p.plik); if (!b) throw new Error('W bibliotece brakuje pliku „' + p.nazwa + '”.'); l.push({ nazwa: p.nazwa, bajty: b }); }
      return l;
    };
    const skany = [];
    for (const z of w.filter(x => x.grupa === 'skan')) skany.push(...(await tresc(z)));
    if (skany.length) out.push({ nazwa: nr() + 'skan_zgloszenie_pelnomocnictwa_SEP.pdf', bajty: await O.scalPdf(skany) });
    for (const z of w.filter(x => x.grupa === 'karta')) (await tresc(z)).forEach((p, i, l) => out.push({ nazwa: nr() + z.plik + (l.length > 1 ? '_' + (i + 1) : '') + '.' + O.typPliku(p.bajty), bajty: p.bajty }));
    if (await upewnijFolder()) {
      await F.doWyslania(id, out);
      const st = braki.length || O.sprawdz(S, profil()).some(u => u.poziom === 'blad') ? '' : posun('wysylka');
      powiedz('Pliki (' + out.length + ') są w folderze sprawy ' + id + ', w „Do wyslania”.' + (braki.length ? ' Brakuje: ' + braki.map(z => z.nazwa).join(', ') + '.' : '') + st, !!braki.length);
    } else pobierz(O.zip(out), (braki.length ? 'NIEPELNE_' : '') + 'Energa_' + skrot() + '.zip', 'application/zip');
  });

  /* Podgląd */
  const pokazW = (ramka, dane, typ, hash = '') => {
    if (adresy[ramka]) URL.revokeObjectURL(adresy[ramka]);
    adresy[ramka] = URL.createObjectURL(new Blob([dane], { type: typ }));
    $(ramka).src = adresy[ramka] + hash;
  };
  // Strona A4 ma w przeglądarce 794 px przy 100%
  const widokPdf = () => 'navpanes=0&zoom=' + Math.max(40, Math.floor((($('#strefa').clientWidth - 30) / 794) * 100));
  const oznaczPodglad = () => { $('#odswiez-pdf').textContent = pdfAktualny ? 'Odśwież' : 'Odśwież (są zmiany)'; };
  const pokazPdf = () => zajety($('#odswiez-pdf'), async () => {
    pokazW('#ramka-pdf', (await zrobPdf()).bajty, 'application/pdf', '#page=' + strona + '&' + widokPdf());
    pdfAktualny = true; oznaczPodglad();
  });
  const ustawWidok = w => {
    $$('[data-widok]').forEach(b => b.setAttribute('aria-pressed', b.dataset.widok === w));
    $('#ramka-skan').hidden = w !== 'skan' || !adresy['#ramka-skan']; $('#pusto').hidden = w !== 'skan' || !!adresy['#ramka-skan'];
    $('#ramka-pdf').hidden = w !== 'pdf'; $('#odswiez-pdf').hidden = w !== 'pdf';
    if (w === 'pdf' && !pdfAktualny) pokazPdf();
  };
  const pokazSkan = bajty => { const t = O.typPliku(bajty); pokazW('#ramka-skan', bajty, TYPY[t], t === 'pdf' ? '#' + widokPdf() : ''); ustawWidok('skan'); };

  /* Wrzucone pliki: aplikacja rozpoznaje, co jest czym, a człowiek to zatwierdza */
  const rozpoznaj = async lista => {
    const wBib = [], tresc = new Map(), osoby = k => aktBib()[k].map(x => x.nazwa);
    for (const p of lista) wBib.push(F.podlaczony ? await F.wBibliotece(p.bajty) : null);
    const nowe = lista.filter((_, i) => !wBib[i]);
    let blad = '';
    if (nowe.length) try { (await O.trescPlikow(nowe, t => powiedz(t, false, 0))).forEach((t, i) => tresc.set(nowe[i], t)); ustawPasek(); } catch (e) { blad = e.message; } // bez odczyt.js zostaje nazwa pliku
    if (blad) powiedz(blad, true, 0);
    return lista.map((p, i) => ({ ...p, wBib: wBib[i], druk: !!tresc.get(p)?.druk, ...O.rodzajPliku(p.nazwa, tresc.get(p), osoby('zglaszajacy'), osoby('instalatorzy')) }));
  };
  const rozdziel = async l => {
    const w = l.length === 1 && l[0].rodzaj && !l[0].uwaga && !l[0].wBib ? l : await O.oknoPlikow(l);
    if (!w) return;
    if (w.some(p => ['pelnKlient', 'pelnFirma', 'sep'].includes(p.rodzaj))) { S.jedenSkan = false; wpiszPola(); }
    const skan = w.find(p => p.rodzaj === 'skan'), plik = ({ nazwa, bajty }) => ({ nazwa, bajty });
    if (skan) { zapomnij(zadanie); pokazSkan(skan.bajty); if (pliki.skan) await usunPliki('skan'); if (skan.druk) { zadanie = zlecOdczyt(skan.bajty, id); stanCzytania(); } }
    for (const p of w) await dodajPliki(p.rodzaj, [plik(p)]);
    if (!skan?.druk) powiedz('Dodano: ' + w.map(p => p.nazwa + ' (' + O.NAZWY_PLIKOW[p.rodzaj].toLowerCase() + ')').join(', ') + '.', false, 10000);
  };
  let przyjmuje = false;
  const przyjmij = async lista => {
    if (!lista.length) return;
    if (przyjmuje) return powiedz('Poczekaj, aż aplikacja skończy sprawdzać poprzednie pliki.', true);
    przyjmuje = true;
    const przyciski = [$('#otworz-skan'), $('#wybierz-pliki')], sprawa = S, gdzie = ekran;
    przyciski.forEach(b => (b.disabled = true));
    await zajety(null, async () => {
      const l = await rozpoznaj(lista);
      if (gdzie !== ekran || (gdzie === 'sprawa' && S !== sprawa)) return powiedz('Pliki nie zostały dodane, bo w międzyczasie otwarto coś innego. Wrzuć je ponownie.', true, 0);
      if (gdzie === 'sprawa') return rozdziel(l);
      if (l.filter(p => p.rodzaj === 'skan').length > 1) return wieleSpraw(l);
      if (!(await nowaSprawa())) return;
      if (F.podlaczony) for (const p of l) p.wBib ??= await F.wBibliotece(p.bajty); // folder mógł zostać otwarty dopiero teraz
      await rozdziel(l);
    });
    przyjmuje = false;
    przyciski.forEach(b => (b.disabled = false));
  };
  /* Skany kilku klientów: każdy dostaje własną sprawę, a odczyt idzie po kolei w tle */
  const wieleSpraw = async l => {
    const w = await O.oknoPlikow(l, true);
    if (!w) return;
    await zapytajOFolder('Anuluj');
    if (!F.podlaczony) throw new Error('Kilka spraw naraz da się utworzyć tylko w folderze.');
    await wczytajBiblioteke();
    for (const p of w) {
      const nr = await F.nowaSprawa(skrot(p.nazwa.replace(/\.\w+$/, ''))), plik = await F.dodajPlik(nr, p.nazwa, p.bajty);
      await F.zapiszSprawe(nr, doZapisu(swieza(), { skan: [{ nazwa: p.nazwa, plik }] }), 0);
      zlecOdczyt(p.bajty, nr);
    }
    await rysujSprawy();
    powiedz('Utworzone sprawy: ' + w.length + '. Dane odczytują się po kolei, około minuty na skan. Gdy przy sprawie pojawi się „sprawdź odczyt”, otwórz ją. Nie zamykaj w tym czasie aplikacji.', false, 20000);
  };

  /* Odczyt pisma ze skanu. Trwa kilkadziesiąt sekund, w tym czasie można dalej pracować, także w innej sprawie. */
  const kolejnosc = [];
  let czyta = false;
  const zlecOdczyt = (bajty, nr) => { const z = { bajty, stan: 'czeka', tekst: 'Odczyt skanu czeka w kolejce.' }; if (nr) odczyty.set(nr, z); kolejnosc.push(z); czytajKolejke(); return z; };
  const zapomnij = z => { if (!z) return; z.porzucony = true; for (const [k, v] of odczyty) if (v === z) odczyty.delete(k); if (zadanie === z) zadanie = null; };
  const postepOdczytu = z => { if (z === zadanie && ekran === 'sprawa') powiedz(z.tekst + ' Możesz w tym czasie pracować dalej.', false, 0); };
  const czytajKolejke = async () => {
    if (czyta) return;
    czyta = true;
    for (let z; (z = kolejnosc.shift());) {
      if (z.porzucony) continue;
      z.stan = 'czyta';
      if (ekran === 'sprawy') filtruj(); else if (z === zadanie && ekran === 'sprawa') odswiez();
      try { z.wynik = await O.odczytajSkan(z.bajty, t => { z.tekst = t; postepOdczytu(z); }); z.stan = 'gotowy'; } catch (e) { console.warn(e); z.stan = 'blad'; z.tekst = e.message; }
      if (z === zadanie && ekran === 'sprawa') pokazOdczyt(); else if (ekran === 'sprawy') filtruj();
    }
    czyta = false;
  };
  const stanCzytania = () => {
    const b = $('#czytaj-skan'), s = zadanie?.stan;
    b.hidden = !pliki.skan; b.disabled = s === 'czeka' || s === 'czyta'; b.textContent = b.disabled ? 'Odczytuję skan…' : s === 'gotowy' ? 'Sprawdź odczyt' : 'Odczytaj dane ze skanu';
    b.classList.toggle('glowny', !b.disabled && (s === 'gotowy' || czekaNaSkan())); $('#otworz-skan').classList.toggle('glowny', !pliki.skan && czekaNaSkan());
  };
  const pokazOdczyt = async () => {
    const z = zadanie, sprawa = S;
    if (z.stan === 'blad') { zapomnij(z); odswiez(); return powiedz(z.tekst, true, 0); }
    odswiez();
    if (z.stan !== 'gotowy') return postepOdczytu(z);
    ustawPasek();
    const w = await O.oknoOdczytu(z.wynik, S.urzadzenia.length > 0);
    if (!w || S !== sprawa) return; // odrzucony odczyt można jeszcze otworzyć przyciskiem
    zapomnij(z); wstawOdczyt(w); doEtapu(2);
    const nowe = await zajety(null, naucz);
    if (S === sprawa) powiedz('Wstawiono dane ze skanu. Uzupełnij jeszcze to, o co pyta aplikacja.' + (nowe ? ' ' + nowe : ''), false, 12000);
  };
  const wstawOdczyt = w => {
    for (const [p, v] of [['klient.nazwa', w.nazwa], ['klient.id', w.pesel], ['klient.email', w.email], ['klient.tel', w.tel], ['siec.ppe', w.ppe], ['siec.licznik', w.licznik], ['siec.moc', w.moc], ['siec.zabezp', w.zabezp]]) if (v.trim()) { ustaw(p, v.trim()); dotkniete.add(p); }
    if (w.pesel.trim()) S.klient.typ = 'osoba';
    if (Object.values(w.adres).some(v => v.trim())) for (const [k, v] of Object.entries(w.adres)) S.klient[k] = v.trim(); // adres tylko w całości, bez mieszania ze starym
    S.podpis.miejscowosc ||= S.klient.poczta || S.klient.miejscowosc;
    if (w.wstawUrzadzenia) {
      const zModelu = (rodzaj, id) => { const k = O.katalog[rodzaj].find(x => x.id === id); return Object.assign(nowyWiersz(rodzaj), { model: k.id, opis: k.opis, moc: zPrzecinkiem(k.moc) }); };
      const l = [], stare = O.mocStarych(w), moc = x => (x ? zPrzecinkiem(x) : ''), nazwa = (przed, v) => (v.trim() ? przed + v.trim() : '');
      if (w.ile.trim()) l.push({ ...nowyWiersz('modul'), ile: w.ile.trim() }); // druk nie podaje modelu nowych modułów
      if (w.falownikModel) l.push(zModelu('falownik', w.falownikModel));
      if (w.magazynModel) l.push(zModelu('magazyn', w.magazynModel));
      if (w.moduly.trim() || w.ileStarych.trim()) l.push({ ...nowyWiersz('modul', 'istniejacy'), opis: nazwa('Moduły PV ', w.moduly), moc: moc(stare.modul), ile: w.ileStarych.trim() });
      if (w.staryFalownik.trim()) l.push({ ...nowyWiersz('falownik', 'istniejacy'), opis: nazwa('Falownik ', w.staryFalownik), moc: moc(stare.falownik) });
      S.urzadzenia = l;
      for (const u of l) if (u.rodzaj === 'magazyn') wstawMagazyn(u, O.katalog.magazyn.find(x => x.id === u.model));
      const integ = O.katalog.integrator;
      if (O.oblicz(S).integrator && integ.length === 1 && !S.integrator.producent && !S.integrator.typ) Object.assign(S.integrator, { producent: integ[0].producent, typ: integ[0].typ }); // jedyny w Bibliotece, widać go w podsumowaniu
      rysujUrzadzenia(); rysujWybory();
    }
    pytane = new Set(); wszystko = false;
    wpiszPola(); zmiana();
  };
  $('#czytaj-skan').onclick = () => { zadanie ||= zlecOdczyt(pliki.skan[0].bajty, id); pokazOdczyt(); };
  $$('[data-widok]').forEach(b => (b.onclick = () => ustawWidok(b.dataset.widok)));
  $('#odswiez-pdf').onclick = pokazPdf;
  $('#otworz-skan').onclick = $('#wybierz-pliki').onclick = async () => przyjmij(await wybierzPliki());
  // Upuścić można w dowolnym miejscu okna
  const podswietl = jest => { $('#strefa').classList.toggle('upusc', jest); $('#wrzutnia').classList.toggle('upusc', jest); };
  addEventListener('dragover', e => { e.preventDefault(); podswietl(!$('dialog')); });
  addEventListener('dragleave', e => { if (!e.relatedTarget) podswietl(false); });
  addEventListener('drop', e => {
    e.preventDefault(); podswietl(false);
    if ($('dialog')) return;
    if (!['sprawy', 'sprawa'].includes(ekran)) return powiedz('Pliki upuść na liście spraw albo w otwartej sprawie.', true);
    const l = wczytajUpuszczone(e.dataTransfer);
    zajety(null, async () => przyjmij(await l));
  });

  /* ---------- Zdarzenia ---------- */
  $$('[data-ekran]').forEach(b => (b.onclick = () => idzEkran(b.dataset.ekran)));
  $('#powrot').onclick = () => idzEkran('sprawy');
  $('#nowa').onclick = e => zajety(e.currentTarget, nowaSprawa);
  $('#przyklad').onclick = async () => { if (await moznaWyjsc()) { O.ustawKatalog(bibPrzyklad); zaladuj(O.przyklad(), { przyklad: true }); } };
  $('#zapisz').onclick = () => {
    pobierz(JSON.stringify({ ...doZapisu(), pliki: {} }, null, 2), 'Sprawa_' + skrot() + '.osd.json', 'application/json');
    brudne = false;
    powiedz('Sprawa zapisana w pobranych plikach, bez PESEL i bez załączników. Plik zawiera dane klienta.');
  };
  $('#wczytaj').onclick = () => $('#plik-sprawy').click();
  $('#plik-sprawy').onchange = e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) zajety($('#wczytaj'), async () => {
      let d; try { d = JSON.parse(await f.text()); } catch { d = null; }
      zaladuj(stanZPliku(d));
      if (F.podlaczony) { brudne = true; await zapisz(true); }
      powiedz('Wczytano sprawę. PESEL i załączniki trzeba dodać ponownie.');
    });
  };
  const poPolaczeniu = async () => { await wczytajBiblioteke(); await rysujSprawy(); };
  $('#wybierz-folder').onclick = $('#zmien-folder').onclick = e => zajety(e.currentTarget, async () => { await F.wybierz(); await poPolaczeniu(); });
  $('#polacz-folder').onclick = e => zajety(e.currentTarget, async () => { if (await polaczZapamietany()) await poPolaczeniu(); else powiedz('Bez zgody na zapis nie da się otworzyć folderu.', true); });
  $('#odswiez-liste').onclick = rysujSprawy;
  $('#szukaj').oninput = $('#filtr').onchange = filtruj;
  $('#filtr').append(...[['aktywne', 'Aktywne'], ['', 'Wszystkie'], ...O.STATUSY].map(([v, t]) => el('option', { value: v, textContent: t })));

  const f = $('#formularz');
  f.addEventListener('submit', e => e.preventDefault());
  $('#ekran-sprawa').addEventListener('input', e => {
    const p = e.target.dataset?.p;
    if (!p) return;
    ustaw(p, e.target.type === 'checkbox' ? e.target.checked : e.target.value);
    if (p === 'obieg.status' && S.obieg.status === 'wyslane' && !S.obieg.wyslano) S.obieg.wyslano = O.dzis();
    if (p.startsWith('obieg.')) wpiszPola();
    if (p === 'lok.taki' && !S.lok.taki && !Object.entries(S.lok).some(([k, v]) => k !== 'taki' && v)) { for (const k of ['miejscowosc', 'kod', 'ulica', 'nr']) S.lok[k] = S.klient[k]; wpiszPola(); } // zwykle różni się tylko część adresu
    if (ADRES.test(p)) podpowiedzAdres(p, true);
    if (p === 'podpis.forma' && S.podpis.forma) zajety(null, zapamietajForme);
    zmiana();
  });
  /* „Zapoznałam/zapoznałem się” zależy od osoby, więc wystarczy wybrać raz */
  const zapamietajForme = async () => {
    const { nazwa } = S.kontakt, { forma } = S.podpis, szukaj = b => b.zglaszajacy.find(x => x.nazwa.trim().toLowerCase() === nazwa.trim().toLowerCase() && !x.forma);
    if (wFolderze() && szukaj(bib)) bib = await F.zmienBiblioteke(O.pustaBiblioteka(profilFirmy), b => { const x = szukaj(b); if (x) x.forma = forma; });
  };
  /* Kod podpowiada miejscowości, a miejscowość kody. Samo wpisuje się tylko to, co jest jednoznaczne. */
  const ADRES = /^(klient|lok|instalator)\.(kod|poczta|miejscowosc)$/;
  let spis = null;
  const podpowiedzAdres = (p, wpisano) => {
    spis ||= O.listaKodow($('#dane-kody').textContent);
    const [g, k] = p.split('.'), a = S[g], opcje = (lista, l) => $(lista).replaceChildren(...l.map(v => el('option', { value: v })));
    if (k === 'kod') {
      const kod = O.postacKodu(a.kod), l = spis.miejscowosci(kod);
      if (wpisano && kod !== a.kod) { a.kod = kod; wpiszPola(); }
      if (wpisano && l.length === 1 && !a.miejscowosc.trim()) { a.miejscowosc = l[0]; wpiszPola(); }
      opcje('#podp-kody', a.kod.trim() ? [] : spis.kody(a.poczta || a.miejscowosc));
      const m = $(`[data-p="${g}.miejscowosc"]`); m.placeholder = l.length > 1 ? 'wybierz z listy (' + l.length + ')' : '';
    } else { const l = spis.miejscowosci(a.kod); opcje('#podp-miejsca', l.length ? l : spis.szukaj(a[k])); }
  };
  f.addEventListener('focusin', e => { const p = e.target.dataset?.p; strona = +e.target.closest('[data-panel]')?.dataset.panel || strona; if (p && ADRES.test(p)) podpowiedzAdres(p, false); });
  f.addEventListener('focusout', e => {
    const p = e.target.dataset?.p;
    if (!p) return;
    dotkniete.add(p);
    if (/^(kontakt|instalator|integrator)\./.test(p)) rysujWybory();
    // Podpowiedź: miejscowość przy podpisach jak poczta klienta (tak było w szablonie biura)
    if (p === 'klient.miejscowosc' && !S.podpis.miejscowosc) { S.podpis.miejscowosc = S.klient.poczta.trim() || S.klient.miejscowosc.trim(); wpiszPola(); }
    if (p === 'klient.nazwa' && brudne) planujZapis();
    setTimeout(odswiez, 150); // po kliknięciu, żeby układ nie uciekł spod kursora
  });
  $('#dotyczy').append(...O.DOTYCZY.map(([n, t]) => {
    const i = el('input', { type: 'checkbox', value: n });
    i.onchange = () => { S.zgl.dotyczy = $$('#dotyczy input:checked').map(x => x.value); dotkniete.add('zgl.dotyczy'); zmiana(); };
    return el('label', { className: 'zaznacz' }, i, ' ' + t);
  }));
  $$('select[data-p="obieg.status"]').forEach(s => s.append(...O.STATUSY.map(([v, t]) => el('option', { value: v, textContent: t }))));
  $$('[data-dodaj]').forEach(b => (b.onclick = () => {
    const r = b.dataset.dodaj;
    S.urzadzenia.push(...(r === 'istniejaca' ? [nowyWiersz('modul', 'istniejacy'), nowyWiersz('falownik', 'istniejacy')] : [nowyWiersz(r)]));
    rysujUrzadzenia(); zmiana();
    const w = $$('#urzadzenia .urzadzenie'), c = w[w.length - (r === 'istniejaca' ? 2 : 1)];
    (r === 'istniejaca' ? $('[data-p$=".opis"]', c) : $$('select', c)[2]).focus();
  }));
  $('#pokaz-wszystko').onclick = () => { wszystko = !wszystko; wszystkieBledy ||= !recznie; pytane = new Set(); odswiez(); doEtapu(2); };
  $('#recznie').onclick = () => { recznie = wszystko = true; odswiez(); $('[data-p="klient.nazwa"]').focus(); };
  addEventListener('beforeunload', e => { if ((ekran === 'sprawa' && brudne && !przyklad) || [...odczyty.values()].some(z => z.stan !== 'blad')) e.preventDefault(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && ekran === 'sprawa' && brudne) zapisz(false); });

  /* Start */
  pokazEkran('sprawy');
  (async () => {
    if (F.obslugiwany()) zapamietany = await F.zapamietany().catch(() => null);
    await rysujSprawy();
  })();
})();
