/* Zapis we wskazanym folderze (File System Access API, Chrome i Edge).

   <wybrany folder>/
     Sprawy/<data>_<nazwisko>_<kod>/sprawa.json, Zgloszenie_*.pdf, Pliki/, Do wyslania/
     Biblioteka/biblioteka.json, Pliki/
*/
(function (g) {
  const O = (g.OSD = g.OSD || {});
  let korzen = null;

  /* Pamiętanie uchwytu folderu między uruchomieniami */
  const baza = () => new Promise((ok, zle) => {
    const q = indexedDB.open('zgloszenia-osd', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('uchwyty');
    q.onsuccess = () => ok(q.result);
    q.onerror = () => zle(q.error);
  });
  const wBazie = async (tryb, fn) => {
    const db = await baza();
    try {
      return await new Promise((ok, zle) => {
        const t = db.transaction('uchwyty', tryb), q = fn(t.objectStore('uchwyty'));
        t.oncomplete = () => ok(q.result);
        t.onerror = t.onabort = () => zle(t.error);
      });
    } finally { db.close(); }
  };

  const katalog = async (sciezka, utworz = false) => {
    let k = korzen;
    for (const cz of sciezka.split('/').filter(Boolean)) k = await k.getDirectoryHandle(cz, { create: utworz });
    return k;
  };
  const rozbij = s => { const i = s.lastIndexOf('/'); return [s.slice(0, i), s.slice(i + 1)]; };
  const brakTo = async (praca, wynik) => { try { return await praca(); } catch (e) { if (e.name === 'NotFoundError') return wynik; throw e; } };

  const czytaj = s => brakTo(async () => { const [k, n] = rozbij(s); return (await (await katalog(k)).getFileHandle(n)).getFile(); }, null);
  const bajty = async s => { const f = await czytaj(s); return f && new Uint8Array(await f.arrayBuffer()); };
  const json = async s => { const f = await czytaj(s); return f && JSON.parse(await f.text()); };
  // createWritable pisze do pliku tymczasowego i podmienia go dopiero przy close()
  const pisz = async (s, dane) => {
    const [k, n] = rozbij(s), w = await (await (await katalog(k, true)).getFileHandle(n, { create: true })).createWritable();
    try { await w.write(dane); } catch (e) { await w.abort().catch(() => {}); throw e; }
    await w.close();
  };
  const usun = s => brakTo(async () => { const [k, n] = rozbij(s); await (await katalog(k)).removeEntry(n); }, undefined);

  const bezpieczna = n => {
    const i = n.lastIndexOf('.'), rdzen = i > 0 ? n.slice(0, i) : n, roz = i > 0 ? n.slice(i) : '';
    return (rdzen.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '').slice(0, 80) || 'plik') + roz.replace(/[^.A-Za-z0-9]/g, '');
  };
  const wolna = async (k, n) => {
    const i = n.lastIndexOf('.'), a = i > 0 ? n.slice(0, i) : n, b = i > 0 ? n.slice(i) : '';
    for (let nr = 1; ; nr++) { const kand = nr === 1 ? n : a + ' (' + nr + ')' + b; if (!(await czytaj(k + '/' + kand))) return kand; }
  };

  const podlacz = async uchwyt => {
    try { await uchwyt.getDirectoryHandle('Sprawy', { create: true }); } catch (e) {
      if (e.name !== 'NotFoundError') throw e;
      // Zapamiętany folder usunięto lub przeniesiono. Bez tego sprawa otworzyłaby się, ale nie dała zapisać.
      await wBazie('readwrite', s => s.delete('folder')).catch(() => {});
      throw Object.assign(new Error('Folderu „' + uchwyt.name + '” już nie ma w tym miejscu. Wybierz inny folder na sprawy.'), { brakFolderu: true });
    }
    korzen = uchwyt;
    await katalog('Biblioteka/Pliki', true);
    await wBazie('readwrite', s => s.put(uchwyt, 'folder')).catch(() => {}); // bez zapamiętania też da się pracować
  };

  O.folder = {
    get podlaczony() { return !!korzen; },
    get nazwa() { return korzen?.name || ''; },
    obslugiwany: () => typeof g.showDirectoryPicker === 'function',
    async wybierz() { await podlacz(await g.showDirectoryPicker({ id: 'zgloszenia-osd', mode: 'readwrite' })); },
    /* Zwraca { nazwa, gotowy } albo null. Gdy gotowy=false, potrzebne jest kliknięcie i polacz(). */
    async zapamietany() {
      const h = await wBazie('readonly', s => s.get('folder')).catch(() => null);
      if (!h) return null;
      const gotowy = (await h.queryPermission({ mode: 'readwrite' })) === 'granted';
      if (gotowy) try { await podlacz(h); } catch (e) { if (e.brakFolderu) return null; throw e; }
      return { nazwa: h.name, gotowy, uchwyt: h };
    },
    /* file://serwer/… zamiast file:///Z:/…: Chrome odrzuca stamtąd prośbę o zgodę na zapis */
    zSieci: g.location?.protocol === 'file:' && !!g.location.host,
    async polacz(h) {
      const zgoda = await h.requestPermission({ mode: 'readwrite' }).catch(e => { throw e.name === 'SecurityError' && O.folder.zSieci ? new Error('Chrome nie pozwala zapisywać, gdy program jest otwarty z adresu sieciowego. Otwórz go z dysku z literą, np. Z:.') : e; });
      if (zgoda !== 'granted') return false;
      await podlacz(h);
      return true;
    },

    /* Sprawy */
    async lista() {
      const out = [];
      for await (const [id, h] of (await katalog('Sprawy')).entries()) {
        if (h.kind !== 'directory') continue;
        try { const dane = await json('Sprawy/' + id + '/sprawa.json'); if (dane) out.push({ id, dane }); }
        catch { out.push({ id, blad: true }); }
      }
      return out;
    },
    async nowaSprawa(skrot) {
      const id = O.dzis() + '_' + skrot + '_' + Math.random().toString(36).slice(2, 6);
      await katalog('Sprawy/' + id, true);
      return id;
    },
    wczytajSprawe: id => json('Sprawy/' + id + '/sprawa.json'),
    /* Chroni przed nadpisaniem zmian z innego komputera: numer rewizji musi się zgadzać. */
    async zapiszSprawe(id, dane, rewizja) {
      const obecna = (await json('Sprawy/' + id + '/sprawa.json').catch(() => null))?.rewizja || 0;
      if (obecna !== rewizja) throw Object.assign(new Error('Sprawę zmieniono w innym oknie lub na innym komputerze'), { konflikt: true, rewizja: obecna });
      await pisz('Sprawy/' + id + '/sprawa.json', JSON.stringify({ ...dane, rewizja: rewizja + 1, zapisano: new Date().toISOString() }, null, 2));
      return rewizja + 1;
    },
    async dodajPlik(id, nazwa, dane) {
      const k = 'Sprawy/' + id + '/Pliki', n = await wolna(k, bezpieczna(nazwa));
      await pisz(k + '/' + n, dane);
      return n;
    },
    usunPlik: (id, n) => usun('Sprawy/' + id + '/Pliki/' + n),
    plikSprawy: (id, n) => bajty('Sprawy/' + id + '/Pliki/' + n),
    zapiszFormularz: (id, nazwa, dane) => pisz('Sprawy/' + id + '/' + nazwa, dane),
    async doWyslania(id, pliki) {
      const s = 'Sprawy/' + id + '/Do wyslania', k = await katalog(s, true), stare = [];
      for await (const [n] of k.entries()) if (/^\d\d_/.test(n)) stare.push(n); // tylko pliki utworzone przez aplikację
      for (const n of stare) await k.removeEntry(n);
      for (const p of pliki) await pisz(s + '/' + p.nazwa, p.bajty);
    },

    /* Biblioteka */
    biblioteka: () => json('Biblioteka/biblioteka.json'),
    async zmienBiblioteke(domyslna, fn) {
      const b = (await json('Biblioteka/biblioteka.json')) || domyslna; // świeży odczyt, żeby nie zgubić cudzych zmian
      await fn(b);
      await pisz('Biblioteka/biblioteka.json', JSON.stringify(b, null, 2));
      return b;
    },
    async dodajDoBiblioteki(nazwa, dane) {
      const n = await wolna('Biblioteka/Pliki', bezpieczna(nazwa));
      await pisz('Biblioteka/Pliki/' + n, dane);
      return n;
    },
    plikBiblioteki: n => bajty('Biblioteka/Pliki/' + n),
    /* Nazwa pliku z biblioteki o tej samej treści albo null */
    async wBibliotece(dane) {
      for await (const [n, h] of (await katalog('Biblioteka/Pliki', true)).entries()) {
        if (h.kind !== 'file') continue;
        const f = await h.getFile();
        if (f.size === dane.length && new Uint8Array(await f.arrayBuffer()).every((x, i) => x === dane[i])) return n;
      }
      return null;
    },
    usunZBiblioteki: n => usun('Biblioteka/Pliki/' + n),
  };
})(globalThis);
