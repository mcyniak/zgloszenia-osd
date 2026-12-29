/* Wypełnianie formularza, scalanie skanów, pakowanie ZIP. */
(function (g) {
  const O = (g.OSD = g.OSD || {});
  const lib = () => g.PDFLib;

  O.wypelnijPdf = async (stan, szablon, czcionka) => {
    const m = O.mapa(stan), { doc, zaDlugie } = await wypelnijMape(m, szablon, czcionka);
    for (const teksty of m.dodatkoweC) {
      const c = await wypelnijMape({ teksty, liczby: {}, zaznacz: [], radio: {}, skresl: m.skresl }, szablon, czcionka);
      zaDlugie.push(...c.zaDlugie);
      const [strona] = await doc.copyPages(await tylkoZalC(c.doc), [0]);
      doc.addPage(strona);
    }
    return { bajty: await doc.save({ updateFieldAppearances: false }), zaDlugie };
  };

  /* Kopia, która po otwarciu w podglądzie sama pokazuje okno druku. Strona otwarta z dysku nie może wywołać go inaczej. */
  O.pdfDoDruku = async bajty => {
    const { PDFDocument, PDFName } = lib(), doc = await PDFDocument.load(bajty, { updateMetadata: false });
    doc.catalog.set(PDFName.of('OpenAction'), doc.context.obj({ Type: 'Action', S: 'Named', N: 'Print' }));
    return doc.save({ updateFieldAppearances: false });
  };

  /* Zostawia samą stronę 11 z treścią wtopioną w stronę, bo pola o tych samych nazwach nie mogą się powtarzać */
  const tylkoZalC = async doc => {
    const { PDFName, PDFDocument } = lib(), form = doc.getForm(), strona = doc.getPage(10);
    const naStronie = new Set((strona.node.Annots()?.asArray() || []).map(String));
    for (const f of form.getFields()) {
      const widgety = f.acroField.getWidgets(), refy = widgety.map(w => String(doc.context.getObjectRef(w.dict)));
      const ukryte = widgety.every(w => ((w.dict.get(PDFName.of('F'))?.asNumber() || 0) & 2) !== 0);
      if (ukryte || !refy.some(r => naStronie.has(r))) form.removeField(f);
    }
    // Pola wspólne z innymi stronami (skreślenia) spłaszczają się razem, potrzebna jest tylko strona 11
    form.flatten({ updateFieldAppearances: false });
    strona.node.delete(PDFName.of('Annots')); // treść jest już w stronie, zostałyby puste odwołania
    const out = await PDFDocument.create();
    out.addPage((await out.copyPages(doc, [10]))[0]);
    return out;
  };

  const wypelnijMape = async (m, szablon, czcionka) => {
    const { PDFDocument, PDFName, PDFNumber, PDFHexString } = lib();
    const doc = await PDFDocument.load(szablon, { updateMetadata: false });
    doc.registerFontkit(g.fontkit);
    const font = await doc.embedFont(czcionka, { subset: false });
    const form = doc.getForm(), zaDlugie = [];

    const wpisz = (nazwa, wartosc, surowa) => {
      const tekst = String(wartosc ?? '').trim();
      if (!tekst) return;
      const f = form.getTextField(nazwa);
      const widget = f.acroField.getWidgets()[0], r = widget.getRectangle();
      const da = f.acroField.getDefaultAppearance() || widget.getDefaultAppearance() || '';
      const zadany = parseFloat((da.match(/([\d.]+)\s+Tf/) || [])[1]) || 11;
      let roz = Math.min(zadany, Math.max(6, (r.height - 3) / 1.15));
      if (nazwa !== 'Uwagi') {
        const szer = n => font.widthOfTextAtSize(tekst, n);
        while (roz > 6 && szer(roz) > r.width - 6) roz -= 0.25;
        if (szer(roz) > r.width - 4) zaDlugie.push(nazwa);
        f.disableMultiline(); // w niskich polach wieloliniowych tekst był ucinany u dołu
      }
      f.setText(tekst);
      f.setFontSize(roz);
      f.updateAppearances(font);
      // Pola liczbowe: /V musi być liczbą, postać „0,0000” nakłada skrypt formularza.
      if (surowa !== undefined) f.acroField.setValue(PDFHexString.fromText(surowa));
    };
    for (const [n, v] of Object.entries(m.teksty)) wpisz(n, v);
    for (const [n, [v, miejsca]] of Object.entries(m.liczby)) wpisz(n, v.toFixed(miejsca).replace('.', ','), String(v));
    for (const n of m.zaznacz) form.getCheckBox(n).check();
    for (const [n, v] of Object.entries(m.radio)) if (v) form.getRadioGroup(n).select(v);

    const pokaz = f => f.acroField.getWidgets().forEach(w => w.dict.set(PDFName.of('F'), PDFNumber.of(4)));
    for (const n of Object.keys(m.skresl)) {
      if (n.endsWith('*')) form.getFields().filter(f => f.getName().startsWith(n.slice(0, -1))).forEach(pokaz);
      else pokaz(form.getTextField(n));
    }
    return { doc, zaDlugie };
  };

  const zaczyna = (b, ...sygn) => sygn.every((x, i) => b[i] === x);
  const typ = b => (zaczyna(b, 0x25, 0x50, 0x44, 0x46) ? 'pdf' : zaczyna(b, 0xff, 0xd8) ? 'jpg' : zaczyna(b, 0x89, 0x50, 0x4e, 0x47) ? 'png' : null);
  O.typPliku = typ;

  O.scalPdf = async pliki => {
    const { PDFDocument } = lib(), out = await PDFDocument.create();
    for (const { nazwa, bajty } of pliki) {
      try {
        const t = typ(bajty);
        if (t === 'pdf') {
          const d = await PDFDocument.load(bajty);
          // Kopiowanie stron gubi pola formularza, więc niepodpisany plik z aplikacji wyszedłby pusty.
          if (d.getForm().getFields().some(f => !(f instanceof lib().PDFSignature))) throw new Error('to edytowalny formularz, a nie skan podpisanego dokumentu');
          (await out.copyPages(d, d.getPageIndices())).forEach(s => out.addPage(s));
        } else if (t) {
          const img = t === 'jpg' ? await out.embedJpg(bajty) : await out.embedPng(bajty);
          const A4 = img.width > img.height ? [841.89, 595.28] : [595.28, 841.89];
          const q = Math.min(A4[0] / img.width, A4[1] / img.height), s = out.addPage(A4);
          s.drawImage(img, { x: (A4[0] - img.width * q) / 2, y: (A4[1] - img.height * q) / 2, width: img.width * q, height: img.height * q });
        } else throw new Error('nieobsługiwany format, użyj PDF, JPG lub PNG');
      } catch (e) {
        throw new Error('Plik „' + nazwa + '”: ' + (/encrypt/i.test(e.message) ? 'jest zabezpieczony, nie da się go scalić' : e.message));
      }
    }
    return out.save();
  };

  /* ZIP bez kompresji, bo PDF-y są już skompresowane */
  const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  O.zip = pliki => {
    const enc = new TextEncoder(), czesci = [], katalog = [], d = new Date();
    const czas = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const dzien = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    let poz = 0;
    for (const p of pliki) {
      const n = enc.encode(p.nazwa), crc = crc32(p.bajty), dl = p.bajty.length;
      const wspolne = v => {
        v.setUint16(0, 20, true); v.setUint16(2, 0x800, true); v.setUint16(6, czas, true); v.setUint16(8, dzien, true);
        v.setUint32(10, crc, true); v.setUint32(14, dl, true); v.setUint32(18, dl, true); v.setUint16(22, n.length, true);
      };
      const h = new Uint8Array(30 + n.length), k = new Uint8Array(46 + n.length);
      new DataView(h.buffer).setUint32(0, 0x04034b50, true); wspolne(new DataView(h.buffer, 4)); h.set(n, 30);
      const kv = new DataView(k.buffer);
      kv.setUint32(0, 0x02014b50, true); kv.setUint16(4, 20, true); wspolne(new DataView(k.buffer, 6)); kv.setUint32(42, poz, true); k.set(n, 46);
      czesci.push(h, p.bajty); katalog.push(k); poz += h.length + dl;
    }
    const dlKat = katalog.reduce((a, x) => a + x.length, 0), koniec = new Uint8Array(22), v = new DataView(koniec.buffer);
    v.setUint32(0, 0x06054b50, true); v.setUint16(8, pliki.length, true); v.setUint16(10, pliki.length, true); v.setUint32(12, dlKat, true); v.setUint32(16, poz, true);
    const out = new Uint8Array(poz + dlKat + 22);
    let q = 0;
    for (const x of [...czesci, ...katalog, koniec]) { out.set(x, q); q += x.length; }
    return out;
  };
})(globalThis);
