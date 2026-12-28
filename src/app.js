/* Interfejs. Cała logika reguł jest w logika.js, a obsługa PDF w pdf.js. */
(function () {
  const O = globalThis.OSD, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const b64 = id => Uint8Array.from(atob($('#' + id).textContent.trim()), c => c.charCodeAt(0));
  const el = (tag, wl = {}, ...dzieci) => { const e = Object.assign(document.createElement(tag), wl); e.append(...dzieci); return e; };
  const profilFirmy = globalThis.PROFIL_FIRMY || {};

  let profil = profilFirmy, S = O.nowaSprawa(profil), krok = 1, zmieniono = false, widok = 'skan', pdfAktualny = false;
  let dotkniete = new Set(), odwiedzone = new Set(), pliki = {}, jedenSkan = true;
  const adresy = {};

  const czytaj = p => p.split('.').reduce((o, k) => o?.[k], S);
  const ustaw = (p, v) => { const k = p.split('.'), ost = k.pop(); k.reduce((o, x) => o[x], S)[ost] = v; };
  const zPrzecinkiem = v => (typeof v === 'number' ? String(v).replace('.', ',') : v);

  /* Komunikaty */
  let zegar;
  const powiedz = (tekst, zly = false, czas = 6000) => {
    const p = $('#pasek');
    clearTimeout(zegar);
    p.textContent = tekst; p.hidden = false; p.classList.toggle('zly', zly);
    if (czas) zegar = setTimeout(domyslnyPasek, czas);
  };
  const domyslnyPasek = () => {
    const p = $('#pasek');
    p.classList.remove('zly');
    if (profil === O.profilPrzyklad) { p.textContent = 'To przykład z fikcyjnymi danymi. Aby zacząć prawdziwe zgłoszenie, wybierz „Nowa sprawa”.'; p.hidden = false; }
    else if (!globalThis.PROFIL_FIRMY) { p.textContent = 'Brak pliku profil-firmy.js obok aplikacji, więc dane firmy i instalatora trzeba wpisać ręcznie.'; p.hidden = false; }
    else p.hidden = true;
  };
  const zapytaj = (tekst, tak) => new Promise(ok => {
    const d = $('#pytanie');
    $('p', d).textContent = tekst; $('[value=tak]', d).textContent = tak; d.returnValue = 'nie';
    d.onclose = () => ok(d.returnValue === 'tak');
    d.showModal();
  });

  /* Pola */
  const wpiszPola = () => $$('[data-p]').forEach(e => { const v = czytaj(e.dataset.p); if (e.type === 'checkbox') e.checked = !!v; else e.value = v ?? ''; });
  const komunikatPola = e => {
    const pole = e.closest('.pole');
    if (!pole) return null;
    return $('.kom', pole) || pole.appendChild(el('span', { className: 'kom' }));
  };

  /* Urządzenia */
  const NAZWY = { modul: 'Moduły PV', falownik: 'Falownik', magazyn: 'Magazyn energii' }, STANY = { nowy: 'nowe', istniejacy: 'istniejące', zdemontowany: 'zdemontowane' };
  const nowyWiersz = (rodzaj, status = 'nowy') => ({ rodzaj, status, model: '', opis: '', moc: '', ile: rodzaj === 'modul' ? '' : '1' });
  const wybor = (opcje, wartosc) => { const s = el('select'); for (const [v, t] of opcje) s.append(el('option', { value: v, textContent: t })); s.value = wartosc; return s; };
  const wstawMagazyn = m => {
    for (const [k, v] of Object.entries(m.zalC)) S.zalC[k] = zPrzecinkiem(v);
    const f = S.urzadzenia.map(u => O.katalog.falownik.find(x => u.rodzaj === 'falownik' && x.id === u.model)).find(Boolean);
    if (f) uzupelnijFalownik(f);
  };
  const uzupelnijFalownik = f => { S.zalC.typFal ||= f.typ; S.zalC.fazy ||= String(f.fazy); };
  const rysujUrzadzenia = () => {
    $('#urzadzenia').replaceChildren(...S.urzadzenia.map((u, n) => {
      const pole = (etykieta, kontrolka) => el('label', { className: 'pole' }, etykieta, kontrolka);
      const tekst = (p, tryb) => { const i = el('input', { value: u[p] }); i.dataset.p = 'urzadzenia.' + n + '.' + p; if (tryb) { i.inputMode = tryb; i.className = 'cyfry'; } return i; };
      const rodzaj = wybor(Object.entries(NAZWY), u.rodzaj), status = wybor(Object.entries(STANY), u.status);
      const model = wybor([['', 'inny, wpisz niżej'], ...O.katalog[u.rodzaj].map(k => [k.id, k.model])], u.model);
      rodzaj.onchange = () => { Object.assign(u, nowyWiersz(rodzaj.value, u.status)); rysujUrzadzenia(); zmiana(); };
      status.onchange = () => { u.status = status.value; zmiana(); };
      model.onchange = () => {
        const k = O.katalog[u.rodzaj].find(x => x.id === model.value);
        u.model = model.value;
        if (k) {
          u.opis = k.opis; u.moc = zPrzecinkiem(k.moc);
          if (u.rodzaj === 'magazyn') wstawMagazyn(k);
          if (u.rodzaj === 'falownik') uzupelnijFalownik(k);
        }
        rysujUrzadzenia(); wpiszPola(); zmiana();
        $$('#urzadzenia .urzadzenie')[n].querySelector(k ? '[data-p$=".ile"]' : '[data-p$=".opis"]').focus();
      };
      const usun = el('button', { type: 'button', className: 'usun', textContent: 'Usuń', onclick: () => { S.urzadzenia.splice(n, 1); rysujUrzadzenia(); zmiana(); } });
      usun.setAttribute('aria-label', 'Usuń pozycję ' + (n + 1));
      return el('div', { className: 'urzadzenie' }, pole('Urządzenie', rodzaj), pole('Stan', status), pole('Model z katalogu', model), usun,
        el('div', { className: 'dol' }, pole('Nazwa w formularzu', tekst('opis')), pole('Moc 1 szt. [kW]', tekst('moc', 'decimal')), pole('Sztuk', tekst('ile', 'numeric'))));
    }));
  };

  /* Odświeżanie widoku po każdej zmianie */
  const odswiez = () => {
    const k = S.klient, o = O.oblicz(S), uwagi = O.sprawdz(S, profil), kW = x => O.kw(x) + ' kW';
    $('#et-nazwa').textContent = k.typ === 'firma' ? 'Nazwa' : 'Imię i nazwisko';
    $('#et-id').textContent = k.typ === 'firma' ? 'NIP' : 'PESEL';
    $('#adres-wynik').textContent = O.adresKlienta(k) || '–';
    $$('[data-gdy]').forEach(e => { const [p, v] = e.dataset.gdy.split('='); e.hidden = String(czytaj(p)) !== v; });
    $('#sekcja-integrator').hidden = !o.integrator;
    $('#sekcja-zalc').hidden = o.ileMag === 0;
    $('#sekcja-certyfikat').hidden = !S.urzadzenia.some(u => u.rodzaj === 'falownik' && u.status === 'nowy');
    $('#b-reczne').hidden = o.mag === 0;
    $('#b-suma').textContent = kW(o.lacznie);
    $('#b-pv').textContent = kW(o.pv); $('#b-fal').textContent = kW(o.fal); $('#b-mag').textContent = kW(o.mag);
    const powody = [!o.warA && 'magazyn ma więcej mocy niż moduły', !o.warB && 'falowniki mają razem więcej mocy niż moduły'].filter(Boolean).join(' oraz ');
    $('#b-opis').textContent = !o.mag ? '' : (o.auto ? 'Według formularza magazyn się dolicza, bo ' + powody + '.' : 'Według formularza magazynu się nie dolicza: ani magazyn, ani falowniki nie mają więcej mocy niż moduły.');

    // Komunikaty przy polach: po dotknięciu pola albo po opuszczeniu kroku
    const naPole = new Map();
    for (const u of uwagi) if (!naPole.has(u.pole)) naPole.set(u.pole, u);
    const pokaz = u => u && (dotkniete.has(u.pole) || odwiedzone.has(u.krok) || u.pole === 'lacznie' || u.pole === 'potw.ptpiree');
    const wstaw = (kom, u) => { const jest = pokaz(u); kom.textContent = jest ? u.tekst : ''; kom.classList.toggle('blad', !!jest && u.poziom === 'blad'); return jest; };
    $$('[data-p]').forEach(e => {
      const u = naPole.get(e.dataset.p), kom = u || e.closest('.pole')?.querySelector('.kom') ? komunikatPola(e) : null;
      if (!kom) return;
      const jest = wstaw(kom, u), zle = !!jest && u.poziom === 'blad';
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
  const zmiana = () => { zmieniono = true; pdfAktualny = false; odswiez(); oznaczPodglad(); };

  const idzDo = (n, pole) => {
    if (n !== krok) odwiedzone.add(krok);
    if (n === 4) [1, 2, 3].forEach(x => odwiedzone.add(x));
    krok = n;
    $$('[data-panel]').forEach(p => (p.hidden = +p.dataset.panel !== n));
    $('#wstecz').style.visibility = n === 1 ? 'hidden' : ''; $('#dalej').hidden = n === 4;
    odswiez();
    $('#formularz').scrollTop = 0;
    const cel = pole && ($$('[data-p]').find(e => e.dataset.p === pole) || $$('[data-kom]').find(e => e.dataset.kom === pole));
    if (cel) { cel.scrollIntoView({ block: 'center' }); cel.focus?.(); }
  };

  /* Krok 4 */
  const wymagane = () => O.zalaczniki(S).filter(z => !(jedenSkan && z.grupa === 'skan' && z.id !== 'zgloszenie'));
  const brakuje = () => wymagane().filter(z => !pliki[z.id]?.length);
  const rysujKontrole = uwagi => {
    const bl = uwagi.filter(u => u.poziom === 'blad'), uw = uwagi.filter(u => u.poziom === 'uwaga');
    const lista = (tytul, klasa, l) => (l.length ? [el('h3', { textContent: tytul + ' (' + l.length + ')' }), el('ul', { className: klasa }, ...l.map(u => el('li', {}, el('button', { type: 'button', textContent: u.tekst, onclick: () => idzDo(u.krok, u.pole) }))))] : []);
    $('#lista-kontroli').replaceChildren(...(bl.length ? lista('Do poprawy', 'blad', bl) : [el('p', { className: 'gotowe', textContent: uw.length ? 'Brak błędów. Przejrzyj uwagi.' : 'Brak błędów i uwag.' })]), ...lista('Uwagi', 'uwaga', uw));
    const p = $('#pobierz-pdf');
    p.textContent = bl.length ? 'Pobierz szkic (błędy: ' + bl.length + ')' : 'Pobierz PDF do podpisu'; p.classList.toggle('szkic', !!bl.length);
    $('#zalaczniki').replaceChildren(...wymagane().map(z => {
      const mam = pliki[z.id] || [], wej = el('input', { type: 'file', multiple: true, accept: '.pdf,.jpg,.jpeg,.png', hidden: true });
      wej.onchange = async () => { await dodajPliki(z.id, [...wej.files]); };
      const nazwa = jedenSkan && z.id === 'zgloszenie' ? 'Skan: podpisane zgłoszenie, oba pełnomocnictwa, uprawnienia SEP' : z.nazwa;
      const guziki = el('div', { className: 'przyciski' }, el('button', { type: 'button', textContent: mam.length ? 'Dodaj kolejny' : 'Wybierz plik', onclick: () => wej.click() }), wej);
      if (mam.length) guziki.append(el('button', { type: 'button', textContent: 'Usuń', onclick: () => { delete pliki[z.id]; odswiez(); } }));
      return el('li', {}, el('strong', { textContent: nazwa }), guziki, el('span', { className: 'stan' + (mam.length ? ' jest' : ''), textContent: mam.length ? mam.map(x => x.nazwa).join(', ') : 'Brak pliku. ' + (z.uwaga || '') }));
    }));
    const br = brakuje().length, z = $('#pobierz-zip');
    z.disabled = br === wymagane().length;
    z.textContent = br ? 'Pobierz niepełną paczkę (brakuje: ' + br + ')' : 'Pobierz komplet (ZIP)'; z.classList.toggle('szkic', !!br);
  };
  const dodajPliki = async (id, lista) => {
    for (const f of lista) {
      const bajty = new Uint8Array(await f.arrayBuffer());
      if (!O.typPliku(bajty)) { powiedz('Plik „' + f.name + '” nie jest PDF, JPG ani PNG.', true); continue; }
      (pliki[id] ||= []).push({ nazwa: f.name, bajty });
      zmieniono = true;
    }
    odswiez();
  };

  /* PDF i pobieranie */
  const pobierz = (bajty, nazwa, typ) => {
    const u = URL.createObjectURL(new Blob([bajty], { type: typ }));
    el('a', { href: u, download: nazwa }).click();
    setTimeout(() => URL.revokeObjectURL(u), 60000);
  };
  const skrot = () => (S.klient.nazwa || 'bez_nazwy').replace(/ł/g, 'l').replace(/Ł/g, 'L').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
  const zrobPdf = async () => {
    const r = await O.wypelnijPdf(S, b64('dane-szablon'), b64('dane-czcionka'));
    if (r.zaDlugie.length) powiedz('Tekst nie mieści się w polach: ' + r.zaDlugie.join(', ') + '. Skróć go.', true, 0);
    return r.bajty;
  };
  const zajety = async (guzik, praca) => { guzik.disabled = true; try { await praca(); } catch (e) { console.error(e); powiedz(e.message || 'Coś poszło nie tak', true, 0); } finally { guzik.disabled = false; if (krok === 4) odswiez(); } };

  $('#pobierz-pdf').onclick = e => zajety(e.currentTarget, async () => {
    const szkic = O.sprawdz(S, profil).some(u => u.poziom === 'blad');
    pobierz(await zrobPdf(), (szkic ? 'SZKIC_' : '') + 'Zgloszenie_Energa_' + skrot() + '.pdf', 'application/pdf');
  });
  $('#pobierz-zip').onclick = e => zajety(e.currentTarget, async () => {
    const out = [], wym = wymagane(), nr = () => String(out.length + 1).padStart(2, '0') + '_';
    const skany = wym.filter(z => z.grupa === 'skan').flatMap(z => pliki[z.id] || []);
    if (skany.length) out.push({ nazwa: nr() + 'skan_zgloszenie_pelnomocnictwa_SEP.pdf', bajty: await O.scalPdf(skany) });
    for (const z of wym.filter(x => x.grupa === 'karta')) (pliki[z.id] || []).forEach((p, i, l) => out.push({ nazwa: nr() + z.plik + (l.length > 1 ? '_' + (i + 1) : '') + '.' + O.typPliku(p.bajty), bajty: p.bajty }));
    pobierz(O.zip(out), (brakuje().length ? 'NIEPELNE_' : '') + 'Energa_' + skrot() + '.zip', 'application/zip');
  });

  /* Podgląd */
  const pokazW = (ramka, bajtyLubPlik, typ, hash = '') => {
    if (adresy[ramka]) URL.revokeObjectURL(adresy[ramka]);
    adresy[ramka] = URL.createObjectURL(bajtyLubPlik instanceof Blob ? bajtyLubPlik : new Blob([bajtyLubPlik], { type: typ }));
    $(ramka).src = adresy[ramka] + hash;
  };
  // Strona A4 ma w przeglądarce 794 px przy 100%
  const widokPdf = () => 'navpanes=0&zoom=' + Math.max(40, Math.floor((($('#strefa').clientWidth - 30) / 794) * 100));
  const oznaczPodglad = () => { $('#odswiez-pdf').textContent = pdfAktualny ? 'Odśwież' : 'Odśwież (są zmiany)'; };
  const pokazPdf = () => zajety($('#odswiez-pdf'), async () => {
    const strona = { 1: 1, 2: 2, 3: 3, 4: 1 }[krok];
    pokazW('#ramka-pdf', await zrobPdf(), 'application/pdf', '#page=' + strona + '&' + widokPdf());
    pdfAktualny = true; oznaczPodglad();
  });
  const ustawWidok = w => {
    widok = w;
    $$('[data-widok]').forEach(b => b.setAttribute('aria-pressed', b.dataset.widok === w));
    $('#ramka-skan').hidden = w !== 'skan' || !adresy['#ramka-skan']; $('#pusto').hidden = w !== 'skan' || !!adresy['#ramka-skan'];
    $('#ramka-pdf').hidden = w !== 'pdf'; $('#otworz-skan').hidden = w !== 'skan'; $('#odswiez-pdf').hidden = w !== 'pdf';
    if (w === 'pdf' && !pdfAktualny) pokazPdf();
  };
  const otworzSkan = async f => {
    if (!f) return;
    const t = O.typPliku(new Uint8Array(await f.slice(0, 8).arrayBuffer()));
    if (!t) return powiedz('Skan musi być plikiem PDF, JPG lub PNG.', true);
    pokazW('#ramka-skan', new Blob([f], { type: { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' }[t] }), '', t === 'pdf' ? '#' + widokPdf() : '');
    ustawWidok('skan');
  };
  $$('[data-widok]').forEach(b => (b.onclick = () => ustawWidok(b.dataset.widok)));
  $('#odswiez-pdf').onclick = pokazPdf;
  $('#otworz-skan').onclick = () => $('#plik-skanu').click();
  $('#plik-skanu').onchange = e => { otworzSkan(e.target.files[0]); e.target.value = ''; };
  const strefa = $('#strefa');
  addEventListener('dragover', e => { e.preventDefault(); strefa.classList.toggle('upusc', strefa.contains(e.target)); });
  addEventListener('dragleave', e => { if (!e.relatedTarget) strefa.classList.remove('upusc'); });
  addEventListener('drop', e => { e.preventDefault(); strefa.classList.remove('upusc'); if (strefa.contains(e.target)) otworzSkan(e.dataTransfer.files[0]); });

  /* Sprawa: nowa, zapis, odczyt */
  const zaladuj = (stan, p) => {
    profil = p; S = stan; pliki = {}; dotkniete = new Set(); odwiedzone = new Set(); pdfAktualny = false; zmieniono = false;
    for (const r of Object.keys(adresy)) { URL.revokeObjectURL(adresy[r]); delete adresy[r]; $(r).removeAttribute('src'); }
    rysujUrzadzenia(); wpiszPola(); $$('#dotyczy input').forEach(i => (i.checked = S.zgl.dotyczy.includes(i.value)));
    domyslnyPasek(); ustawWidok('skan'); idzDo(1);
  };
  const moznaPorzucic = async () => !zmieniono || zapytaj('Bieżąca sprawa ma niezapisane zmiany. Porzucić je?', 'Porzuć zmiany');
  // Z pliku bierzemy tylko znane pola o zgodnym typie.
  const scal = (wzor, dane) => {
    if (Array.isArray(wzor) || typeof wzor !== 'object') return typeof dane === typeof wzor && !Array.isArray(dane) ? dane : wzor;
    return Object.fromEntries(Object.entries(wzor).map(([k, v]) => [k, dane && typeof dane === 'object' && k in dane ? scal(v, dane[k]) : v]));
  };
  $('#nowa').onclick = async () => { if (await moznaPorzucic()) zaladuj(O.nowaSprawa(profilFirmy), profilFirmy); };
  $('#przyklad').onclick = async () => { if (await moznaPorzucic()) zaladuj(O.przyklad(), O.profilPrzyklad); };
  $('#zapisz').onclick = () => {
    const kopia = structuredClone(S);
    kopia.klient.id = '';
    pobierz(JSON.stringify({ aplikacja: 'zgloszenia-osd', ...kopia }, null, 2), 'Sprawa_' + skrot() + '.osd.json', 'application/json');
    zmieniono = false;
    powiedz('Sprawa zapisana w pobranych plikach, bez PESEL i bez załączników. Plik zawiera dane klienta.');
  };
  $('#wczytaj').onclick = async () => { if (await moznaPorzucic()) $('#plik-sprawy').click(); };
  $('#plik-sprawy').onchange = async e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (d.aplikacja !== 'zgloszenia-osd' || d.wersja !== 1) throw 0;
      const s = scal(O.nowaSprawa(), d), txt = v => (typeof v === 'string' ? v : '');
      s.zgl.dotyczy = (Array.isArray(d.zgl?.dotyczy) ? d.zgl.dotyczy : []).filter(x => O.DOTYCZY.some(([n]) => n === x));
      s.urzadzenia = (Array.isArray(d.urzadzenia) ? d.urzadzenia : []).filter(u => u && NAZWY[u.rodzaj] && STANY[u.status]).map(u => ({ rodzaj: u.rodzaj, status: u.status, model: txt(u.model), opis: txt(u.opis), moc: txt(u.moc), ile: txt(u.ile) }));
      zaladuj(s, profilFirmy);
      powiedz('Wczytano sprawę. PESEL i załączniki trzeba dodać ponownie.');
    } catch { powiedz('To nie jest plik sprawy z tej aplikacji.', true); }
  };

  /* Zdarzenia formularza */
  const f = $('#formularz');
  f.addEventListener('submit', e => e.preventDefault());
  f.addEventListener('input', e => { const p = e.target.dataset?.p; if (!p) return; ustaw(p, e.target.type === 'checkbox' ? e.target.checked : e.target.value); zmiana(); });
  f.addEventListener('focusout', e => {
    const p = e.target.dataset?.p;
    if (!p) return;
    dotkniete.add(p);
    // Podpowiedź: miejscowość przy podpisach jak u klienta (tak było w szablonie biura)
    if (p === 'klient.miejscowosc' && !S.podpis.miejscowosc) { S.podpis.miejscowosc = S.klient.poczta.trim() || S.klient.miejscowosc.trim(); wpiszPola(); }
    // Bez przerysowania w trakcie kliknięcia, żeby układ nie uciekł spod kursora
    setTimeout(odswiez, 150);
  });
  $('#dotyczy').append(...O.DOTYCZY.map(([n, t]) => {
    const i = el('input', { type: 'checkbox', value: n });
    i.onchange = () => { S.zgl.dotyczy = $$('#dotyczy input:checked').map(x => x.value); dotkniete.add('zgl.dotyczy'); zmiana(); };
    return el('label', { className: 'zaznacz' }, i, ' ' + t);
  }));
  $$('[data-dodaj]').forEach(b => (b.onclick = () => {
    const r = b.dataset.dodaj;
    S.urzadzenia.push(...(r === 'istniejaca' ? [nowyWiersz('modul', 'istniejacy'), nowyWiersz('falownik', 'istniejacy')] : [nowyWiersz(r)]));
    rysujUrzadzenia(); zmiana();
    const w = $$('#urzadzenia .urzadzenie'), c = w[w.length - (r === 'istniejaca' ? 2 : 1)];
    (r === 'istniejaca' ? $('[data-p$=".opis"]', c) : $$('select', c)[2]).focus();
  }));
  $('#wstaw-integrator').onclick = () => { const i = O.katalog.integrator; Object.assign(S.integrator, { producent: i.producent, typ: i.typ }); wpiszPola(); zmiana(); };
  $('#jeden-skan').onchange = e => { jedenSkan = e.target.checked; odswiez(); };
  $$('.kroki button').forEach(b => (b.onclick = () => idzDo(+b.dataset.krok)));
  $('#dalej').onclick = () => idzDo(krok + 1);
  $('#wstecz').onclick = () => idzDo(krok - 1);
  addEventListener('beforeunload', e => { if (zmieniono) e.preventDefault(); });

  zaladuj(S, profil);
})();
