const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
globalThis.PDFLib = require('pdf-lib');
globalThis.fontkit = require('@pdf-lib/fontkit');
for (const f of ['katalog', 'logika', 'pdf', 'przyklad']) require('../src/' + f + '.js');

const O = globalThis.OSD, { PDFDocument, PDFName } = PDFLib;
const szablon = fs.readFileSync(path.join(__dirname, '../szablon/energa-2026-07-15.pdf'));
const font = fs.readFileSync(path.join(__dirname, '../node_modules/@expo-google-fonts/pt-sans-narrow/400Regular/PTSansNarrow_400Regular.ttf'));
const pola = (s, poziom, p = O.profilPrzyklad) => O.sprawdz(s, p).filter(x => x.poziom === poziom).map(x => x.pole);
const bledy = (s, p) => pola(s, 'blad', p), uwagi = (s, p) => pola(s, 'uwaga', p);
const tekst = (s, pole) => (O.sprawdz(s, O.profilPrzyklad).find(x => x.pole === pole) || {}).tekst;

test('przykład przechodzi bez błędów i uwag', () => assert.deepEqual(O.sprawdz(O.przyklad(), O.profilPrzyklad), []));

test('sumy kontrolne wykrywają literówkę', () => {
  const s = O.przyklad(), p = s.siec.ppe;
  assert.ok(O.ppeOk(p));
  assert.ok(!O.ppeOk(p.slice(0, 5) + ((+p[5] + 1) % 10) + p.slice(6)));
  assert.ok(O.nipOk('1234563218'));
  assert.ok(!O.nipOk('1234563219'));
  assert.ok(O.peselOk(s.klient.id));
  assert.ok(!O.peselOk('1' + s.klient.id.slice(1)));
});

test('magazyn wlicza się, gdy falowniki mają więcej mocy niż moduły', () => {
  const o = O.oblicz(O.przyklad());
  assert.deepEqual([o.pv, o.fal, o.warA, o.warB, o.lacznie], [9.9, 10, true, false, 15.7]);
});

test('magazyn nie wlicza się, gdy spełnione oba warunki, także przy równości', () => {
  const s = O.przyklad();
  s.urzadzenia[0].ile = '10';
  assert.equal(O.oblicz(s).lacznie, 10.38);
  const u = (rodzaj, moc, ile) => ({ rodzaj, status: 'nowy', opis: rodzaj, moc, ile });
  s.urzadzenia = [u('modul', '0,5', '10'), u('falownik', '5', '1'), u('magazyn', '5', '1')];
  assert.equal(O.oblicz(s).lacznie, 5);
  s.urzadzenia[2].moc = '5,1';
  assert.equal(O.oblicz(s).lacznie, 10.1);
});

test('zdemontowane urządzenia nie liczą się do mocy ani integratora', () => {
  const s = O.przyklad();
  s.urzadzenia[3].status = s.urzadzenia[4].status = 'zdemontowany';
  const o = O.oblicz(s), m = O.mapa(s);
  assert.equal(o.pv, 4.32);
  assert.equal(o.integrator, false);
  assert.equal(m.teksty['Typ_jednostki_wytw9'], 'Moduły PV TEST-310');
  assert.equal(m.teksty['Prod_int'], undefined);
  assert.equal(m.teksty['Typ_jednostki_wytw4'], undefined);
});

test('dwa falowniki wymagają integratora i jego karty', () => {
  const s = O.przyklad();
  s.integrator = { producent: '', typ: '' };
  assert.ok(bledy(s).includes('integrator.producent'));
  assert.ok(O.zalaczniki(s).some(z => z.id === 'integrator'));
});

test('terminy: 30 dni, certyfikat, SEP', () => {
  const s = O.przyklad();
  assert.deepEqual(uwagi(s), []);
  s.potw.ptpiree = false;
  assert.match(tekst(s, 'potw.ptpiree'), /LS260333GCC-0 dotyczy oprogramowania V1\.51/);
  const b = O.pustaBiblioteka();
  b.urzadzenia = [{ ...O.katalogBazowy.falownik[0], rodzaj: 'falownik', cert: { nr: 'STARY', wazny: '2026-12-31' } }];
  O.ustawKatalog(b);
  s.podpis.data = '2026-12-28';
  s.zgl.termin = '2027-01-26';
  assert.ok(bledy(s).includes('zgl.termin'));
  s.zgl.termin = '2027-01-27';
  assert.deepEqual(bledy(s), []);
  assert.match(tekst(s, 'potw.ptpiree'), /wygasa 31\.12\.2026/);
  s.podpis.data = '2027-01-02';
  s.zgl.termin = '2027-03-01';
  assert.match(tekst(s, 'potw.ptpiree'), /stracił ważność/);
  s.instalator.wazneDo = '2026-01-01';
  assert.ok(bledy(s).includes('instalator.wazneDo'));
  O.ustawKatalog(O.pustaBiblioteka());
});

test('brak pełnomocnictwa firmowego i moc ponad przyłączeniową to uwagi, nie błędy', () => {
  const s = O.przyklad();
  s.kontakt.nazwa = 'Ktoś Inny';
  s.siec.moc = '12';
  assert.ok(uwagi(s).includes('kontakt.nazwa'));
  assert.ok(uwagi(s).includes('lacznie'));
  assert.deepEqual(bledy(s), []);
});

