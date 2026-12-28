/* Urządzenia wbudowane, z kart katalogowych. Moce w kW.
   Kolejne dodaje się w aplikacji, w Bibliotece. Wpis o tym samym id zastępuje wbudowany. */
(function (g) {
  const O = (g.OSD = g.OSD || {});
  O.zaokr = (x, n) => Math.round((x + Number.EPSILON) * 10 ** n) / 10 ** n;

  // Wykaz PTPiREE 1.3 z 22.12.2026, str. 94. Poprzedni certyfikat LS250036GCC-0 (V1.16) był akceptowany do 31.12.2026.
  const CERT_FOX = { nr: 'LS260333GCC-0', wazny: '2031-11-29', oprogramowanie: 'V1.51' };
  const fal = (model, moc, cert) => ({ id: model, model, opis: 'Falownik FoxEss ' + model, moc, fazy: 3, typ: 'hybrydowy', cert });

  // Karta ECS2900 V1.2: H2–H7 = 1×CM2900 + (n−1)×CS2900.
  // Każdy moduł ma 2,88 kWh i 57,6 V, prąd maksymalny 50 A.
  const mag = (n, moc) => ({
    id: 'ECS2900-H' + n, model: 'ECS2900-H' + n, opis: 'Magazyn energii FoxEss ECS2900-H' + n, moc,
    zalC: {
      producent: 'FoxEss',
      typ: 'ECS2900-H' + n + ' (1×CM2900 + ' + (n - 1) + '×CS2900)',
      technologia: 'Bateria LiFePO4',
      mocZ: O.zaokr(moc / n, 2), mocL: moc, liczba: n,
      poj: O.zaokr(n * 2.88, 2), spraw: 95,
      lad: O.zaokr((n * 57.6 * 50) / 1000, 2), rozl: O.zaokr((n * 57.6 * 50) / 1000, 2),
    },
  });

  O.katalogBazowy = {
    modul: [460, 465, 470, 475, 480, 485].map(w => ({
      id: 'SUN' + w, model: 'SUN' + w + '-60M-H8N', opis: 'Moduły PV Chinaland SUN' + w + '-60M-H8N', moc: w / 1000,
    })),
    falownik: [
      fal('P3-5.0-SH', 5, CERT_FOX), fal('P3-6.0-SH', 6, CERT_FOX), fal('P3-8.0-SH', 8, CERT_FOX),
      // Karta podaje P3-9.9-SH, a certyfikat i wykaz P3-10.0-SH1 (9,9 kW)
      { ...fal('P3-9.9-SH', 9.9, null), uwaga: 'w wykazie PTPiREE jest P3-10.0-SH1 o tej samej mocy. Sprawdź nazwę na tabliczce znamionowej.' },
      fal('P3-10.0-SH', 10, CERT_FOX), fal('P3-12.0-SH', 12, CERT_FOX), fal('P3-15.0-SH', 15, CERT_FOX),
    ],
    magazyn: [mag(2, 2.9), mag(3, 4.3), mag(4, 5.8), mag(5, 7.2), mag(6, 8.6), mag(7, 10.1)],
    integrator: [{ id: 'Kensol Smart EMS', model: 'Kensol Smart EMS', opis: 'Kensol Smart EMS', producent: 'Kensol', typ: 'Smart EMS', maks: 3 }],
  };
  O.katalog = O.katalogBazowy;
})(globalThis);
