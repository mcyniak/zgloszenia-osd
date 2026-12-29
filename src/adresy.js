/* Podpowiadanie adresu z listy kodów pocztowych (GeoNames). Bez DOM, testowane w testy/. */
(function (g) {
  const O = (g.OSD = g.OSD || {});
  const klucz = s => s.trim().toLowerCase();
  /* tekst: wiersze „kod|miejscowość|miejscowość…” */
  O.listaKodow = tekst => {
    const kody = new Map(), nazwy = new Map();
    for (const w of tekst.trim().split('\n')) {
      const [k, ...l] = w.trim().split('|');
      kody.set(k, l);
      for (const n of l) { const x = nazwy.get(klucz(n)); if (x) x.kody.push(k); else nazwy.set(klucz(n), { nazwa: n, kody: [k] }); }
    }
    const lista = [...nazwy.entries()];
    return {
      miejscowosci: kod => kody.get(kod.trim()) || [],
      kody: nazwa => nazwy.get(klucz(nazwa))?.kody || [],
      szukaj: (poczatek, ile = 30) => { const p = klucz(poczatek), out = []; if (p.length > 1) for (const [k, x] of lista) if (k.startsWith(p) && out.push(x.nazwa) === ile) break; return out; },
    };
  };
  /* „62561” i „62 561” -> „62-561”; niepełny kod bez zmian */
  O.postacKodu = v => { const m = v.trim().match(/^(\d{2})[\s–-]?(\d{3})$/); return m ? m[1] + '-' + m[2] : v; };
})(globalThis);
