/* Rozpoznawanie pisma na skanie, w całości w przeglądarce. Modele i biblioteki są w osobnym pliku odczyt.js,
   wczytywanym dopiero przy pierwszym użyciu. Skan nie opuszcza komputera. */
(function (g) {
  const O = (g.OSD = g.OSD || {});
  const { NAPISY, POLA, ktoryNapis, dopasuj, przenies } = O.odczyt;
  const SZER = 1820; // szerokość strony A4 w pikselach, ok. 220 dpi
  const oddech = () => new Promise(r => setTimeout(r)); // żeby okno nie zamarzało

  const plik = () => (g.OSD_ODCZYT ? Promise.resolve() : new Promise((ok, zle) => {
    document.head.append(Object.assign(document.createElement('script'), { src: 'odczyt.js', onload: ok, onerror: () => zle(new Error('Brakuje pliku „odczyt.js” obok aplikacji. Bez niego dane trzeba przepisać ręcznie.')) }));
  }));

  /* Kod wątku: wczytuje potrzebny model przy pierwszym użyciu i liczy */
  const WATEK = `
    ort.env.logLevel = 'error'; ort.env.wasm.numThreads = 1;
    const sesje = {};
    onmessage = async ({ data: m }) => {
      try {
        if (m.wasm) { ort.env.wasm.wasmBinary = m.wasm; ort.env.wasm.wasmPaths = { mjs: URL.createObjectURL(new Blob([m.wasmJs], { type: 'text/javascript' })) }; }
        if (m.bajty) sesje[m.model] = await ort.InferenceSession.create(m.bajty, { executionProviders: ['wasm'], logSeverityLevel: 3 });
        const s = sesje[m.model], w = Object.values(await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', m.dane, m.wymiary) }))[0];
        postMessage({ dane: w.data, wymiary: w.dims });
      } catch (e) { postMessage({ blad: String(e.message || e) }); }
    };`;
  /* Kilka wątków naraz. licz(model, dane, wymiary) czeka na wolny. */
  const uruchom = async () => {
    await plik();
    const d = g.OSD_ODCZYT, bajty = t => Uint8Array.from(atob(t), c => c.charCodeAt(0)), modele = {}, kolejka = [];
    const kod = URL.createObjectURL(new Blob([d.ortJs + WATEK], { type: 'text/javascript' })), wasm = bajty(d.wasm);
    const watki = Array.from({ length: Math.max(1, Math.min(6, Math.floor((navigator.hardwareConcurrency || 2) / 2))) }, () => ({ w: new Worker(kod), ma: new Set(), zadanie: null }));
    const dalej = t => {
      const z = (t.zadanie = kolejka.shift() || null);
      if (!z) return;
      const m = { model: z.model, dane: z.dane, wymiary: z.wymiary };
      if (!t.ma.size) Object.assign(m, { wasm, wasmJs: d.wasmJs });
      if (!t.ma.has(z.model)) { m.bajty = modele[z.model] ||= bajty(d[z.model]); t.ma.add(z.model); }
      t.w.postMessage(m, [z.dane.buffer]);
    };
    for (const t of watki) {
      const koniec = (fn, x) => { const z = t.zadanie; dalej(t); z?.[fn](x); };
      t.w.onmessage = ({ data }) => (data.blad ? koniec('zle', new Error('Odczyt nie zadziałał: ' + data.blad)) : koniec('ok', data));
      t.w.onerror = e => { e.preventDefault(); koniec('zle', new Error('Odczyt nie zadziałał: ' + (e.message || 'nie da się uruchomić wątku'))); };
    }
    return {
      pdfjs: d.pdfjs(), znaki: ['', ...d.znaki], kody: new Map(d.kody.split('\n').map(w => { const [k, ...n] = w.split('|'); return [k, n]; })),
      licz: (model, dane, wymiary) => new Promise((ok, zle) => { kolejka.push({ model, dane, wymiary, ok, zle }); const t = watki.find(x => !x.zadanie); if (t) dalej(t); }),
      zamknij: () => { watki.forEach(t => t.w.terminate()); URL.revokeObjectURL(kod); },
    };
  };

  const plotno = (w, h) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high';
    return [c, x];
  };

  /* Strony skanu jako obrazy, rysowane dopiero wtedy, gdy są potrzebne */
  const strony = async (s, bajty) => {
    if (O.typPliku(bajty) !== 'pdf') return [async () => {
      const b = await createImageBitmap(new Blob([bajty])), q = SZER / Math.min(b.width, b.height), [c, x] = plotno(b.width * q, b.height * q);
      x.drawImage(b, 0, 0, c.width, c.height);
      return c;
    }];
    const doc = await s.pdfjs.getDocument({ data: bajty.slice(), isEvalSupported: false, disableFontFace: true, verbosity: 0 }).promise;
    return Array.from({ length: Math.min(doc.numPages, 4) }, (_, n) => async () => {
      const str = await doc.getPage(n + 1), v1 = str.getViewport({ scale: 1 }), v = str.getViewport({ scale: SZER / Math.min(v1.width, v1.height) }), [c, x] = plotno(v.width, v.height);
      await str.render({ canvasContext: x, viewport: v }).promise;
      return c;
    });
  };
  const obroc = (c, ile) => {
    if (!ile) return c;
    const [d, x] = ile % 2 ? plotno(c.height, c.width) : plotno(c.width, c.height);
    x.translate(d.width / 2, d.height / 2); x.rotate((ile * Math.PI) / 2); x.drawImage(c, -c.width / 2, -c.height / 2);
    return d;
  };

  /* Linie tekstu na stronie: krawędzie, środek y przy lewej krawędzi, grubość */
  const znajdzLinie = async (s, c) => {
    const q = 1280 / Math.max(c.width, c.height), w = Math.round((c.width * q) / 32) * 32, h = Math.round((c.height * q) / 32) * 32, [, x] = plotno(w, h);
    x.drawImage(c, 0, 0, w, h);
    const p = x.getImageData(0, 0, w, h).data, n = w * h, t = new Float32Array(n * 3), SR = [0.485, 0.456, 0.406], OD = [0.229, 0.224, 0.225];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) t[k * n + i] = (p[i * 4 + 2 - k] / 255 - SR[k]) / OD[k];
    const wy = (await s.licz('linie', t, [1, 3, h, w])).dane;
    const byl = new Uint8Array(n), linie = [], kx = c.width / w, ky = c.height / h;
    for (let i = 0; i < n; i++) {
      if (byl[i] || wy[i] <= 0.3) continue;
      const pkt = [i];
      let x0 = w, x1 = 0;
      byl[i] = 1;
      for (let k = 0; k < pkt.length; k++) {
        const j = pkt[k], jx = j % w;
        x0 = Math.min(x0, jx); x1 = Math.max(x1, jx);
        for (const [mozna, d] of [[jx > 0, -1], [jx < w - 1, 1], [j >= w, -w], [j < n - w, w]]) if (mozna && !byl[j + d] && wy[j + d] > 0.3) { byl[j + d] = 1; pkt.push(j + d); }
      }
      if (pkt.length < 60) continue;
      const gr = pkt.length / (x1 - x0 + 1), lewe = pkt.filter(j => j % w < x0 + Math.max(3, gr / 2));
      linie.push({ x: x0 * kx, x1: x1 * kx, y: (lewe.reduce((a, j) => a + Math.floor(j / w), 0) / lewe.length) * ky, gr: gr * ky });
    }
    return linie;
  };

  /* Jeden wycinek -> { tekst, pewnosc } */
  const czytaj = async (s, c, model = 'pismo') => {
    const w = Math.max(1, Math.round((c.width * 48) / c.height)), W = Math.max(320, w), [, x] = plotno(w, 48);
    x.drawImage(c, 0, 0, w, 48);
    const p = x.getImageData(0, 0, w, 48).data, n = W * 48, t = new Float32Array(n * 3);
    for (let y = 0; y < 48; y++) for (let i = 0; i < w; i++) for (let k = 0; k < 3; k++) t[k * n + y * W + i] = p[(y * w + i) * 4 + 2 - k] / 127.5 - 1;
    const { dane: d, wymiary: [, T, Z] } = await s.licz(model, t, [1, 3, 48, W]);
    let tekst = '', suma = 0, ile = 0, pop = 0;
    for (let i = 0; i < T; i++) {
      let naj = 0;
      for (let k = 1; k < Z; k++) if (d[i * Z + k] > d[i * Z + naj]) naj = k;
      if (naj) { suma += d[i * Z + naj]; ile++; if (naj !== pop) tekst += s.znaki[naj]; }
      pop = naj;
    }
    return { tekst, pewnosc: ile ? suma / ile : 0 };
  };

  /* Białe tło i brak kropkowanej linii pod pismem */
  const bezKropek = c => {
    const w = c.width, h = c.height, [k, x] = plotno(w, h);
    x.drawImage(c, 0, 0);
    const o = x.getImageData(0, 0, w, h), d = o.data, n = w * h, sz = new Uint8Array(n), hist = new Uint32Array(256);
    for (let i = 0; i < n; i++) hist[(sz[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2])]++;
    let tlo = 0;
    for (let a = 0; tlo < 255 && a < n * 0.6; tlo++) a += hist[tlo];
    const wokol = (j, fn) => { const jx = j % w, jy = (j - jx) / w; for (let y = Math.max(0, jy - 1); y <= Math.min(h - 1, jy + 1); y++) for (let u = Math.max(0, jx - 1); u <= Math.min(w - 1, jx + 1); u++) fn(y * w + u); };
    const ciemne = i => tlo - sz[i] > 45, byl = new Uint8Array(n), usun = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (byl[i] || !ciemne(i)) continue;
      const pkt = [i];
      let x0 = w, x1 = 0, y0 = h, y1 = 0;
      byl[i] = 1;
      for (let q = 0; q < pkt.length; q++) {
        const jx = pkt[q] % w, jy = (pkt[q] - jx) / w;
        x0 = Math.min(x0, jx); x1 = Math.max(x1, jx); y0 = Math.min(y0, jy); y1 = Math.max(y1, jy);
        wokol(pkt[q], b => { if (!byl[b] && ciemne(b)) { byl[b] = 1; pkt.push(b); } });
      }
      if (x1 - x0 < h * 0.09 && y1 - y0 < h * 0.09) for (const j of pkt) wokol(j, b => { usun[b] = 1; });
    }
    for (let i = 0; i < n; i++) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = usun[i] ? 255 : 255 - Math.max(0, tlo - sz[i]) * 1.6;
    x.putImageData(o, 0, 0);
    return k;
  };

  /* Szuka druku na stronie: przekształcenie druk -> skan albo null */
  const znajdzDruk = async (s, c) => {
    const linie = (await znajdzLinie(s, c)).filter(l => l.x < c.width * 0.45 && l.x1 - l.x > c.width * 0.05 && l.gr > c.width * 0.006);
    return dopasuj((await Promise.all(linie.map(async l => {
      const wys = l.gr * 1.9, dl = Math.min(l.x1 - l.x + l.gr, wys * 6.6), [k, x] = plotno(dl, wys);
      x.drawImage(c, l.x - l.gr * 0.45, l.y - wys / 2, dl, wys, 0, 0, dl, wys);
      return [ktoryNapis((await czytaj(s, k, 'druk')).tekst), l.x, l.y];
    }))).filter(p => p[0] >= 0));
  };
  const wytnij = (c, T, [, napis, x0, x1, y, wys], dy = 0) => {
    const [k, x] = plotno(x1 - x0, wys), m = T.a * T.a + T.b * T.b;
    // Poprawka na pofalowany papier: o ile napis przed polem odbiega od dopasowania całej strony
    const p = T.pary.find(q => q[0] === napis), t = p && przenies(T, NAPISY[napis][1], NAPISY[napis][2]);
    const a = T.a / m, b = T.b / m, X = T.dx + (p ? p[1] - t[0] : 0), Y = T.dy + (p ? p[2] - t[1] : 0);
    x.setTransform(a, -b, b, a, -(a * X + b * Y) - x0, b * X - a * Y - (y - wys / 2 + dy)); // odwrotność: skan -> druk
    x.drawImage(c, 0, 0);
    return k;
  };

  /* Tekst drukowany ze strony skanu i to, czy jest to druk „Dane do zgłoszenia” */
  const tekstSkanu = async (s, bajty) => {
    let naj = { tekst: '', druk: false, ile: 0 };
    for (const strona of (await strony(s, bajty)).slice(0, 3)) {
      const obraz = await strona();
      for (const ile of obraz.width > obraz.height ? [1, 3] : [0, 2]) {
        const c = obroc(obraz, ile), linie = (await znajdzLinie(s, c)).filter(l => l.x1 - l.x > c.width * 0.04 && l.gr > c.width * 0.004).sort((a, b) => a.y - b.y).slice(0, 45);
        const l = (await Promise.all(linie.map(async l => {
          const wys = l.gr * 1.9, dl = Math.min(l.x1 - l.x + l.gr, wys * 14), [k, x] = plotno(dl, wys);
          x.drawImage(c, l.x - l.gr * 0.45, l.y - wys / 2, dl, wys, 0, 0, dl, wys);
          return czytaj(s, k, 'druk');
        }))).filter(x => x.pewnosc > 0.8).map(x => x.tekst), tekst = l.join('\n');
        if (new Set(l.map(ktoryNapis).filter(n => n >= 0)).size >= 8) return { tekst, druk: true };
        if (tekst.length > naj.ile) naj = { tekst, druk: false, ile: tekst.length };
        if (tekst.length > 150) return naj;
      }
    }
    return naj;
  };
  /* [{ bajty }] -> [{ tekst, druk, zKomputera }]; zKomputera = plik ma tekst, więc nie jest skanem */
  O.trescPlikow = async (lista, postep = () => {}) => {
    postep('Sprawdzam, co jest w plikach…');
    await oddech();
    const s = await uruchom(), out = [];
    try {
      for (const { bajty } of lista) {
        postep('Sprawdzam plik ' + (out.length + 1) + ' z ' + lista.length + '…');
        await oddech();
        let w = { tekst: '', druk: false };
        try {
          if (O.typPliku(bajty) === 'pdf') {
            const doc = await s.pdfjs.getDocument({ data: bajty.slice(), isEvalSupported: false, disableFontFace: true, verbosity: 0 }).promise;
            for (let n = 1; n <= Math.min(doc.numPages, 3); n++) w.tekst += (await (await doc.getPage(n)).getTextContent()).items.map(x => x.str).join(' ') + '\n';
          }
          if (w.tekst.replace(/\s/g, '').length > 80) w.zKomputera = true; else w = await tekstSkanu(s, bajty);
        } catch (e) { console.warn(e); } // nieczytelny plik człowiek przypisze sam
        out.push(w);
      }
    } finally { s.zamknij(); }
    return out;
  };

  /* bajty skanu -> { pola, obrazy, odczyty } albo błąd ze zrozumiałym opisem */
  O.odczytajSkan = async (bajty, postep = () => {}) => {
    postep('Uruchamiam odczyt…');
    await oddech();
    const s = await uruchom();
    try {
      let c, T = null;
      szukanie: for (const [n, strona] of (await strony(s, bajty)).entries()) {
        const obraz = await strona();
        for (const ile of obraz.width > obraz.height ? [1, 3] : [0, 2]) {
          postep('Szukam druku na stronie ' + (n + 1) + '…');
          c = obroc(obraz, ile);
          if ((T = await znajdzDruk(s, c))) break szukanie;
        }
      }
      if (!T) throw new Error('Nie rozpoznano druku „Dane do zgłoszenia instalacji do OSD”. Zeskanuj kartkę wyraźniej albo przepisz dane ręcznie.');
      const odczyty = {}, obrazy = {};
      let gotowe = 0;
      const pokaz = () => postep('Czytam pismo: ' + gotowe + ' z ' + POLA.length + ' pól…');
      pokaz();
      await Promise.all(POLA.map(async pole => {
        const wyc = wytnij(c, T, pole), proby = (odczyty[pole[0]] = await Promise.all([czytaj(s, wyc), czytaj(s, bezKropek(wyc))]));
        obrazy[pole[0]] = wyc.toDataURL('image/jpeg', 0.85);
        // Gdy obie próby są zgodne i pewne, kolejne nic nie wnoszą
        if (proby[0].tekst !== proby[1].tekst || Math.min(proby[0].pewnosc, proby[1].pewnosc) < 0.95) proby.push(...(await Promise.all([-4, 4].map(dy => czytaj(s, wytnij(c, T, pole, dy))))));
        gotowe++; pokaz();
      }));
      return { pola: O.zinterpretuj(odczyty, s.kody), obrazy, odczyty };
    } finally { s.zamknij(); }
  };
})(globalThis);
