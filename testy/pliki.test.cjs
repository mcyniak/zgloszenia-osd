const test = require('node:test'), assert = require('node:assert/strict');
for (const p of ['katalog', 'logika', 'adresy', 'pliki']) require('../src/' + p + '.js');
const O = globalThis.OSD;
const osoby = ['Anna Przykładowa'], inst = ['Jan Próbny'];
const r = (nazwa, tresc) => O.rodzajPliku(nazwa, tresc, osoby, inst).rodzaj;
const skan = tekst => ({ tekst }), pdf = tekst => ({ tekst, zKomputera: true });

test('dokumenty rozpoznaje po treści, a nie po nazwie', () => {
  assert.equal(r('skan0001.pdf', { tekst: '', druk: true }), 'skan');
  assert.equal(r('skan0002.pdf', skan('PEŁNOMOCNICTWO\nJa, niżej podpisany:\nPESEL/NIP:\nNr dowodu osobistego\nniniejszym upoważniam firmę:\nPodpis Klienta')), 'pelnKlient');
  assert.equal(r('skan0003.pdf', skan('PEŁNOMOCNICTWO\nJa, niżei podpisany\nPodpisania i składania wniosków\nnaszych klientów.\nPREZES ZARZĄDU')), 'pelnFirma');
  assert.equal(r('skan0004.pdf', skan('Eksploetacis. dozer.\nSEP D1/1/2\nSEP E1/1/2\nustawy z dnia')), 'sep');
  assert.equal(r('skan0005.pdf', skan('WYPEŁNIJ DRUKOWANYMI LITERAMI\nI. Dane wnioskodawcy/zgłaszającego')), 'zgloszenie');
  assert.match(O.rodzajPliku('a.pdf', pdf('Wypełnij drukowanymi literami')).uwaga, /podpisy/);
});

test('karty katalogowe', () => {
  assert.equal(r('a.pdf', pdf('CERTIFICATE OF CONFORMITY Typ: P3-5.0-SH, P3-6.0-SH. Falownik hybrydowy, battery')), 'falownik');
  assert.equal(r('b.pdf', pdf('ECS2900-H4 wysokonapięciowy magazyn energii LiFePO4, współpracuje z falownikiem')), 'magazyn');
  assert.equal(r('c.pdf', pdf('N-Type TOPCon half-cell mono PV module, moduły fotowoltaiczne')), 'modul');
  assert.equal(r('d.pdf', pdf('Smart EMS: system zarządzania energią. Współpracuje z trzema falownikami i magazynem energii. Integrator')), 'integrator');
});

test('bez treści decyduje nazwa, a niepewne zostają dla człowieka', () => {
  assert.equal(r('dane do zgłoszenia OSD.pdf'), 'skan'); assert.equal(r('pełnomocnictwo klienta.pdf'), 'pelnKlient'); assert.equal(r('Pełnomocnictwo Przykładowa.pdf'), 'pelnFirma');
  assert.equal(r('sep Próbny.pdf'), 'sep'); assert.equal(r('Magazyn ECS2900.pdf'), 'magazyn'); assert.equal(r('Falownik certyfikat.pdf'), 'falownik');
  assert.equal(r('separator.pdf'), ''); assert.equal(r('skan.pdf', skan('Faktura za energię')), ''); assert.equal(r('IMG_1.jpg'), '');
});

test('kod i miejscowość podpowiadają się nawzajem', () => {
  const s = O.listaKodow('00-001|Testowo\n11-500|Gajewo|Giżycko|Kamionki\n12-345|Kamionki\n');
  assert.deepEqual(s.miejscowosci('00-001'), ['Testowo']); assert.equal(s.miejscowosci('11-500').length, 3); assert.deepEqual(s.miejscowosci('99-999'), []);
  assert.deepEqual(s.kody('kamionki '), ['11-500', '12-345']); assert.deepEqual(s.kody('Nieznana'), []);
  assert.deepEqual(s.szukaj('gi'), ['Giżycko']); assert.deepEqual(s.szukaj('g'), []);
  assert.equal(O.postacKodu('62561'), '62-561'); assert.equal(O.postacKodu('62 561'), '62-561'); assert.equal(O.postacKodu('62-5'), '62-5');
});
