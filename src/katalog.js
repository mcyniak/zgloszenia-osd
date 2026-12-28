/* Dane z kart katalogowych. Aby dodać urządzenie, dopisz wiersz. Moce w kW. */
(function (g) {
  const O = (g.OSD = g.OSD || {});
  O.zaokr = (x, n) => Math.round((x + Number.EPSILON) * 10 ** n) / 10 ** n;

  const CERT_FOX = { nr: 'LS250036GCC-0', wazny: '2026-12-31' };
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

  O.katalog = {
    modul: [460, 465, 470, 475, 480, 485].map(w => ({
      id: 'SUN' + w, model: 'SUN' + w + '-60M-H8N', opis: 'Moduły PV Chinaland SUN' + w + '-60M-H8N', moc: w / 1000,
    })),
    falownik: [
      fal('P3-5.0-SH', 5, CERT_FOX), fal('P3-6.0-SH', 6, CERT_FOX), fal('P3-8.0-SH', 8, CERT_FOX),
      fal('P3-9.9-SH', 9.9, null), // karta podaje P3-9.9-SH, a certyfikat P3-10.0-SH1
      fal('P3-10.0-SH', 10, CERT_FOX), fal('P3-12.0-SH', 12, CERT_FOX), fal('P3-15.0-SH', 15, CERT_FOX),
    ],
    magazyn: [mag(2, 2.9), mag(3, 4.3), mag(4, 5.8), mag(5, 7.2), mag(6, 8.6), mag(7, 10.1)],
    integrator: { producent: 'Kensol', typ: 'Smart EMS', maksFalownikow: 3 },
  };
})(globalThis);
