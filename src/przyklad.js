/* Fikcyjna sprawa do testów i pokazu. Numery mają poprawne sumy kontrolne, ale są zmyślone. */
(function (g) {
  const O = (g.OSD = g.OSD || {});
  O.profilPrzyklad = {
    pelnomocnicy: ['Anna Przykładowa'],
    kontakt: { nazwa: 'Anna Przykładowa', email: 'biuro@example.com', tel: '500 100 200' },
    instalator: {
      firma: 'Przykładowa Firma Sp. z o.o.', nazwa: 'Jan Próbny', id: '1234563218', nr: '1', kod: '00-001',
      miejscowosc: 'Przykładowo', gmina: 'Przykładowo', tel: '500 100 200', email: 'biuro@example.com',
      dozor: 'D1/0000/000/00', eksploatacja: 'E1/0000/000/00', wazneDo: '2031-01-01',
    },
  };
  O.przyklad = () => {
    const s = O.nowaSprawa(O.profilPrzyklad);
    const kat = (r, id) => O.katalog[r].find(x => x.id === id);
    const u = (rodzaj, status, k, ile) => ({ rodzaj, status, model: k.id || '', opis: k.opis, moc: String(k.moc).replace('.', ','), ile: String(ile) });
    const pesel = b => b + ((10 - ([1, 3, 7, 9, 1, 3, 7, 9, 1, 3].reduce((a, w, i) => a + w * +b[i], 0) % 10)) % 10);
    const ppe = '59024380000000001', mag = kat('magazyn', 'ECS2900-H4');
    Object.assign(s.klient, { nazwa: 'Żaneta Źdźbło-Testowa', id: pesel('9001011234'), kod: '00-001', poczta: 'Łąkowo', miejscowosc: 'Gęśle Małe', nr: '7A', email: 'zaneta.testowa@example.com', tel: '500 000 000' });
    Object.assign(s.siec, { ppe: ppe + O.ppeKontrolna(ppe), licznik: '10000001', moc: '16,5', zabezp: '25 A', fazy: '1' });
    s.urzadzenia = [
      u('modul', 'nowy', kat('modul', 'SUN480'), 9),
      u('falownik', 'nowy', kat('falownik', 'P3-5.0-SH'), 1),
      u('magazyn', 'nowy', mag, 1),
      u('modul', 'istniejacy', { opis: 'Moduły PV TEST-310', moc: 0.31 }, 18),
      u('falownik', 'istniejacy', { opis: 'Falownik TEST 5.0', moc: 5 }, 1),
    ];
    Object.assign(s.integrator, { producent: 'Kensol', typ: 'Smart EMS' });
    s.urzadzenia[2].zalC = { ...O.pustyZalC(), ...Object.fromEntries(Object.entries(mag.zalC).map(([k, v]) => [k, typeof v === 'number' ? String(v).replace('.', ',') : v])), typFal: 'hybrydowy', fazy: '3' };
    s.zgl.dotyczy = ['Check Box23'];
    s.zgl.termin = new Date(Date.now() + 45 * 864e5).toISOString().slice(0, 10);
    Object.assign(s.podpis, { miejscowosc: 'Gęśle Małe', forma: 'k' });
    s.potw = { dane: true, osd: true, podpis: true, ptpiree: true };
    return s;
  };
})(globalThis);
