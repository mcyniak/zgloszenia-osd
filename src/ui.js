/* Wspólne elementy interfejsu */
(function (g) {
  const O = (g.OSD = g.OSD || {});
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const el = (tag, wl = {}, ...dzieci) => { const e = Object.assign(document.createElement(tag), wl); e.append(...dzieci.flat().filter(x => x !== null && x !== undefined && x !== false)); return e; };
  const guzik = (tekst, onclick, className = '') => el('button', { type: 'button', textContent: tekst, onclick, className });
  const wybor = (opcje, wartosc, onchange) => { const s = el('select', {}, opcje.map(([v, t]) => el('option', { value: v, textContent: t }))); s.value = wartosc; if (onchange) s.onchange = onchange; return s; };
  const zPrzecinkiem = v => (typeof v === 'number' ? String(v).replace('.', ',') : v ?? '');

  let zegar, domyslny = () => ($('#pasek').hidden = true);
  const powiedz = (tekst, zly = false, czas = 6000) => {
    const p = $('#pasek');
    clearTimeout(zegar);
    p.textContent = tekst; p.hidden = false; p.classList.toggle('zly', zly); p.classList.toggle('dymek', !!czas); // chwilowe na dole, stałe pod paskiem górnym
    if (czas) zegar = setTimeout(() => domyslny(), czas);
  };
  const pasekDomyslny = fn => { domyslny = () => { clearTimeout(zegar); $('#pasek').classList.remove('zly', 'dymek'); fn(); }; domyslny(); };
  /* Uruchamia pracę, blokuje przycisk i pokazuje błąd zamiast gubić go w konsoli */
  const zajety = async (g2, praca) => {
    if (g2) g2.disabled = true;
    try { return await praca(); }
    catch (e) { if (e.name !== 'AbortError') { console.warn(e); powiedz(e.message || 'Coś poszło nie tak', true, 0); } }
    finally { if (g2) g2.disabled = false; }
  };

  const zapytaj = (tekst, tak, nie = 'Anuluj') => new Promise(ok => {
    const d = el('dialog', {}, el('p', { textContent: tekst }), el('menu', {}, guzik(nie, () => d.close('nie')), guzik(tak, () => d.close('tak'), 'glowny')));
    d.onclose = () => { d.remove(); ok(d.returnValue === 'tak'); };
    document.body.append(d); d.showModal();
  });

  const pobierzP = (o, p) => p.split('.').reduce((x, k) => x?.[k], o);
  const ustawP = (o, p, v) => { const k = p.split('.'), ost = k.pop(); k.reduce((x, y) => (x[y] ??= {}), o)[ost] = v; };
  /* Okno z polami. pola: { p, et, typ: tekst|liczba|data|tak|wybor, opcje, s, wymagane, podp }. Zwraca obiekt albo null. */
  const okno = (tytul, pola, wartosci = {}, sprawdz = () => null) => new Promise(ok => {
    const kontrolki = new Map(), blad = el('p', { className: 'kom blad' });
    const siatka = el('div', { className: 'siatka' }, pola.map(q => {
      const v = pobierzP(wartosci, q.p);
      let i;
      if (q.typ === 'wybor') i = wybor(q.opcje, v ?? q.opcje[0][0]);
      else i = el('input', { type: q.typ === 'data' ? 'date' : q.typ === 'tak' ? 'checkbox' : 'text', placeholder: q.podp || '' });
      if (q.typ === 'tak') i.checked = !!v; else if (q.typ !== 'wybor') i.value = zPrzecinkiem(v);
      if (q.typ === 'liczba') { i.inputMode = 'decimal'; i.className = 'cyfry'; }
      i.name = q.p; kontrolki.set(q, i);
      return q.typ === 'tak' ? el('label', { className: 'zaznacz s6' }, i, ' ' + q.et) : el('label', { className: 'pole s' + (q.s || 3) }, q.et, i);
    }));
    let wynik = null;
    const f = el('form', { onsubmit: e => {
      e.preventDefault();
      const w = {};
      for (const [q, i] of kontrolki) {
        let v = q.typ === 'tak' ? i.checked : i.value.trim();
        if (q.wymagane && !v) { blad.textContent = 'Uzupełnij: ' + q.et; return i.focus(); }
        if (q.typ === 'liczba' && v) { v = O.liczba(v); if (!(v >= 0)) { blad.textContent = 'To ma być liczba: ' + q.et; return i.focus(); } }
        ustawP(w, q.p, v);
      }
      const uw = sprawdz(w);
      if (uw) { blad.textContent = uw; return; }
      wynik = w; d.close();
    } }, el('h2', { textContent: tytul }), siatka, blad, el('menu', {}, guzik('Anuluj', () => d.close()), el('button', { textContent: 'Zapisz', className: 'glowny' })));
    const d = el('dialog', { className: 'szeroki' }, f);
    d.onclose = () => { d.remove(); ok(wynik); };
    document.body.append(d); d.showModal();
  });

  const TYPY = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' };
  const wczytajPliki = async lista => {
    const out = [], zle = [];
    for (const f of lista) {
      const bajty = new Uint8Array(await f.arrayBuffer());
      if (O.typPliku(bajty)) out.push({ nazwa: f.name, bajty }); else zle.push(f.name);
    }
    if (zle.length) powiedz('Pominięto pliki inne niż PDF, JPG i PNG: ' + zle.join(', '), true);
    return out;
  };
  /* Upuszczone pliki, także całe foldery. Uchwyty trzeba pobrać od razu, bo po zdarzeniu lista znika. */
  const wczytajUpuszczone = async dt => {
    const pliki = [...dt.files], uchwyty = [...dt.items].filter(i => i.kind === 'file').map(i => i.getAsFileSystemHandle?.()), out = [];
    const zbierz = async h => { if (h.kind === 'file') out.push(await h.getFile()); else for await (const x of h.values()) await zbierz(x); };
    for (const [i, u] of uchwyty.entries()) { const h = await Promise.resolve(u).catch(() => null); if (h) await zbierz(h); else if (pliki[i]) out.push(pliki[i]); }
    return wczytajPliki(out.filter(f => !/^(\.|~\$|thumbs\.db$|desktop\.ini$)/i.test(f.name)));
  };
  const wybierzPliki = () => new Promise(ok => {
    const i = el('input', { type: 'file', multiple: true, accept: '.pdf,.jpg,.jpeg,.png', hidden: true, id: 'wybor-plikow' });
    const koniec = async () => { const l = [...i.files]; i.remove(); ok(await wczytajPliki(l)); };
    i.onchange = koniec; i.oncancel = () => { i.remove(); ok([]); };
    $('#wybor-plikow')?.remove(); document.body.append(i); i.click();
  });
  const pokazPlik = (bajty, nazwa) => {
    if (!bajty) return powiedz('Nie ma już pliku „' + nazwa + '” w folderze.', true);
    const u = URL.createObjectURL(new Blob([bajty], { type: TYPY[O.typPliku(bajty)] }));
    if (!open(u, '_blank')) powiedz('Przeglądarka zablokowała nową kartę.', true);
    setTimeout(() => URL.revokeObjectURL(u), 60000);
  };

  O.ui = { $, $$, el, guzik, wybor, zPrzecinkiem, powiedz, pasekDomyslny, zajety, zapytaj, okno, TYPY, wczytajPliki, wczytajUpuszczone, wybierzPliki, pokazPlik };
})(globalThis);
