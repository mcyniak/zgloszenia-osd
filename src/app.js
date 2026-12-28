/* Ekrany aplikacji: lista spraw i edycja sprawy. Reguły są w logika.js, PDF w pdf.js, zapis w folder.js. */
(function () {
  const O = globalThis.OSD, F = O.folder;
  const { $, $$, el, guzik, wybor, zPrzecinkiem, powiedz, pasekDomyslny, zajety, zapytaj, TYPY, wczytajPliki, wybierzPliki } = O.ui;
  const b64 = id => Uint8Array.from(atob($('#' + id).textContent.trim()), c => c.charCodeAt(0));
  const profilFirmy = globalThis.PROFIL_FIRMY || {};
  const bibPrzyklad = O.pustaBiblioteka(O.profilPrzyklad);
  const NAZWY = { modul: 'Moduły PV', falownik: 'Falownik', magazyn: 'Magazyn energii' }, STANY = { nowy: 'nowe', istniejacy: 'istniejące', zdemontowany: 'zdemontowane' };
  const NAZWA_STATUSU = Object.fromEntries(O.STATUSY);

  let bib = O.pustaBiblioteka(profilFirmy);
  let S = O.nowaSprawa(), pliki = {}, krok = 1, pdfAktualny = false, dotkniete = new Set(), odwiedzone = new Set();
  let ekran = 'sprawy', przyklad = false, id = null, rewizja = 0, brudne = false, konflikt = false, kolejka = Promise.resolve(), zegarZapisu;
  const adresy = {};

  const aktBib = () => (przyklad ? bibPrzyklad : bib);
  const profil = () => ({ pelnomocnicy: O.pelnomocnicy(aktBib()) });
  const wFolderze = () => F.podlaczony && !przyklad;
  const czytaj = p => p.split('.').reduce((o, k) => o?.[k], S);
  const ustaw = (p, v) => { const k = p.split('.'), ost = k.pop(); k.reduce((o, x) => o[x], S)[ost] = v; };
  const skrot = () => (S.klient.nazwa || 'bez_nazwy').replace(/ł/g, 'l').replace(/Ł/g, 'L').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'bez_nazwy';

  /* ---------- Zapis i odczyt ---------- */
  const doZapisu = () => {
    const k = structuredClone(S);
    k.klient.id = ''; // PESEL/NIP służy tylko do kontroli
    return { aplikacja: 'zgloszenia-osd', ...k, pliki: Object.fromEntries(Object.entries(pliki).map(([m, l]) => [m, l.filter(p => p.plik).map(({ nazwa, plik }) => ({ nazwa, plik }))])) };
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
    const m = $('#ekran-biblioteka');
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
      $('#brak-folderow').hidden = mozna;
      return;
    }
    await zajety($('#odswiez-liste'), async () => {
      await wczytajBiblioteke();
      sprawy = (await F.lista()).map(({ id, dane, blad }) => {
        try { if (blad) throw 0; const s = stanZPliku(dane); return { id, s, zapisano: dane.zapisano || '', termin: O.termin(s), moc: O.oblicz(s).lacznie }; } catch { return { id, blad: true }; }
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
      const otworz = guzik(x.s.klient.nazwa || 'Bez nazwy', e => zajety(e.currentTarget, () => otworzSprawe(x.id)), 'odnosnik'), t = x.termin;
      return el('tr', {}, el('td', {}, otworz), el('td', { textContent: x.s.klient.miejscowosc }), el('td', {}, el('span', { className: 'znacznik st-' + x.s.obieg.status, textContent: NAZWA_STATUSU[x.s.obieg.status] })),
        el('td', {}, t ? [t.tekst + ' ', el('span', { className: t.poTerminie ? 'znacznik zle' : t.blisko ? 'znacznik blisko' : '', textContent: O.dataPL(t.data) })] : '–'),
        el('td', { className: 'cyfry', textContent: x.moc ? O.kw(x.moc) + ' kW' : '–' }), el('td', { textContent: x.zapisano ? new Date(x.zapisano).toLocaleDateString('pl-PL') : '' }));
    }));
    $('#lista-pusta').hidden = l.length > 0;
    $('#lista-pusta').textContent = sprawy.length ? 'Żadna sprawa nie pasuje do filtra.' : 'Nie ma jeszcze spraw. Zacznij od „Nowa sprawa”.';
  };

  /* Otwieranie sprawy */
  const zaladuj = (stan, op = {}) => {
    S = stan; pliki = op.pliki || {}; id = op.id || null; rewizja = op.rewizja || 0; przyklad = !!op.przyklad; konflikt = false; brudne = false;
    dotkniete = new Set(); odwiedzone = new Set(op.id ? [1, 2, 3] : []); pdfAktualny = false;
    O.ustawKatalog(aktBib());
    for (const r of Object.keys(adresy)) { URL.revokeObjectURL(adresy[r]); delete adresy[r]; $(r).removeAttribute('src'); }
    rysujUrzadzenia(); rysujWybory(); wpiszPola();
    $$('#dotyczy input').forEach(i => (i.checked = S.zgl.dotyczy.includes(i.value)));
    $('#zapisz').hidden = wFolderze();
    stanZapisu(id ? 'Zapisano' : '');
    pokazEkran('sprawa'); ustawWidok('skan');
    if (pliki.skan?.[0]) pokazSkan(pliki.skan[0].bajty);
    idzDo(1);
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
  const wstawOsobe = z => { Object.assign(S.kontakt, { nazwa: z.nazwa, email: z.email, tel: z.tel }); S.podpis.forma = z.forma || ''; };
  const wstawInstalatora = z => { for (const k of Object.keys(S.instalator)) S.instalator[k] = z[k] ?? ''; };
  const polaczZapamietany = async () => {
    try { return await F.polacz(zapamietany.uchwyt); } catch (e) { if (e.brakFolderu) { zapamietany = null; await rysujSprawy(); } throw e; }
  };
  const nowaSprawa = async () => {
    if (!(await moznaWyjsc())) return;
    // Bez folderu sprawa zniknęłaby po zamknięciu okna, więc najpierw pytamy o miejsce zapisu
    if (!F.podlaczony && F.obslugiwany()) {
      const jest = !!zapamietany;
      if (await zapytaj('Sprawy zapisują się w folderze, a teraz żaden nie jest otwarty.', jest ? 'Otwórz „' + zapamietany.nazwa + '”' : 'Wybierz folder', 'Pracuj bez zapisywania')) {
        if (jest) { if (!(await polaczZapamietany())) throw new Error('Bez zgody na zapis nie da się otworzyć folderu.'); } else await F.wybierz();
        await rysujSprawy();
      }
    }
    if (F.podlaczony) await zajety(null, wczytajBiblioteke);
    zaladuj(O.nowaSprawa());
    if (bib.zglaszajacy[0]) wstawOsobe(bib.zglaszajacy[0]);
    if (bib.instalatorzy[0]) wstawInstalatora(bib.instalatorzy[0]);
    const zb = O.zBiblioteki(S, bib);
    S.jedenSkan = !(zb.pelnFirma && zb.sep); // stałe dokumenty dołącza biblioteka
    rysujWybory(); wpiszPola(); odswiez();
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
      });
      const usun = Object.assign(guzik('Usuń', () => { S.urzadzenia.splice(n, 1); rysujUrzadzenia(); zmiana(); }, 'usun'), { ariaLabel: 'Usuń pozycję ' + (n + 1) });
      return el('div', { className: 'urzadzenie' }, pole('Urządzenie', rodzaj), pole('Stan', status), pole('Model z biblioteki', model), usun,
        el('div', { className: 'dol' }, pole('Nazwa w formularzu', tekst('opis')), pole('Moc 1 szt. [kW]', tekst('moc', 'decimal')), pole('Sztuk', tekst('ile', 'numeric'))));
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

    // Komunikaty przy polach: po dotknięciu pola albo po opuszczeniu kroku
    const naPole = new Map();
    for (const u of uwagi) if (!naPole.has(u.pole)) naPole.set(u.pole, u);
    const pokaz = u => u && (dotkniete.has(u.pole) || odwiedzone.has(u.krok) || u.krok === 5 || u.pole === 'lacznie' || u.pole === 'potw.ptpiree');
    const wstaw = (kom, u) => { const jest = pokaz(u); kom.textContent = jest ? u.tekst : ''; kom.classList.toggle('blad', !!jest && u.poziom === 'blad'); return jest; };
    $$('[data-p]').forEach(e => {
      const u = naPole.get(e.dataset.p), kom = u || e.closest('.pole')?.querySelector('.kom') ? komunikatPola(e) : null;
      if (!kom) return;
      const zle = !!wstaw(kom, u) && u.poziom === 'blad';
      e.closest('.pole').classList.toggle('zle', zle);
      e.setAttribute('aria-invalid', zle);
    });
    $$('[data-kom]').forEach(e => wstaw(e, naPole.get(e.dataset.kom)));

    $$('.kroki button').forEach(b => {
      const n = +b.dataset.krok, ile = uwagi.filter(u => u.krok === n && u.poziom === 'blad').length, zn = $('b', b);
      if (n === krok) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
      if (zn) { zn.hidden = !ile || !odwiedzone.has(n); zn.textContent = ile; zn.title = 'Błędy: ' + ile; }
    });
    if (krok === 4) rysujKontrole(uwagi);
  };
  const zmiana = () => { pdfAktualny = false; planujZapis(); odswiez(); oznaczPodglad(); };

  const idzDo = (n, pole) => {
    if (n !== krok) odwiedzone.add(krok);
    if (n === 4) [1, 2, 3].forEach(x => odwiedzone.add(x));
    krok = n;
    $$('[data-panel]').forEach(p => (p.hidden = +p.dataset.panel !== n));
    $('#wstecz').style.visibility = n === 1 ? 'hidden' : ''; $('#dalej').hidden = n === 5;
    odswiez();
    $('#formularz').scrollTop = 0;
    const cel = pole && ($$('[data-p]').find(e => e.dataset.p === pole) || $$('[data-kom]').find(e => e.dataset.kom === pole));
    if (cel) { cel.scrollIntoView({ block: 'center' }); cel.focus?.(); }
  };

  /* Krok 4: kontrola i pliki */
  const wymagane = () => {
    const zb = O.zBiblioteki(S, aktBib());
    return O.zalaczniki(S).filter(z => !(S.jedenSkan && z.grupa === 'skan' && z.id !== 'zgloszenie')).map(z => {
      const wlasne = pliki[z.id] || [], b = zb[z.id];
      return { ...z, wlasne, bibl: wlasne.length ? null : b, jest: !!wlasne.length || !!(b?.pliki.length && !b.brak.length) };
    });
  };
  const rysujKontrole = uwagi => {
    const bl = uwagi.filter(u => u.poziom === 'blad'), uw = uwagi.filter(u => u.poziom === 'uwaga');
    const lista = (tytul, klasa, l) => (l.length ? [el('h3', { textContent: tytul + ' (' + l.length + ')' }), el('ul', { className: klasa }, l.map(u => el('li', {}, guzik(u.tekst, () => idzDo(u.krok, u.pole)))))] : []);
    $('#lista-kontroli').replaceChildren(...(bl.length ? lista('Do poprawy', 'blad', bl) : [el('p', { className: 'gotowe', textContent: uw.length ? 'Brak błędów. Przejrzyj uwagi.' : 'Brak błędów i uwag.' })]), ...lista('Uwagi', 'uwaga', uw));
    const f = wFolderze(), p = $('#pobierz-pdf');
    p.textContent = (bl.length ? 'Szkic: ' : '') + (f ? 'Zapisz PDF w folderze sprawy' : 'Pobierz PDF do podpisu') + (bl.length ? ' (błędy: ' + bl.length + ')' : ''); p.classList.toggle('szkic', !!bl.length);
    $('#jeden-skan-opis').textContent = S.jedenSkan ? 'Zgłoszenie, pełnomocnictwa i uprawnienia są w jednym skanie' : 'Jeden skan zawiera wszystkie podpisane dokumenty';
    const w = wymagane();
    $('#zalaczniki').replaceChildren(...w.map(z => {
      const nazwa = S.jedenSkan && z.id === 'zgloszenie' ? 'Skan: podpisane zgłoszenie, oba pełnomocnictwa, uprawnienia SEP' : z.nazwa;
      const opis = z.wlasne.length ? z.wlasne.map(x => x.nazwa).join(', ') : z.bibl?.pliki.length ? 'Z biblioteki: ' + z.bibl.pliki.map(x => x.nazwa).join(', ') : '';
      const brak = z.wlasne.length ? '' : z.bibl?.pliki.length ? (z.bibl.brak.length ? 'Brak karty: ' + z.bibl.brak.join(', ') : '') : (z.opcjonalny ? '' : 'Brak pliku. ') + (z.uwaga || '');
      return el('li', {}, el('strong', { textContent: nazwa }), el('div', { className: 'przyciski' },
        guzik(z.wlasne.length ? 'Dodaj kolejny' : z.jest ? 'Użyj innego' : 'Wybierz plik', async e => { const b = e.currentTarget; const l = await wybierzPliki(); zajety(b, () => dodajPliki(z.id, l)); }),
        z.wlasne.length > 0 && guzik('Usuń', e => zajety(e.currentTarget, () => usunPliki(z.id)))),
      el('span', { className: 'stan' }, opis && el('span', { className: z.jest ? 'jest' : '', textContent: opis }), opis && brak ? '. ' : '', brak));
    }));
    const br = w.filter(z => !z.jest && !z.opcjonalny).length, g = $('#pobierz-zip');
    g.disabled = !w.some(z => z.wlasne.length || z.bibl?.pliki.length);
    g.textContent = (f ? 'Przygotuj pliki do wysłania' : 'Pobierz komplet (ZIP)') + (br ? ' (brakuje: ' + br + ')' : ''); g.classList.toggle('szkic', !!br);
    $('#opis-plikow').textContent = f ? 'Aplikacja niczego nie wysyła. Pliki trafią do podfolderu „Do wyslania”, skąd dołączysz je na stronie Energi.' : 'Aplikacja niczego nie wysyła. Pliki z paczki dołącz ręcznie na stronie Energi.';
  };
  const upewnijFolder = async () => { if (!wFolderze()) return false; brudne = true; await zapisz(true); if (!id) throw new Error('Nie udało się utworzyć folderu sprawy.'); return true; };
  const dodajPliki = async (miejsce, lista) => {
    if (!lista.length) return;
    (pliki[miejsce] ||= []).push(...lista);
    zmiana();
    await zapisz(false);
  };
  const usunPliki = async miejsce => {
    const l = pliki[miejsce] || [];
    delete pliki[miejsce];
    if (wFolderze() && id) for (const p of l) if (p.plik) await F.usunPlik(id, p.plik);
    zmiana();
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
  $('#pobierz-pdf').onclick = e => zajety(e.currentTarget, async () => {
    const szkic = O.sprawdz(S, profil()).some(u => u.poziom === 'blad'), r = await zrobPdf(), nazwa = (szkic ? 'SZKIC_' : '') + 'Zgloszenie_Energa_' + skrot() + '.pdf';
    if (await upewnijFolder()) {
      await F.zapiszFormularz(id, nazwa, r.bajty).catch(x => { throw new Error('Nie da się zapisać „' + nazwa + '”. Zamknij ten plik, jeśli jest otwarty. (' + x.message + ')'); });
      pokazW('#ramka-pdf', r.bajty, 'application/pdf', '#' + widokPdf()); pdfAktualny = true; ustawWidok('pdf');
    } else pobierz(r.bajty, nazwa, 'application/pdf');
    if (r.zaDlugie.length) return;
    const st = szkic ? '' : posun('podpis');
    if (st) { pdfAktualny = true; oznaczPodglad(); }
    if (wFolderze()) powiedz('Zapisano „' + nazwa + '” w folderze sprawy ' + id + '.' + st);
  });
  $('#pobierz-zip').onclick = e => zajety(e.currentTarget, async () => {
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
    const strona = { 2: 2, 3: 3 }[krok] || 1;
    pokazW('#ramka-pdf', (await zrobPdf()).bajty, 'application/pdf', '#page=' + strona + '&' + widokPdf());
    pdfAktualny = true; oznaczPodglad();
  });
  const ustawWidok = w => {
    $$('[data-widok]').forEach(b => b.setAttribute('aria-pressed', b.dataset.widok === w));
    $('#ramka-skan').hidden = w !== 'skan' || !adresy['#ramka-skan']; $('#pusto').hidden = w !== 'skan' || !!adresy['#ramka-skan'];
    $('#ramka-pdf').hidden = w !== 'pdf'; $('#otworz-skan').hidden = w !== 'skan'; $('#czytaj-skan').hidden = w !== 'skan' || !adresy['#ramka-skan']; $('#odswiez-pdf').hidden = w !== 'pdf';
    if (w === 'pdf' && !pdfAktualny) pokazPdf();
  };
  const pokazSkan = bajty => { const t = O.typPliku(bajty); pokazW('#ramka-skan', bajty, TYPY[t], t === 'pdf' ? '#' + widokPdf() : ''); ustawWidok('skan'); };
  const otworzSkan = lista => zajety($('#otworz-skan'), async () => {
    if (!lista.length) return;
    pokazSkan(lista[0].bajty);
    if (pliki.skan) await usunPliki('skan');
    await dodajPliki('skan', [lista[0]]);
  });
  /* Odczyt pisma ze skanu. Trwa kilkadziesiąt sekund, w tym czasie można dalej pracować. */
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
      rysujUrzadzenia();
    }
    wpiszPola(); zmiana();
  };
  $('#czytaj-skan').onclick = e => zajety(e.currentTarget, async () => {
    const sprawa = S, skan = pliki.skan[0];
    const wynik = await O.odczytajSkan(skan.bajty, t => { if (S === sprawa) powiedz(t + ' Możesz w tym czasie pracować dalej.', false, 0); });
    if (S !== sprawa || ekran !== 'sprawa') return; // otwarto już inną sprawę
    ustawPasek();
    const w = await O.oknoOdczytu(wynik, S.urzadzenia.length > 0);
    if (w) { wstawOdczyt(w); idzDo(1); powiedz('Wstawiono dane ze skanu.' + (w.wstawUrzadzenia && w.ile ? ' W kroku „Urządzenia” wybierz model nowych modułów, bo druk go nie podaje.' : '')); }
  });
  $$('[data-widok]').forEach(b => (b.onclick = () => ustawWidok(b.dataset.widok)));
  $('#odswiez-pdf').onclick = pokazPdf;
  $('#otworz-skan').onclick = async () => otworzSkan(await wybierzPliki());
  const strefa = $('#strefa');
  addEventListener('dragover', e => { e.preventDefault(); strefa.classList.toggle('upusc', strefa.contains(e.target)); });
  addEventListener('dragleave', e => { if (!e.relatedTarget) strefa.classList.remove('upusc'); });
  addEventListener('drop', async e => { e.preventDefault(); strefa.classList.remove('upusc'); if (strefa.contains(e.target)) otworzSkan(await wczytajPliki([...e.dataTransfer.files].slice(0, 1))); });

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
    zmiana();
  });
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
  $$('.kroki button').forEach(b => (b.onclick = () => idzDo(+b.dataset.krok)));
  $('#dalej').onclick = () => idzDo(krok + 1);
  $('#wstecz').onclick = () => idzDo(krok - 1);
  addEventListener('beforeunload', e => { if (ekran === 'sprawa' && brudne && !przyklad) e.preventDefault(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && ekran === 'sprawa' && brudne) zapisz(false); });

  /* Start */
  pokazEkran('sprawy');
  (async () => {
    if (F.obslugiwany()) zapamietany = await F.zapamietany().catch(() => null);
    await rysujSprawy();
  })();
})();
