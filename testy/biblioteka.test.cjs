const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
globalThis.PDFLib = require('pdf-lib');
globalThis.fontkit = require('@pdf-lib/fontkit');
for (const f of ['katalog', 'logika', 'pdf', 'przyklad']) require('../src/' + f + '.js');
const O = globalThis.OSD, p = n => ({ nazwa: n, plik: n });

test('terminy zależą od statusu', () => {
  const s = O.przyklad();
  s.zgl.termin = '2027-03-31';
  assert.deepEqual([O.termin(s, '2027-01-01').data, O.termin(s, '2027-01-01').blisko], ['2027-03-01', false]);
  assert.equal(O.termin(s, '2027-02-25').blisko, true);
  assert.equal(O.termin(s, '2027-03-02').poTerminie, true);
  Object.assign(s.obieg, { status: 'wyslane', wyslano: '2027-01-10' });
  assert.equal(O.termin(s, '2027-01-11').data, '2027-02-09');
  s.obieg.status = 'uzupelnienie';
  assert.equal(O.termin(s), null);
  s.obieg.terminUzup = '2027-02-20';
  assert.equal(O.termin(s, '2027-02-20').poTerminie, false);
  s.obieg.status = 'przylaczone';
  assert.equal(O.termin(s), null);
});

test('biblioteka powstaje z profilu firmy', () => {
  const b = O.pustaBiblioteka(O.profilPrzyklad);
  assert.deepEqual(O.pelnomocnicy(b), ['Anna Przykładowa']);
  assert.equal(b.instalatorzy[0].firma, 'Przykładowa Firma Sp. z o.o.');
  assert.deepEqual(O.pustaBiblioteka().zglaszajacy, []);
});

test('stałe dokumenty dobierają się do osoby i modelu', () => {
  const s = O.przyklad(), b = O.pustaBiblioteka(O.profilPrzyklad);
  b.zglaszajacy[0].pliki = [p('peln.pdf')];
  b.instalatorzy[0].pliki = [p('sep.pdf')];
  b.karty = { 'falownik:P3-5.0-SH': [p('fal.pdf')], 'integrator:Kensol Smart EMS': [p('ems.pdf')] };
  const z = O.zBiblioteki(s, b);
  assert.equal(z.pelnFirma.pliki[0].plik, 'peln.pdf');
  assert.equal(z.sep.pliki.length, 1);
  assert.deepEqual([z.falownik.pliki.length, z.falownik.brak], [1, []]); // istniejący falownik nie wymaga karty
  assert.equal(z.integrator.pliki[0].plik, 'ems.pdf');
  assert.deepEqual(z.magazyn.brak, ['ECS2900-H4']);
  s.kontakt.nazwa = 'Ktoś Inny';
  assert.equal(O.zBiblioteki(s, b).pelnFirma, undefined);
  // jedna karta wspólna dla dwóch modeli trafia do paczki raz
  s.urzadzenia.push({ ...s.urzadzenia[1], model: 'P3-6.0-SH' });
  b.karty['falownik:P3-6.0-SH'] = [p('fal.pdf')];
  assert.equal(O.zBiblioteki(s, b).falownik.pliki.length, 1);
});

test('własne urządzenie dochodzi do katalogu, a wpis o tym samym id zastępuje wbudowany', () => {
  const b = O.pustaBiblioteka(), s = O.przyklad();
  s.potw.ptpiree = false; s.podpis.data = O.dzis();
  b.urzadzenia = [{ rodzaj: 'falownik', id: 'NOWY-8', model: 'NOWY-8', opis: 'x', moc: 8, cert: null }, { rodzaj: 'falownik', id: 'P3-5.0-SH', model: 'P3-5.0-SH', opis: 'y', moc: 5, cert: { nr: 'N', wazny: '2099-01-01' } }];
  const ile = O.katalogBazowy.falownik.length;
  O.ustawKatalog(b);
  assert.equal(O.katalog.falownik.length, ile + 1);
  assert.equal(O.katalogBazowy.falownik.length, ile);
  assert.ok(!O.sprawdz(s, O.profilPrzyklad).some(x => x.pole === 'potw.ptpiree'));
  O.ustawKatalog(O.pustaBiblioteka());
});

test('części XII i XIII trafiają do PDF', async () => {
  const s = O.przyklad();
  s.zgl.prosument = 'nie';
  assert.ok(O.sprawdz(s, O.profilPrzyklad).some(x => x.pole === 'zgl.sprzedawca'));
  Object.assign(s.zgl, { sprzedawca: 'Choice2', sprzedawcaNazwa: 'Sprzedawca Testowy', postacEl: 'tak' });
  assert.deepEqual(O.sprawdz(s, O.profilPrzyklad), []);
  const { bajty } = await O.wypelnijPdf(s, fs.readFileSync(path.join(__dirname, '../szablon/energa-2026-07-15.pdf')), fs.readFileSync(path.join(__dirname, '../node_modules/@expo-google-fonts/pt-sans-narrow/400Regular/PTSansNarrow_400Regular.ttf')));
  const f = (await PDFLib.PDFDocument.load(bajty)).getForm();
  const flaga = n => f.getTextField(n).acroField.getWidgets()[0].dict.get(PDFLib.PDFName.of('F')).asNumber();
  assert.equal(f.getRadioGroup('Group3').getSelected(), 'Choice2');
  assert.equal(f.getTextField('Sprzedawca_zobowiazany').getText(), 'Sprzedawca Testowy');
  assert.equal(f.getRadioGroup('Group479').getSelected(), '2');
  assert.deepEqual([flaga('Text29'), flaga('Text28')], [4, 6]);
});