test('pusta sprawa zgłasza braki', () => {
  const b = bledy(O.nowaSprawa(), {});
  for (const p of ['klient.nazwa', 'siec.ppe', 'urzadzenia', 'zgl.dotyczy', 'zgl.termin']) assert.ok(b.includes(p), p);
});

test('adres: wieś bez ulicy, miasto z ulicą, miejscowość = poczta', () => {
  const k = O.nowaSprawa().klient, a = x => O.adresKlienta({ ...k, kod: '00-001', ...x });
  assert.equal(a({ poczta: 'Łąkowo', miejscowosc: 'Gęśle', nr: '7A' }), '00-001 Łąkowo, Gęśle 7A');
  assert.equal(a({ miejscowosc: 'Łąkowo', ulica: 'Polna', nr: '7', lokal: '2' }), '00-001 Łąkowo, Polna 7/2');
  assert.equal(a({ miejscowosc: 'Łąkowo', nr: '7' }), '00-001 Łąkowo 7');
});

test('PDF: pola, wybory i skreślenia', async () => {
  const s = O.przyklad();
  const { bajty, zaDlugie } = await O.wypelnijPdf(s, szablon, font);
  if (process.env.ZAPISZ) fs.writeFileSync(process.env.ZAPISZ, bajty);
  assert.deepEqual(zaDlugie, []);
  const f = (await PDFDocument.load(bajty)).getForm(), t = n => f.getTextField(n).getText();
  assert.equal(t('Imie_Nazwisko_Nazwa'), 'Żaneta Źdźbło-Testowa');
  assert.equal(t('Łączna_moc'), '15.7');
  assert.equal(t('Nr_licznika_kod_ppe_inst'), s.siec.ppe);
  assert.equal(f.getRadioGroup('Group1').getSelected(), '3');
  assert.equal(f.getRadioGroup('Group479').getSelected(), 'Choice1');
  assert.ok(f.getCheckBox('Check Box23').isChecked());
  assert.ok(!f.getCheckBox('Check Box22').isChecked());
  const flaga = n => f.getTextField(n).acroField.getWidgets()[0].dict.get(PDFName.of('F')).asNumber();
  assert.deepEqual(['Text75', 'Text60', 'Text63', 'Text70', 'Text65'].map(flaga), [4, 6, 4, 6, 6]);
});

test('każdy magazyn dostaje własny Załącznik C', async () => {
  const s = O.przyklad(), m = s.urzadzenia[2];
  m.ile = '2';
  s.urzadzenia.push({ ...m, ile: '1', opis: 'Magazyn INNY', moc: '2,9', zalC: { ...m.zalC, typ: 'INNY', mocL: '2,9', mocZ: '2,9', liczba: '1' } });
  assert.deepEqual(bledy(s), []);
  assert.equal(O.oblicz(s).mag, 14.5);
  const mp = O.mapa(s);
  assert.deepEqual([mp.teksty.Text9, mp.teksty.Text10, mp.dodatkoweC.length, mp.dodatkoweC[1].Text9, mp.dodatkoweC[1].Typ_zasob], ['1', '3', 2, '3', 'INNY']);
  const { bajty } = await O.wypelnijPdf(s, szablon, font), d = await PDFDocument.load(bajty);
  if (process.env.ZAPISZ_C) fs.writeFileSync(process.env.ZAPISZ_C, bajty);
  assert.equal(d.getPageCount(), 13);
  assert.equal(d.getForm().getTextField('Text10').getText(), '3');
  s.urzadzenia[5].zalC.spraw = '';
  assert.ok(bledy(s).includes('urzadzenia.5.zalC.spraw'));
  s.urzadzenia = s.urzadzenia.filter(u => u.rodzaj !== 'magazyn');
  assert.equal(O.mapa(s).teksty.Text9, undefined);
  assert.equal((await PDFDocument.load((await O.wypelnijPdf(s, szablon, font)).bajty)).getPageCount(), 11);
});

test('zbyt długi tekst jest zgłaszany', async () => {
  const s = O.przyklad();
  s.klient.nazwa = 'Bardzo Długa Nazwa '.repeat(20);
  assert.ok((await O.wypelnijPdf(s, szablon, font)).zaDlugie.includes('Imie_Nazwisko_Nazwa'));
});

test('scalanie skanów i ZIP', async () => {
  const a = await PDFDocument.create();
  a.addPage(); a.addPage();
  const b = await a.save(), r = await O.scalPdf([{ nazwa: 'a.pdf', bajty: b }, { nazwa: 'b.pdf', bajty: b }]);
  assert.equal((await PDFDocument.load(r)).getPageCount(), 4);
  await assert.rejects(O.scalPdf([{ nazwa: 'x.txt', bajty: new Uint8Array([1, 2, 3, 4]) }]), /x\.txt.*nieobsługiwany/);
  await assert.rejects(O.scalPdf([{ nazwa: 'form.pdf', bajty: szablon }]), /edytowalny formularz/);
  const kat = fs.mkdtempSync(path.join(os.tmpdir(), 'osd-'));
  try {
    fs.writeFileSync(path.join(kat, 't.zip'), O.zip([{ nazwa: '01_a.pdf', bajty: b }, { nazwa: '02_b.pdf', bajty: r }]));
    execFileSync('C:\\Windows\\System32\\tar.exe', ['-xf', 't.zip'], { cwd: kat });
    assert.deepEqual(new Uint8Array(fs.readFileSync(path.join(kat, '02_b.pdf'))), new Uint8Array(r));
  } finally { fs.rmSync(kat, { recursive: true }); }
});
