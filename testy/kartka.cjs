// Zmyślony druk „Dane do zgłoszenia” do testów odczytu
const DANE = {
  falownik: 'P3-6.0-SH', ile: '12', magazyn: 'ECS2900-H3', nazwa: 'Łucja Testowa', adres: 'Kamionki 7A 11-500 Giżycko', ppe: '590243800000000012', licznik: '10000001', moc: '16,5', zabezp: '25 A', pesel: '90010112343',
  email: 'lucja.testowa@gmail.com', tel: '500 100 200', mocPV: '6,2 kW', moduly: 'TEST TM-310', ileStarych: '20', staryFalownik: 'TEST Symo 5.0-3',
};

/* Kartka narysowana w przeglądarce: druk, kropki, „pismo”, szare tło i lekki skos albo obrót o 180° */
const kartka = (p, dane, stopnie, pusta) => p.evaluate(([dane, stopnie, pusta]) => {
  const { NAPISY, POLA } = OSD.odczyt, c = document.createElement('canvas'), x = c.getContext('2d');
  c.width = 1820; c.height = 2574; x.fillStyle = '#d4d4cc'; x.fillRect(0, 0, 1820, 2574);
  x.translate(910, 1287); x.rotate((stopnie * Math.PI) / 180); x.translate(-910, -1287); x.textBaseline = 'middle'; x.fillStyle = '#222'; x.font = '30px Arial';
  if (pusta) { for (let i = 0; i < 20; i++) x.fillText('Zupełnie inny dokument, wiersz ' + i, 200, 300 + i * 80); return c.toDataURL('image/jpeg', 0.9).split(',')[1]; }
  NAPISY.forEach(([t, nx, y], i) => {
    x.fillStyle = '#222'; x.font = '30px Arial'; x.fillText(t, nx, y);
    const f = POLA.find(q => q[1] === i);
    if (!f) return;
    for (let k = Math.max(f[2], nx + x.measureText(t).width + 8); k < f[3]; k += 9) x.fillRect(k, y + 10, 3, 3);
    x.fillStyle = '#1a1a2a'; x.font = '40px "Segoe Print"'; x.fillText(dane[f[0]], f[2] + 30, f[4]);
  });
  return c.toDataURL('image/jpeg', 0.9).split(',')[1];
}, [dane, stopnie, !!pusta]);

module.exports = { DANE, kartka };
