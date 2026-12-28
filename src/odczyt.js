/* Odczyt druku „Dane do zgłoszenia instalacji do OSD”: położenie pól i wybór wartości. Bez DOM, testowane w testy/.
   Samo rozpoznawanie pisma jest w ocr.js. */
(function (g) {
  const O = (g.OSD = g.OSD || {});
  const { liczba, cyfry } = O;
  const prosto = s => String(s || '').replace(/ł/g, 'l').replace(/Ł/g, 'L').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const odleglosc = (a, b) => {
    let p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const n = [i];
      for (let j = 1; j <= b.length; j++) n[j] = Math.min(p[j] + 1, n[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      p = n;
    }
    return p[b.length];
  };
  /* 1 = to samo, 0 = nic wspólnego; bez wielkości liter, polskich znaków i odstępów */
  const podobne = (a, b) => { a = prosto(a); b = prosto(b); return a && b ? 1 - odleglosc(a, b) / Math.max(a.length, b.length) : 0; };
  /* Najbliższy element listy, jeśli jest dość podobny i jednoznaczny */
  const najblizszy = (tekst, lista, nazwa, prog, odstep = 0.05) => {
    const l = lista.map(x => ({ x, p: podobne(tekst, nazwa(x)) })).sort((a, b) => b.p - a.p);
    return l[0] && l[0].p >= prog && !(l[1] && l[0].p - l[1].p < odstep) ? l[0] : null;
  };

  /* Druk wyprostowany do szerokości 1820. Napis: [początek, x lewej krawędzi, y środka]. */
  const NAPISY = [
    ['Dane do zgłoszenia instalacji', 604, 286], ['Model i moc falownika', 288, 427], ['Ilość modułów', 287, 495], ['Model magazynu energii', 288, 560],
    ['W związku z obowiązkiem', 289, 626], ['elektroenergetycznej', 290, 678], ['złożenia dokumentów', 289, 727], ['Informacje znajdują się', 292, 799],
    ['Imię i nazwisko', 289, 869], ['Adres', 291, 937], ['Nr PPE', 290, 1007], ['Nr licznika', 293, 1079], ['Istniejąca moc przyłączeniowa', 294, 1152],
    ['Zabezpieczenie przedlicznikowe', 293, 1223], ['Nr PESEL osoby', 295, 1295], ['Adres e-mail', 296, 1367], ['Nr telefonu', 293, 1435],
    ['Jeśli mają już Państwo', 294, 1508], ['niej informacji', 293, 1557], ['Moc zamontowanej instalacji', 297, 1626], ['Firma oraz model', 296, 1694],
    ['Ilość i moc modułów', 296, 1814], ['Falownik [producent', 295, 1885], ['Pełnomocnictwo powinno', 297, 2015],
  ];
  /* Pole: [nazwa, numer napisu przed polem, x od, x do, y środka, wysokość] */
  const POLA = [
    ['falownik', 1, 598, 1208, 419, 69], ['ile', 2, 491, 1210, 485, 67], ['magazyn', 3, 620, 1211, 554, 67],
    ['nazwa', 8, 657, 1551, 861, 81], ['adres', 9, 363, 1572, 931, 87], ['ppe', 10, 384, 1514, 1002, 69], ['licznik', 11, 436, 1515, 1072, 69],
    ['moc', 12, 1032, 1516, 1136, 71], ['zabezp', 13, 758, 1518, 1208, 69], ['pesel', 14, 1005, 1519, 1284, 67], ['email', 15, 473, 1520, 1364, 75], ['tel', 16, 450, 1521, 1427, 67],
    ['mocPV', 19, 761, 1525, 1611, 75], ['moduly', 20, 931, 1585, 1676, 73], ['ileStarych', 21, 591, 1528, 1797, 63], ['staryFalownik', 22, 777, 1529, 1865, 79],
  ];

  /* Który napis druku zaczyna rozpoznaną linię. Zwraca numer albo -1. */
  const ktoryNapis = tekst => {
    const t = prosto(tekst);
    let naj = -1, wynik = 0;
    if (t.length < 4) return naj;
    NAPISY.forEach(([n], i) => {
      const w = prosto(n), dl = Math.min(w.length, Math.max(t.length, 5));
      const p = podobne(t.slice(0, dl), w.slice(0, dl)), z = p + Math.min(dl, 10) / 40; // dłuższy napis ma pierwszeństwo („Adres e-mail” przed „Adres”)
      if (p > 0.68 && z > wynik) { wynik = z; naj = i; }
    });
    return naj;
  };

  /* Przekształcenie druku na skan (obrót, skala, przesunięcie) z par [numer napisu, x, y] na skanie */
  const przenies = (T, x, y) => [T.a * x - T.b * y + T.dx, T.b * x + T.a * y + T.dy];
  const dopasuj = pary => {
    const licz = l => {
      const sr = f => l.reduce((a, p) => a + f(p), 0) / l.length;
      const tx = sr(p => NAPISY[p[0]][1]), ty = sr(p => NAPISY[p[0]][2]), sx = sr(p => p[1]), sy = sr(p => p[2]);
      let a = 0, b = 0, m = 0;
      for (const [i, x, y] of l) { const u = NAPISY[i][1] - tx, v = NAPISY[i][2] - ty, X = x - sx, Y = y - sy; a += u * X + v * Y; b += u * Y - v * X; m += u * u + v * v; }
      a /= m; b /= m;
      return { a, b, dx: sx - a * tx + b * ty, dy: sy - b * tx - a * ty };
    };
    const blad = (T, [i, x, y]) => { const [X, Y] = przenies(T, NAPISY[i][1], NAPISY[i][2]); return Math.hypot(X - x, Y - y) / Math.hypot(T.a, T.b); };
    const l = [...pary];
    while (l.length >= 6) {
      const T = licz(l), b = l.map(p => blad(T, p)), n = b.indexOf(Math.max(...b));
      if (b[n] < 22) {
        const ys = l.map(p => NAPISY[p[0]][2]);
        return Math.max(...ys) - Math.min(...ys) > 700 && Math.hypot(T.a, T.b) > 0.3 ? { ...T, pary: l } : null;
      }
      l.splice(n, 1);
    }
    return null;
  };

  /* ---------- Wybór wartości z kilku prób odczytu ---------- */
  const oczysc = t => t.replace(/[.…]{2,}/g, ' ').replace(/^[\s.,…:;_-]+|[\s.,…:;_-]+$/g, '').replace(/\s+/g, ' ');
  /* Najczęstsza wartość, ważona pewnością modelu */
  const glosuj = (proby, na) => {
    const w = new Map();
    for (const { tekst, pewnosc } of proby) {
      const v = na(oczysc(tekst));
      if (v) w.set(v, (w.get(v) || 0) + pewnosc ** 4); // próba z wahaniami ma mało do powiedzenia
    }
    return [...w].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  };
  /* stan: ok = potwierdza to cyfra kontrolna lub rachunek, sprawdz = trzeba porównać ze skanem, brak = nic nie odczytano */
  const wynik = (v, stan = 'sprawdz', opis = '') => (v ? { v, stan, opis } : { v: '', stan: 'brak', opis: '' });

  const zKontrola = (proby, dobry) => {
    const d = glosuj(proby, t => (dobry(cyfry(t)) ? cyfry(t) : ''));
    return d ? wynik(d, 'ok', 'Cyfra kontrolna się zgadza.') : wynik(glosuj(proby, t => (cyfry(t).length > 3 ? cyfry(t) : '')), 'sprawdz', 'Cyfra kontrolna się nie zgadza.');
  };
  const calkowita = proby => wynik(glosuj(proby, t => { const m = t.match(/^\D{0,2}(\d{1,3})(?!\d)/); return m && +m[1] > 0 && +m[1] <= 200 ? String(+m[1]) : ''; }));
  /* Przecinek bywa niewidoczny dla modelu: „165” to 16,5, a „558” to 5,58 */
  const dziesietna = (proby, maks) => {
    const l = proby.map(p => ({ pewnosc: p.pewnosc, tekst: (oczysc(p.tekst).match(/\d+(?:\s?[.,]\s?\d+)?/) || [''])[0].replace(/\s/g, '').replace('.', ',') }));
    const z = glosuj(l, t => (t.includes(',') && liczba(t) > 0 && liczba(t) <= maks ? t : ''));
    if (z) return wynik(z);
    const c = glosuj(l, t => t);
    if (liczba(c) > maks && c.length === 3) return wynik(+c / 10 <= maks ? c.slice(0, 2) + ',' + c[2] : c[0] + ',' + c.slice(1), 'sprawdz', 'Przecinek wstawiony automatycznie.');
    return wynik(c);
  };

  const imie = t => t.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
  const DOMENY = ['gmail.com', 'wp.pl', 'o2.pl', 'onet.pl', 'poczta.onet.pl', 'op.pl', 'vp.pl', 'interia.pl', 'interia.eu', 'poczta.fm', 'tlen.pl', 'onet.eu', 'gazeta.pl', 'outlook.com', 'hotmail.com', 'yahoo.com', 'icloud.com', 'buziaczek.pl', 'go2.pl', 'autograf.pl', 'neostrada.pl', 'poczta.pl'];
  const email = tekst => {
    let t = oczysc(tekst).toLowerCase().replace(/\s/g, '').replace(/,/g, '.'), i = t.lastIndexOf('@');
    if (i < 1) { // „@” odczytane jako e, o, a albo c przed znaną domeną
      const k = [];
      for (let n = 2; n < t.length - 4; n++) if (/[eoacq0©]/.test(t[n])) for (const d of DOMENY) k.push({ n, p: podobne(t.slice(n + 1), d) });
      k.sort((a, b) => b.p - a.p || a.n - b.n);
      if (!k[0] || k[0].p < 0.8) return '';
      i = k[0].n; t = t.slice(0, i) + '@' + t.slice(i + 1);
    }
    const konto = t.slice(0, i).replace(/[^a-z0-9._+-]/g, ''), dom = t.slice(i + 1);
    return konto ? konto + '@' + (najblizszy(dom, DOMENY, x => x, 0.75, 0.01)?.x || dom) : '';
  };

  /* „Wieś 14B 62-561 Poczta”, „ul. Długa 5/2, 00-001 Miasto” albo z kodem na początku. kody: Map kod -> nazwy miejscowości. */
  const adres = (tekst, kody) => {
    const t = oczysc(tekst), k = t.match(/(?:^|\D)(\d{2})\s?[-–.,_]?\s?(\d{3})(?!\d)/);
    if (!k) return null;
    const poz = k.index + k[0].indexOf(k[1]), kod = k[1] + '-' + k[2], lista = kody.get(kod) || [];
    const przed = t.slice(0, poz).replace(/[\s,;.]+$/, ''), po = t.slice(k.index + k[0].length).replace(/^[\s,;.]+/, '');
    const rozbij = s => { const m = s.match(/^(.*?)[\s,]+((?=\S*\d)\S+(?:\s*\/\s*\d+)?(?:\s+[A-Za-z])?)$/); return m ? { nazwa: m[1], nr: m[2].replace(/\s/g, '').toUpperCase() } : { nazwa: s, nr: '' }; };
    let glowna, poczta = '';
    if (przed) { glowna = rozbij(przed); poczta = po; } else {
      const [a, ...b] = po.split(',').map(x => x.trim());
      if (b.length) { poczta = a; glowna = rozbij(b.join(', ')); } else glowna = rozbij(po);
    }
    const wLiscie = s => (s ? najblizszy(s, lista, x => x, 0.6) : null), ul = /^(ul|al|os|pl)\b\.?\s*/i;
    const w = { kod, poczta: '', miejscowosc: '', ulica: '', nr: glowna.nr, lokal: '' };
    if (w.nr.includes('/')) [w.nr, w.lokal] = w.nr.split('/');
    const p = wLiscie(poczta), m = ul.test(glowna.nazwa) ? null : wLiscie(glowna.nazwa);
    if (m || !poczta) { w.miejscowosc = m ? m.x : glowna.nazwa; w.poczta = p ? p.x : poczta; if (w.poczta === w.miejscowosc) w.poczta = ''; }
    else if (ul.test(glowna.nazwa) || p) { // nazwa sprzed kodu nie jest miejscowością z tego kodu, więc to ulica
      const cz = glowna.nazwa.split(',').map(x => x.trim());
      w.ulica = cz.pop().replace(/^ul\b\.?\s*/i, ''); w.miejscowosc = p ? p.x : poczta;
      if (cz.length) { w.poczta = w.miejscowosc; w.miejscowosc = wLiscie(cz.join(' '))?.x || cz.join(' '); }
    } else { w.miejscowosc = glowna.nazwa; w.poczta = poczta; }
    return { w, ocena: (lista.length ? 1 : 0) + (m ? m.p : 0) + (p ? p.p : 0) + (/^\d/.test(w.nr) ? 0.5 : 0), znany: lista.length > 0 };
  };

  const zKatalogu = (proby, lista) => proby.map(p => najblizszy(oczysc(p.tekst).replace(/\b\d+(?:[.,]\d+)?\s*kwh?\b/i, ''), lista, x => x.model, 0.8, 0.02)).filter(Boolean).sort((a, b) => b.p - a.p)[0]?.x;
  /* „50-3-M” i „5.0-3-M” to ten sam odczyt, a kropka częściej ginie, niż się pojawia */
  const opisUrzadzenia = proby => { const k = proby.filter(p => /\d[.,]\d/.test(p.tekst)); return glosuj(k.length ? k : proby, t => t.replace(/(\d),(?=\d)/g, '$1.')); };

  /* odczyty: { pole: [{ tekst, pewnosc }] } -> { pole: { v, stan, opis, … } } */
  O.zinterpretuj = (odczyty, kody = new Map()) => {
    const p = n => odczyty[n] || [], w = {}, dlugie = (n, ile) => glosuj(p(n), x => (cyfry(x).length >= ile ? cyfry(x) : ''));
    w.ppe = zKontrola(p('ppe'), O.ppeOk);
    w.pesel = zKontrola(p('pesel'), O.peselOk);
    const t = glosuj(p('tel'), x => { const c = cyfry(x).replace(/^48(?=\d{9}$)/, ''); return c.length === 9 ? c : ''; }) || dlugie('tel', 6);
    w.tel = wynik(t.replace(/^(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3'), 'sprawdz', t.length === 9 ? '' : 'Telefon powinien mieć 9 cyfr.');
    w.licznik = wynik(dlugie('licznik', 5));
    w.moc = dziesietna(p('moc'), 50);
    w.zabezp = wynik(glosuj(p('zabezp'), x => { const m = x.match(/(\d{1,3})(?!\d)/); return m ? +m[1] + ' A' : ''; }));
    w.nazwa = wynik(glosuj(p('nazwa'), x => imie(x.replace(/[^\p{L}\s.'-]/gu, '').trim())));
    w.email = wynik(glosuj(p('email'), email) || glosuj(p('email'), x => x.replace(/\s/g, '').toLowerCase()));

    const a = p('adres').map(x => ({ pewnosc: x.pewnosc, a: adres(x.tekst, kody) })).filter(x => x.a).sort((x, y) => y.a.ocena - x.a.ocena || y.pewnosc - x.pewnosc)[0]?.a;
    if (a) {
      const nr = glosuj(p('adres'), x => { const q = adres(x, kody)?.w; return q && /^\d/.test(q.nr) ? q.nr + '/' + q.lokal : ''; });
      if (nr) [a.w.nr, a.w.lokal] = nr.split('/');
      w.adres = wynik(a.w, 'sprawdz', !kody.size ? '' : a.znany ? 'Nazwy dobrano z listy miejscowości dla kodu ' + a.w.kod + '.' : 'Tego kodu nie ma na liście kodów pocztowych.');
    } else {
      const s = glosuj(p('adres'), x => x);
      w.adres = wynik(s && { kod: '', poczta: '', miejscowosc: s, ulica: '', nr: '', lokal: '' }, 'sprawdz', 'Nie znaleziono kodu pocztowego.');
    }

    /* Urządzenia */
    for (const r of ['falownik', 'magazyn']) {
      const k = zKatalogu(p(r), O.katalog[r]);
      w[r] = { ...wynik(k ? k.model : opisUrzadzenia(p(r)), 'sprawdz', k ? 'Dobrano model z biblioteki.' : 'Nie ma takiego modelu w bibliotece.'), model: k ? k.id : '' };
    }
    w.ile = calkowita(p('ile'));
    w.moduly = wynik(opisUrzadzenia(p('moduly')));
    w.staryFalownik = wynik(opisUrzadzenia(p('staryFalownik')));
    w.ileStarych = calkowita(p('ileStarych'));
    w.mocPV = dziesietna(p('mocPV'), 50);
    // Moc jednego modułu: z wpisu „18 × 310 W” albo z nazwy modelu. Gdy zgadza się z łączną mocą, potwierdza oba odczyty.
    const wat = +(glosuj(p('ileStarych'), x => x.match(/\d\D+([2-7]\d{2})(?!\d)/)?.[1] || '') || w.moduly.v.match(/(?:^|\D)([2-7]\d{2})(?!\d)/)?.[1] || 0), ile = +w.ileStarych.v || 0;
    if (wat && ile && w.mocPV.v) {
      const razem = O.zaokr((wat * ile) / 1000, 2), goly = x => cyfry(x).replace(/^0+|0+$/g, '');
      if (goly(String(razem)) === goly(w.mocPV.v)) w.mocPV = wynik(O.kw(razem), 'ok', 'Zgadza się z ' + ile + ' × ' + wat + ' W.');
    }
    return w;
  };

  /* Moc jednego starego modułu i falownika w kW, z wartości poprawionych już przez człowieka; 0 = nie wiadomo */
  O.mocStarych = ({ moduly, ileStarych, mocPV, staryFalownik }) => {
    const wat = +(String(moduly).match(/(?:^|\D)([2-7]\d{2})(?!\d)/)?.[1] || 0), ile = liczba(ileStarych), jeden = O.zaokr(liczba(mocPV) / ile, 4);
    const f = String(staryFalownik).match(/(\d{1,2}[.,]\d{1,2})(?!\d)/) || String(staryFalownik).match(/(\d{1,2})\s*kw/i);
    return { modul: jeden >= 0.1 && jeden <= 0.8 ? jeden : wat / 1000, falownik: f ? liczba(f[1]) : 0 };
  };

  O.odczyt = { NAPISY, POLA, ktoryNapis, dopasuj, przenies, podobne, najblizszy, email, adres };
})(globalThis);
