const test = require('node:test'), assert = require('node:assert/strict');
for (const f of ['katalog', 'logika', 'odczyt']) require('../src/' + f + '.js');
const O = globalThis.OSD, D = O.odczyt;
const KODY = new Map([['11-500', ['Bystry', 'Giżycko', 'Kamionki', 'Pierkunowo', 'Świdry']], ['00-001', ['Warszawa']]]);
const p = (...t) => t.map(x => (Array.isArray(x) ? { tekst: x[0], pewnosc: x[1] } : { tekst: x, pewnosc: 0.9 }));
const czytaj = o => O.zinterpretuj(o, KODY);
const adres = t => D.adres(t, KODY).w;

test('PPE i PESEL wybiera się po cyfrze kontrolnej', () => {
  const w = czytaj({ ppe: p(['590243800000000013', 0.99], ['590243800000000012.', 0.7]), pesel: p('90010112349') });
  assert.deepEqual([w.ppe.v, w.ppe.stan], ['590243800000000012', 'ok']);
  assert.equal(w.pesel.stan, O.peselOk('90010112349') ? 'ok' : 'sprawdz');
  assert.match(czytaj({ ppe: p('590243800000000013') }).ppe.opis, /nie zgadza/);
});

test('zgubiony przecinek wraca na miejsce', () => {
  const m = (...t) => czytaj({ moc: p(...t) }).moc.v;
  assert.deepEqual([m('16.5'), m('165'), m('165', '16,5'), m('14'), m('....')], ['16,5', '16,5', '16,5', '14', '']);
  const w = czytaj({ mocPV: p('558KW'), ileStarych: p('18'), moduly: p('TEST TM-310') });
  assert.deepEqual([w.mocPV.v, w.mocPV.stan], ['5,58', 'ok']);
  assert.deepEqual(O.mocStarych({ moduly: w.moduly.v, ileStarych: '18', mocPV: '5,58', staryFalownik: 'TEST 5.0-3-M' }), { modul: 0.31, falownik: 5 });
});

test('adres: nazwy poprawia lista miejscowości dla kodu', () => {
  assert.deepEqual(adres('Kamlonkl 7a 11-500 Gizyeko'), { kod: '11-500', poczta: 'Giżycko', miejscowosc: 'Kamionki', ulica: '', nr: '7A', lokal: '' });
  assert.deepEqual(adres('ul. Długa 5/2, 11.500 Giżycko'), { kod: '11-500', poczta: '', miejscowosc: 'Giżycko', ulica: 'Długa', nr: '5', lokal: '2' });
  assert.deepEqual(adres('Długa 5 11-500 Giżycko'), { kod: '11-500', poczta: '', miejscowosc: 'Giżycko', ulica: 'Długa', nr: '5', lokal: '' });
  assert.deepEqual(adres('11-500 Giżycko, Kamionki 7A'), { kod: '11-500', poczta: 'Giżycko', miejscowosc: 'Kamionki', ulica: '', nr: '7A', lokal: '' });
  assert.deepEqual(adres('Giżycko 12 11-500 Giżycko').poczta, '');
  assert.equal(D.adres('bez kodu', KODY), null);
  assert.match(czytaj({ adres: p('Kamionki 7 99-999 Giżycko') }).adres.opis, /nie ma na liście/);
});

test('e-mail: znana domena i zgubiona małpa', () => {
  assert.equal(D.email('jan.probny@ gmall. com'), 'jan.probny@gmail.com');
  assert.equal(D.email('jan 12 e poczta.onet. pl'), 'jan12@poczta.onet.pl');
  assert.equal(D.email('jan@firma-testowa.pl'), 'jan@firma-testowa.pl');
  assert.equal(D.email('nic'), '');
});

test('model urządzenia dobiera się tylko wtedy, gdy jest jednoznaczny', () => {
  const w = czytaj({ falownik: p('P3.5.0-SH 5kW'), magazyn: p('ECH2900-H4') });
  assert.deepEqual([w.falownik.model, w.magazyn.model], ['P3-5.0-SH', 'ECS2900-H4']);
  assert.equal(czytaj({ magazyn: p('ECH2900-HY') }).magazyn.model, '');
  assert.equal(czytaj({ falownik: p('INNY 10') }).falownik.model, '');
});

test('pusty druk nie daje zmyślonych wartości', () => {
  const w = czytaj(Object.fromEntries(D.POLA.map(([n]) => [n, p('.........', '')])));
  for (const [n, x] of Object.entries(w)) assert.deepEqual([n, x.stan, x.v], [n, 'brak', '']);
});

test('położenie druku: obrót, skala, błędne napisy; obca kartka odpada', () => {
  const k = 0.03, s = 0.9, na = (x, y) => [s * (x * Math.cos(k) - y * Math.sin(k)) + 40, s * (x * Math.sin(k) + y * Math.cos(k)) - 15];
  const pary = D.NAPISY.map(([, x, y], i) => [i, ...na(x, y)]).filter((_, i) => i % 3);
  pary.push([0, 900, 2000], [3, 100, 1900]);
  const T = D.dopasuj(pary), [x, y] = D.przenies(T, 1500, 1000), [X, Y] = na(1500, 1000);
  assert.ok(Math.hypot(x - X, y - Y) < 1);
  assert.equal(D.dopasuj(pary.slice(0, 4)), null);
  assert.equal(D.dopasuj(D.NAPISY.map((_, i) => [i, (i * 397) % 900, (i * 811) % 2000])), null);
  assert.equal(D.NAPISY[D.ktoryNapis('Adres e-mall....jan')][0], 'Adres e-mail');
  assert.equal(D.NAPISY[D.ktoryNapis('Adres...Kamionki')][0], 'Adres');
  assert.equal(D.ktoryNapis('Zupełnie inny tekst'), -1);
});
