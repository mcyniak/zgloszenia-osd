/* Ekran Biblioteka: osoby, instalatorzy, urządzenia i ich stałe dokumenty */
(function (g) {
  const O = (g.OSD = g.OSD || {}), { el, guzik, okno, zapytaj, powiedz, zajety, wybierzPliki, pokazPlik } = O.ui, F = O.folder;
  const GRUPY = { falownik: 'Falowniki', magazyn: 'Magazyny energii', modul: 'Moduły PV', integrator: 'Integratory' };
  const zaznaczone = new Set();

  const POLA_OSOBY = [
    { p: 'nazwa', et: 'Imię i nazwisko', wymagane: true }, { p: 'forma', et: 'Forma w oświadczeniu', typ: 'wybor', opcje: [['', 'nie wybrano'], ['k', 'zapoznałam się'], ['m', 'zapoznałem się']] },
    { p: 'email', et: 'E-mail' }, { p: 'tel', et: 'Telefon' },
    { p: 'pelnomocnictwo', et: 'Ma pełnomocnictwo firmowe do Energi', typ: 'tak' },
  ];
  const POLA_INST = [
    { p: 'firma', et: 'Firma', s: 4, wymagane: true }, { p: 'id', et: 'PESEL lub NIP', s: 2 }, { p: 'nazwa', et: 'Imię i nazwisko', s: 2, wymagane: true }, { p: 'tel', et: 'Telefon', s: 2 }, { p: 'email', et: 'E-mail', s: 2 },
    { p: 'ulica', et: 'Ulica', s: 4 }, { p: 'nr', et: 'Nr domu', s: 1 }, { p: 'lokal', et: 'Nr lokalu', s: 1 }, { p: 'kod', et: 'Kod', s: 1, podp: '00-000' }, { p: 'miejscowosc', et: 'Miejscowość', s: 3 }, { p: 'gmina', et: 'Gmina', s: 2 },
    { p: 'dozor', et: 'Świadectwo D', s: 2 }, { p: 'eksploatacja', et: 'Świadectwo E', s: 2 }, { p: 'wazneDo', et: 'D i E ważne do', typ: 'data', s: 2 }, { p: 'certOze', et: 'Certyfikat instalatora OZE' }, { p: 'budowlane', et: 'Uprawnienia budowlane' },
  ];
  const L = (p, et) => ({ p, et, typ: 'liczba', s: 2 });
  const WSPOLNE = [{ p: 'model', et: 'Model', s: 2, wymagane: true }, { p: 'opis', et: 'Nazwa w formularzu', s: 4, wymagane: true }, { ...L('moc', 'Moc 1 szt. [kW]'), wymagane: true }];
  const POLA_URZ = {
    modul: WSPOLNE,
    falownik: [...WSPOLNE, { p: 'typ', et: 'Typ', s: 2 }, { p: 'fazy', et: 'Liczba faz', typ: 'wybor', opcje: [['3', '3'], ['1', '1']], s: 2 }, { p: 'cert.nr', et: 'Numer certyfikatu', s: 2 }, { p: 'cert.wazny', et: 'Certyfikat ważny do', typ: 'data', s: 2 }, { p: 'cert.oprogramowanie', et: 'Wersja oprogramowania', s: 2 }],
    magazyn: [...WSPOLNE, { p: 'zalC.producent', et: 'Producent', s: 2 }, { p: 'zalC.technologia', et: 'Technologia', s: 2 }, { p: 'zalC.typ', et: 'Typ zasobnika', s: 6 }, L('zalC.mocZ', 'Moc zasobnika [kW]'), L('zalC.liczba', 'Liczba zasobników'), L('zalC.poj', 'Pojemność [kWh]'), L('zalC.spraw', 'Sprawność cyklu [%]'), L('zalC.lad', 'Ładowanie [kW]'), L('zalC.rozl', 'Rozładowanie [kW]')],
    integrator: [{ p: 'producent', et: 'Producent', wymagane: true }, { p: 'typ', et: 'Typ lub model', wymagane: true }, { ...L('maks', 'Maks. liczba falowników'), s: 3 }],
  };

  O.rysujBiblioteke = (miejsce, api) => {
    const bib = api.bib(), dz = O.dzis();
    const zmien = (g2, fn) => zajety(g2, async () => { await api.zmien(fn); O.rysujBiblioteke(miejsce, api); });
    const usunNieuzywane = async (b, pliki) => {
      const uzywane = new Set([...b.zglaszajacy, ...b.instalatorzy].flatMap(x => x.pliki).concat(...Object.values(b.karty)).map(p => p.plik));
      for (const p of pliki) if (!uzywane.has(p.plik)) await F.usunZBiblioteki(p.plik);
    };
    const pliki = (lista, usun) => el('span', { className: 'pliki' }, lista.map(p => el('span', { className: 'plik' },
      guzik(p.nazwa, e => zajety(e.currentTarget, async () => pokazPlik(await F.plikBiblioteki(p.plik), p.nazwa)), 'cichy'),
      Object.assign(guzik('×', async e => { const b = e.currentTarget; if (await zapytaj('Usunąć „' + p.nazwa + '” z tego miejsca w bibliotece?', 'Usuń')) zmien(b, usun(p)); }, 'cichy'), { ariaLabel: 'Usuń plik ' + p.nazwa }))));
    const dodajPliki = async doCzego => {
      const nowe = await wybierzPliki();
      if (!nowe.length) return;
      await zmien(null, async b => { for (const n of nowe) { const w = { nazwa: n.nazwa, plik: await F.dodajDoBiblioteki(n.nazwa, n.bajty) }; for (const l of doCzego(b)) l.push(w); } });
    };
    const znajdz = (b, k, x) => b[k].find(y => y.nazwa === x.nazwa);
    const zajeta = (k, w, x) => (bib[k].some(y => y !== x && y.nazwa.trim().toLowerCase() === w.nazwa.toLowerCase()) ? 'Taka osoba już jest w bibliotece' : null);

    /* Osoby i instalatorzy */
    const sekcjaOsob = (k, tytul, opis, pola, dokument, stan) => el('section', { className: 'blok' },
      el('div', { className: 'blok-gora' }, el('h2', { textContent: tytul }), guzik('Dodaj osobę', async e => {
        const b = e.currentTarget, w = await okno(tytul + ': nowa osoba', pola, {}, x => zajeta(k, x));
        if (w) zmien(b, z => { z[k].push({ ...w, pliki: [] }); });
      })),
      el('p', { className: 'opis', textContent: opis }),
      bib[k].length ? el('ul', { className: 'wpisy' }, bib[k].map(x => el('li', {},
        el('div', {}, el('strong', { textContent: x.nazwa }), el('p', { className: 'stan' }, stan(x)), x.pliki.length ? pliki(x.pliki, p => async z => { const y = znajdz(z, k, x); y.pliki = y.pliki.filter(q => q.plik !== p.plik); await usunNieuzywane(z, [p]); }) : el('p', { className: 'kom', textContent: 'Brak pliku: ' + dokument })),
        el('div', { className: 'przyciski' },
          guzik('Dodaj plik', () => dodajPliki(z => [znajdz(z, k, x).pliki])),
          guzik('Edytuj', async e => { const b = e.currentTarget, w = await okno(x.nazwa, pola, x, y => zajeta(k, y, x)); if (w) zmien(b, z => { Object.assign(znajdz(z, k, x), w); }); }),
          guzik('Usuń', async e => { const b = e.currentTarget; if (await zapytaj('Usunąć ' + x.nazwa + ' z biblioteki razem z plikami? Zapisane sprawy zostaną bez zmian.', 'Usuń')) zmien(b, async z => { z[k] = z[k].filter(y => y.nazwa !== x.nazwa); await usunNieuzywane(z, x.pliki); }); }))))) : el('p', { className: 'opis', textContent: 'Nikogo jeszcze nie ma.' }));

    /* Urządzenia */
    const waznosc = data => (data < dz ? ['po terminie', 'zle'] : O.dni(dz, data) <= 30 ? ['wkrótce wygasa', 'blisko'] : ['', '']);
    const klucz = (r, u) => r + ':' + u.id;
    const edytuj = async (b, r, u) => {
      const w = await okno((u ? '' : 'Nowe urządzenie: ') + (u ? u.model : GRUPY[r].toLowerCase()), POLA_URZ[r], u ? { ...u, fazy: String(u.fazy || 3) } : {}, x => {
        const id = u ? u.id : r === 'integrator' ? x.producent + ' ' + x.typ : x.model;
        return !u && O.katalog[r].some(y => y.id.toLowerCase() === id.toLowerCase()) ? 'Takie urządzenie już jest na liście' : null;
      });
      if (!w) return;
      if (r === 'integrator') { w.model = w.opis = w.producent + ' ' + w.typ; w.maks = w.maks || 0; }
      if (r === 'falownik') { w.fazy = +w.fazy; if (!w.cert.wazny) w.cert = null; }
      if (r === 'magazyn') w.zalC.mocL = w.moc;
      const nowe = { ...w, rodzaj: r, id: u ? u.id : w.model };
      zmien(b, z => { z.urzadzenia = z.urzadzenia.filter(y => !(y.rodzaj === r && y.id === nowe.id)); z.urzadzenia.push(nowe); });
    };
    const pasekKart = el('div', { className: 'pasek-kart' });
    const odswiezPasek = () => {
      const n = zaznaczone.size;
      const fal = [...zaznaczone].filter(k => k.startsWith('falownik:')).map(k => k.slice(9));
      pasekKart.replaceChildren(el('span', { textContent: n ? 'Zaznaczone modele: ' + n : 'Zaznacz modele, których dotyczy karta. Jedna karta może obejmować całą serię.' }),
        fal.length > 0 ? guzik('Zmień certyfikat (' + fal.length + ')', async e => {
          const b = e.currentTarget, w = await okno('Certyfikat falowników: ' + fal.join(', '), [{ p: 'nr', et: 'Numer certyfikatu', s: 2, wymagane: true }, { p: 'wazny', et: 'Ważny do', typ: 'data', s: 2, wymagane: true }, { p: 'oprogramowanie', et: 'Wersja oprogramowania', s: 2 }]);
          if (w) zmien(b, z => { for (const id of fal) { const u = O.katalog.falownik.find(x => x.id === id); if (!u) continue; z.urzadzenia = z.urzadzenia.filter(y => !(y.rodzaj === 'falownik' && y.id === id)); z.urzadzenia.push({ ...u, rodzaj: 'falownik', cert: w }); } zaznaczone.clear(); });
        }) : '',
        Object.assign(guzik('Dodaj kartę do zaznaczonych', async () => { const kl = [...zaznaczone]; await dodajPliki(z => kl.map(k => (z.karty[k] ||= []))); zaznaczone.clear(); odswiezPasek(); }, 'glowny'), { disabled: !n }));
    };
    const grupa = r => {
      const poleGrupy = el('input', { type: 'checkbox', ariaLabel: 'Zaznacz wszystkie: ' + GRUPY[r] });
      const wiersze = O.katalog[r].map(u => {
        const k = klucz(r, u), wlasne = bib.urzadzenia.some(y => y.rodzaj === r && y.id === u.id), wbud = O.katalogBazowy[r].some(y => y.id === u.id), karty = bib.karty[k] || [];
        const c = el('input', { type: 'checkbox', checked: zaznaczone.has(k), ariaLabel: 'Zaznacz ' + u.model });
        c.onchange = () => { if (c.checked) zaznaczone.add(k); else zaznaczone.delete(k); odswiezPasek(); };
        const w = r === 'falownik' && u.cert ? waznosc(u.cert.wazny) : null;
        return el('tr', {}, el('td', {}, c), el('td', { textContent: u.model }), el('td', { className: 'cyfry', textContent: r === 'integrator' ? (u.maks ? 'do ' + u.maks + ' fal.' : '') : O.ui.zPrzecinkiem(u.moc) + ' kW' }),
          el('td', {}, r !== 'falownik' ? '' : w ? [O.dataPL(u.cert.wazny) + ' ', w[0] && el('span', { className: 'znacznik ' + w[1], textContent: w[0] })] : el('span', { className: 'znacznik blisko', textContent: 'brak' })),
          el('td', {}, karty.length ? pliki(karty, p => async z => { z.karty[k] = (z.karty[k] || []).filter(q => q.plik !== p.plik); if (!z.karty[k].length) delete z.karty[k]; await usunNieuzywane(z, [p]); }) : el('span', { className: 'stan', textContent: 'brak' })),
          el('td', { className: 'przyciski' }, guzik('Edytuj', e => edytuj(e.currentTarget, r, u)),
            wlasne && guzik(wbud ? 'Przywróć' : 'Usuń', async e => { const b = e.currentTarget; if (await zapytaj(wbud ? 'Przywrócić wbudowane dane modelu ' + u.model + '?' : 'Usunąć ' + u.model + ' z listy?', wbud ? 'Przywróć' : 'Usuń')) zmien(b, async z => { z.urzadzenia = z.urzadzenia.filter(y => !(y.rodzaj === r && y.id === u.id)); if (!wbud) { const p = z.karty[k] || []; delete z.karty[k]; await usunNieuzywane(z, p); } }); })));
      });
      poleGrupy.onchange = () => wiersze.forEach(w => { const c = w.querySelector('input'); c.checked = poleGrupy.checked; c.onchange(); });
      return [el('tr', { className: 'grupa' }, el('th', {}, poleGrupy), el('th', { textContent: GRUPY[r] }), el('th', { textContent: r === 'integrator' ? 'Obsługuje' : 'Moc 1 szt.' }), el('th', { textContent: r === 'falownik' ? 'Certyfikat do' : '' }), el('th', { textContent: r === 'falownik' ? 'Karta i certyfikat' : 'Karta' }), el('th', {}, guzik('Dodaj', e => edytuj(e.currentTarget, r, null)))), wiersze];
    };
    odswiezPasek();
    miejsce.replaceChildren(
      sekcjaOsob('zglaszajacy', 'Osoby zgłaszające', 'Dodaj tu skan pełnomocnictwa firmowego. Dołączy się do każdej sprawy tej osoby.', POLA_OSOBY, 'pełnomocnictwo firmowe', x => [[x.email, x.tel].filter(Boolean).join(', '), ' ', el('span', { className: 'znacznik ' + (x.pelnomocnictwo ? 'ok' : 'zle'), textContent: x.pelnomocnictwo ? 'ma pełnomocnictwo' : 'bez pełnomocnictwa' })]),
      sekcjaOsob('instalatorzy', 'Instalatorzy', 'Dodaj tu skan uprawnień SEP. Dołączy się do każdej sprawy z tym instalatorem.', POLA_INST, 'uprawnienia SEP', x => { const w = x.wazneDo ? waznosc(x.wazneDo) : ['brak daty ważności', 'blisko']; return [x.firma + (x.wazneDo ? ', SEP do ' + O.dataPL(x.wazneDo) : ''), ' ', w[0] && el('span', { className: 'znacznik ' + w[1], textContent: w[0] })]; }),
      el('section', { className: 'blok' }, el('h2', { textContent: 'Urządzenia i karty katalogowe' }), pasekKart, el('div', { className: 'przewijane' }, el('table', { className: 'tabela' }, el('tbody', {}, Object.keys(GRUPY).flatMap(grupa).flat())))));
  };
})(globalThis);
