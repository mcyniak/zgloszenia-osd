// Przejście przez aplikację w zainstalowanym Chrome/Edge, tylko fikcyjne dane.
// node testy/przegladarka.cjs <katalog na zrzuty i pobrane pliki>
const { chromium } = require('playwright-core'), path = require('path'), fs = require('fs'), http = require('http'), assert = require('node:assert/strict');
const { pathToFileURL } = require('url'), { PDFDocument } = require('pdf-lib');
const out = process.argv[2], html = path.join(__dirname, '../dist/Zgloszenia-OSD.html'), modele = path.join(__dirname, '../dist/odczyt.js');
const PROFIL = { pelnomocnicy: ['Anna Przykładowa'], kontakt: { nazwa: 'Anna Przykładowa', email: 'biuro@example.com', tel: '500100200' }, instalator: { firma: 'Firma Testowa', nazwa: 'Jan Próbny', id: '1234563218', nr: '1', kod: '00-001', miejscowosc: 'Testowo', tel: '500100200', email: 'biuro@example.com', dozor: 'D1/0', eksploatacja: 'E1/0', wazneDo: '2031-01-01' } };
const zaDni = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

const pomocnicy = p => {
  const pole = k => p.locator(`#formularz [data-p="${k}"]`);
  const wpisz = (k, v) => pole(k).fill(v), wszystko = async () => { await p.waitForSelector('#ekran-sprawa:visible'); if (await p.locator('#recznie').isVisible()) await p.click('#recznie'); else if (await p.locator('#pokaz-wszystko[aria-expanded=false]').isVisible()) await p.click('#pokaz-wszystko'); }, rzad = n => p.locator('.urzadzenie').nth(n);
  const pliki = async (klik, ...l) => { const [c] = await Promise.all([p.waitForEvent('filechooser'), klik()]); await c.setFiles(l); };
  return {
    pole, wpisz, wszystko, rzad, pliki,
    zrzut: n => p.screenshot({ path: path.join(out, n + '.png') }),
    pobierz: async sel => { const [d] = await Promise.all([p.waitForEvent('download'), p.click(sel)]); const f = path.join(out, d.suggestedFilename()); await d.saveAs(f); return f; },
    klient: async nazwa => {
      await wszystko();
      await wpisz('klient.nazwa', nazwa); await wpisz('klient.kod', '00-001'); await wpisz('klient.poczta', 'Łąkowo'); await wpisz('klient.miejscowosc', 'Gęśle Małe'); await wpisz('klient.nr', '7A');
      await wpisz('klient.email', 'lucja@example.com'); await wpisz('klient.tel', '500 000 000'); await wpisz('siec.ppe', '590243800000000012'); await wpisz('siec.moc', '16,5');
      for (const x of ['dane', 'osd', 'podpis']) await pole('potw.' + x).check();
    },
    urzadzenia: async () => {
      await p.click('[data-dodaj=modul]'); await rzad(0).locator('select').nth(2).selectOption('SUN480'); await wpisz('urzadzenia.0.ile', '9');
      await p.click('[data-dodaj=falownik]'); await rzad(1).locator('select').nth(2).selectOption('P3-5.0-SH');
      await p.click('[data-dodaj=magazyn]'); await rzad(2).locator('select').nth(2).selectOption('ECS2900-H4');
      assert.match(await p.locator('#b-suma').innerText(), /10,12/);
      assert.ok(await p.locator('#sekcja-integrator').isHidden());
      await p.click('[data-dodaj=istniejaca]');
      await wpisz('urzadzenia.3.opis', 'Moduły TEST-310'); await wpisz('urzadzenia.3.moc', '0,31'); await wpisz('urzadzenia.3.ile', '18');
      await wpisz('urzadzenia.4.opis', 'Falownik TEST 5.0'); await wpisz('urzadzenia.4.moc', '5');
      assert.match(await p.locator('#b-suma').innerText(), /15,70/);
      await p.selectOption('#wybor-integratora', 'Kensol Smart EMS');
      assert.equal(await pole('integrator.typ').inputValue(), 'Smart EMS'); assert.equal(await pole('urzadzenia.2.zalC.typFal').inputValue(), 'hybrydowy'); assert.equal(await pole('urzadzenia.2.zalC.lad').inputValue(), '11,52');
    },
    zgloszenie: async () => { await p.check('#dotyczy input[value="Check Box23"]'); await wpisz('zgl.termin', zaDni(60)); await pole('podpis.forma').selectOption('k'); },
  };
};
const sledz = p => {
  const bledy = [], siec = [];
  p.on('pageerror', e => bledy.push(e.message));
  p.on('console', m => m.type() === 'error' && !/profil-firmy\.js|favicon/.test(m.text() + m.location().url) && bledy.push(m.text()));
  p.on('request', r => /^https?:/.test(r.url()) && !/^http:\/\/localhost:\d+\/(app\.html|odczyt\.js|profil-firmy\.js|favicon\.ico)$/.test(r.url()) && siec.push(r.url()));
  return () => { assert.deepEqual(siec, [], 'połączenia sieciowe'); assert.deepEqual(bledy, [], 'błędy strony'); };
};

/* A. Plik otwarty z dysku, bez folderu */
const bezFolderu = async (b, skan) => {
  const kat = path.join(out, 'app'); fs.mkdirSync(kat, { recursive: true });
  const kopia = path.join(kat, 'app.html'); fs.copyFileSync(html, kopia); fs.writeFileSync(path.join(kat, 'profil-firmy.js'), 'globalThis.PROFIL_FIRMY=' + JSON.stringify(PROFIL));
  const p = await b.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }), koniec = sledz(p), h = pomocnicy(p);
  await p.goto(pathToFileURL(kopia).href);
  await p.waitForSelector('#wybierz-folder:visible'); await h.zrzut('A1_start');
  await p.click('#nowa'); await p.click('dialog button:has-text("Pracuj bez zapisywania")'); await h.klient('Łucja Testowa-Żak');
  await h.wpisz('siec.ppe', '590243800000000013'); await h.pole('siec.moc').focus(); await p.waitForTimeout(300);
  assert.match(await p.locator('label:has([data-p="siec.ppe"]) .kom').innerText(), /błędną cyfrę kontrolną/);
  assert.equal(await p.locator('#adres-wynik').innerText(), '00-001 Łąkowo, Gęśle Małe 7A');
  await h.wpisz('siec.ppe', '590243800000000012');
  await h.urzadzenia();
  assert.match(await p.locator('#drukuj').innerText(), /^Drukuj szkic/);
  // Widok braków: tylko pola, o które trzeba zapytać; wypełnione nie znikają spod ręki
  await p.click('#pokaz-wszystko'); await h.zrzut('A2_braki');
  assert.ok(await h.pole('klient.nazwa').isHidden()); assert.ok(await h.pole('siec.ppe').isHidden()); assert.ok(await h.pole('zgl.termin').isVisible()); assert.ok(await p.locator('#dotyczy').isVisible());
  assert.match(await p.locator('#wpisane').innerText(), /Łucja Testowa-Żak[\s\S]*15,70 kW/); assert.match(await p.locator('#przyjeto').innerText(), /trójfazowa pod adresem klienta/);
  await h.zgloszenie(); assert.ok(await h.pole('zgl.termin').isVisible());
  assert.match(await p.locator('#drukuj').innerText(), /^Drukuj formularz$/i, await p.locator('#dane').innerText()); assert.ok(await p.locator('#etap-2.zrobione').isVisible());
  const form = (await PDFDocument.load(fs.readFileSync(await h.pobierz('#pobierz-pdf')))).getForm();
  assert.equal(form.getTextField('Imie_Nazwisko_Nazwa').getText(), 'Łucja Testowa-Żak'); assert.equal(form.getTextField('Łączna_moc').getText(), '15.7');
  const ile = await p.locator('#zalaczniki li').count(); assert.equal(ile, 5);
  for (let i = 0; i < ile; i++) { await h.pliki(() => p.locator('#zalaczniki li').nth(i).locator('button').first().click(), skan); await p.waitForFunction(n => document.querySelectorAll('#zalaczniki .jest').length === n, i + 1); }
  assert.match(path.basename(await h.pobierz('#pobierz-zip')), /^Energa_Lucja_Testowa_Zak\.zip$/);
  await h.wszystko(); await h.wpisz('klient.id', '90010112349');
  const sprawa = await h.pobierz('#zapisz'); assert.ok(!fs.readFileSync(sprawa, 'utf8').includes('90010112349'));
  await h.wpisz('klient.nr', '8'); await p.click('#powrot'); await p.click('dialog button:has-text("Anuluj")'); assert.equal(await h.pole('klient.nr').inputValue(), '8');
  await p.click('#powrot'); await p.click('dialog button:has-text("Porzuć")');
  await p.setInputFiles('#plik-sprawy', { name: 'zly.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') }); await p.waitForSelector('.pasek.zly');
  await p.setInputFiles('#plik-sprawy', sprawa); await p.waitForSelector('#ekran-sprawa:visible'); assert.equal(await h.pole('klient.nr').inputValue(), '7A');
  assert.equal(await p.locator('.urzadzenie').count(), 5);
  await p.click('#powrot'); await p.click('#przyklad'); assert.equal(await p.locator('#etap-2 .etap-stan').innerText(), 'gotowe'); assert.equal(await p.locator('#dane .pole:visible').count(), 0);
  // Druk: podgląd dostaje kopię z poleceniem druku; późniejsza zmiana danych wymaga nowego wydruku
  await p.click('#drukuj'); await p.waitForFunction(() => /Do podpisu/.test(document.querySelector('#status-sprawy').textContent)); assert.ok(await p.locator('#etap-3.zrobione').isVisible()); assert.ok(await p.locator('#ramka-pdf').isVisible());
  await h.wszystko(); await h.wpisz('klient.nr', '8'); assert.match(await p.locator('#po-wydruku').innerText(), /zmieniły się po wydruku/); await h.wpisz('klient.nr', '7A'); assert.equal(await p.locator('#po-wydruku').innerText(), '');
  koniec(); await p.close();
};

/* B. Praca w folderze. Prawdziwego okna wyboru nie da się obsłużyć w teście, więc zastępuje je folder w pamięci przeglądarki o tym samym interfejsie. */
const wFolderze = async (b, skan, skan2) => {
  const serwer = http.createServer((q, r) => (q.url === '/app.html' ? r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(fs.readFileSync(html, 'utf8')) : q.url === '/odczyt.js' ? r.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' }).end(fs.readFileSync(modele)) : r.writeHead(404).end())).listen(0);
  const c = await b.newContext({ viewport: { width: 1440, height: 900 } }), url = 'http://localhost:' + serwer.address().port + '/app.html';
  await c.addInitScript(x => { globalThis.PROFIL_FIRMY = x; globalThis.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Zgloszenia testowe', { create: true }); const q = FileSystemHandle.prototype.queryPermission; FileSystemHandle.prototype.queryPermission = function (o) { return sessionStorage.getItem('pytaj') ? Promise.resolve('prompt') : q.call(this, o); }; }, PROFIL);
  const p = await c.newPage(), koniec = sledz(p), h = pomocnicy(p);
  await p.goto(url); await p.click('#nowa'); await p.click('dialog button:has-text("Wybierz folder")'); await p.waitForSelector('#ekran-sprawa:visible'); // pytanie o folder przed pierwszą sprawą
  await p.click('#powrot'); await p.waitForSelector('#lista-spraw:visible');
  const drzewo = () => p.evaluate(async () => { const l = [], idz = async (k, s) => { for await (const [n, x] of k.entries()) x.kind === 'directory' ? await idz(x, s + n + '/') : l.push(s + n); }; await idz(await (await navigator.storage.getDirectory()).getDirectoryHandle('Zgloszenia testowe'), ''); return l.sort(); });
  const jsonSprawy = obcyTel => p.evaluate(async tel => { // z numerem: udaje zapis z innego komputera
    const s = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Zgloszenia testowe')).getDirectoryHandle('Sprawy');
    for await (const k of s.values()) { const u = await k.getFileHandle('sprawa.json'), d = JSON.parse(await (await u.getFile()).text()); if (tel) { d.rewizja += 5; d.klient.tel = tel; const w = await u.createWritable(); await w.write(JSON.stringify(d)); await w.close(); } return d; }
  }, obcyTel);

  // Biblioteka: stałe dokumenty, wspólna karta, nowa osoba, własne urządzenie
  await p.click('[data-ekran=biblioteka]');
  const blok = t => p.locator('.blok', { has: p.locator('h2', { hasText: t }) });
  await h.pliki(() => blok('Osoby zgłaszające').getByText('Dodaj plik').click(), skan); await blok('Osoby zgłaszające').locator('.plik').waitFor();
  await h.pliki(() => blok('Instalatorzy').getByText('Dodaj plik').click(), skan); await blok('Instalatorzy').locator('.plik').waitFor();
  for (const [g, m] of [['Falowniki', 7], ['Magazyny energii', 6], ['Moduły PV', 6], ['Integratory', 1]]) {
    const przed = await p.locator('.tabela .plik').count();
    await p.getByLabel('Zaznacz wszystkie: ' + g).check(); await h.pliki(() => p.click('text=Dodaj kartę do zaznaczonych'), skan);
    await p.waitForFunction(n => document.querySelectorAll('.tabela .plik').length === n, przed + m);
  }
  await blok('Osoby zgłaszające').getByText('Dodaj osobę').click(); await p.click('dialog button:has-text("Zapisz")'); assert.match(await p.locator('dialog .kom').innerText(), /Uzupełnij/);
  await p.fill('dialog [name=nazwa]', 'Nowa Osoba'); await p.click('dialog button:has-text("Zapisz")'); await p.waitForSelector('text=bez pełnomocnictwa');
  await p.locator('tr.grupa', { hasText: 'Falowniki' }).getByText('Dodaj').click();
  await p.fill('dialog [name=model]', 'TEST-8'); await p.fill('dialog [name=opis]', 'Falownik TEST-8'); await p.fill('dialog [name=moc]', 'osiem'); await p.click('dialog button:has-text("Zapisz")'); assert.match(await p.locator('dialog .kom').innerText(), /liczba/);
  await p.fill('dialog [name=moc]', '8,2'); await p.click('dialog button:has-text("Zapisz")'); await p.waitForSelector('td:text-is("TEST-8")');
  for (const m of ['P3-5.0-SH', 'P3-6.0-SH']) await p.getByLabel('Zaznacz ' + m, { exact: true }).check();
  await p.click('text=Zmień certyfikat (2)'); await p.fill('dialog [name=nr]', 'TEST-CERT'); await p.fill('dialog [name=wazny]', zaDni(900)); await h.zrzut('B1_okno'); await p.click('dialog button:has-text("Zapisz")');
  await p.waitForFunction(x => document.querySelector('#ekran-biblioteka .tabela').textContent.split(x).length === 3, zaDni(900).split('-').reverse().join('.'));
  await h.zrzut('B1_biblioteka');

  // Sprawa zapisuje się sama
  await p.click('#nowa'); await h.pliki(() => p.click('#otworz-skan'), skan2); await p.selectOption('.wrzucone select', 'skan'); await p.click('text=Dodaj do sprawy'); await p.waitForSelector('#ramka-skan:visible');
  await h.klient('Łucja Testowa-Żak'); await h.urzadzenia(); await h.zgloszenie();
  await p.waitForFunction(() => /^Zapisano \d/.test(document.querySelector('#stan-zapisu').textContent));
  await p.click('#pokaz-wszystko'); await h.zrzut('B2_kontrola');
  assert.equal(await p.locator('#zalaczniki-same .jest').count(), 6, await p.locator('#zalaczniki').innerText()); // wszystko poza zgłoszeniem i pełnomocnictwem klienta
  assert.match(await p.locator('#etap-1 .etap-stan').innerText(), /brakuje pełnomocnictwa/);
  await p.click('#pobierz-pdf'); await p.waitForFunction(() => /Status: do podpisu/.test(document.querySelector('#pasek').textContent));
  for (const m of ['#zalaczniki', '#pliki-klienta']) { await h.pliki(() => p.locator(m + ' li').last().locator('button').first().click(), skan); await p.waitForFunction(m => document.querySelector(m + ' li:last-child .jest'), m); }
  await p.click('#pobierz-zip'); await p.waitForFunction(() => /Status: do wysłania/.test(document.querySelector('#pasek').textContent), null, { timeout: 15000 });
  const d1 = await drzewo();
  assert.deepEqual(d1.filter(x => x.includes('Do wyslania')).map(x => x.split('/').pop()), ['01_skan_zgloszenie_pelnomocnictwa_SEP.pdf', '02_falownik_karta_certyfikat.pdf', '03_magazyn_karta.pdf', '04_moduly_karta.pdf', '05_integrator_karta.pdf']);
  assert.ok(d1.some(x => /Lucja_Testowa_Zak_\w+\/Zgloszenie_Energa_/.test(x)), d1.join('\n'));
  assert.equal((await jsonSprawy()).klient.nazwa, 'Łucja Testowa-Żak');
  assert.equal(await p.evaluate(async () => JSON.parse(await (await (await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Zgloszenia testowe')).getDirectoryHandle('Biblioteka')).getFileHandle('biblioteka.json')).getFile()).text()).zglaszajacy[0].forma), 'k'); // forma oświadczenia zapamiętana dla osoby
  await p.click('#wyslane'); assert.ok(await p.locator('#etap-4.zrobione').isVisible()); assert.equal(await h.pole('obieg.wyslano').inputValue(), await p.evaluate(() => OSD.dzis())); await h.wpisz('obieg.numer', 'TEST/1'); await h.zrzut('B3_przebieg');

  // Lista, ponowne uruchomienie, odczyt
  await p.click('#powrot'); await p.waitForSelector('#tabela-spraw tr'); await h.zrzut('B4_lista');
  assert.match(await p.locator('#tabela-spraw').innerText(), /Łucja[\s\S]*Wysłane[\s\S]*30 dni mija[\s\S]*15,70/);
  await p.fill('#szukaj', 'nie ma'); assert.equal(await p.locator('#tabela-spraw tr').count(), 0); await p.fill('#szukaj', 'test/1'); assert.equal(await p.locator('#tabela-spraw tr').count(), 1);
  await p.reload(); await p.waitForSelector('#tabela-spraw tr'); await p.click('.odnosnik'); await p.waitForSelector('#ekran-sprawa:visible');
  assert.equal(await h.pole('klient.nazwa').inputValue(), 'Łucja Testowa-Żak'); await p.waitForSelector('#ramka-skan:visible'); assert.equal(await p.locator('.zalaczniki .jest').count(), 9); assert.ok(await h.pole('obieg.numer').isVisible());

  // Zmiana na innym komputerze: raz zostawiamy swoją wersję, raz wczytujemy tamtą
  await jsonSprawy('111111111'); await h.wszystko(); await h.wpisz('klient.nr', '9');
  await p.click('dialog button:has-text("Zostaw moją")'); await p.waitForFunction(() => /^Zapisano \d/.test(document.querySelector('#stan-zapisu').textContent));
  let d = await jsonSprawy(); assert.deepEqual([d.klient.nr, d.klient.tel], ['9', '500 000 000']); assert.ok(!('id' in d.klient && d.klient.id));
  await jsonSprawy('222222222'); await h.wszystko(); await h.wpisz('klient.nr', '10');
  await p.click('dialog button:has-text("Wczytaj tamtą")'); await p.waitForFunction(() => document.querySelector('[data-p="klient.tel"]').value === '222222222'); assert.equal(await h.pole('klient.nr').inputValue(), '9');

  // Sprawa zapisana pierwszą wersją aplikacji (jeden wspólny Załącznik C) otwiera się poprawnie
  await p.evaluate(async () => { const s = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Zgloszenia testowe')).getDirectoryHandle('Sprawy'); for await (const k of s.values()) { const u = await k.getFileHandle('sprawa.json'), d = JSON.parse(await (await u.getFile()).text()); d.zalC = { ...d.urzadzenia[2].zalC, spraw: '96' }; for (const x of d.urzadzenia) delete x.zalC; const w = await u.createWritable(); await w.write(JSON.stringify(d)); await w.close(); } });
  await p.click('#powrot'); await p.click('.odnosnik'); await p.waitForFunction(() => document.querySelector('[data-p="urzadzenia.2.zalC.spraw"]')?.value === '96');

  // Druga sprawa nie miesza się z pierwszą; przykład nic nie zapisuje; uszkodzony plik nie psuje listy
  await p.click('#nowa'); await p.waitForFunction(() => document.querySelector('[data-p="klient.nazwa"]').value === ''); assert.ok(await p.locator('#pusto').isVisible());
  await h.wszystko(); await h.wpisz('klient.nazwa', 'Druga Testowa'); await p.click('#powrot'); await p.waitForFunction(() => document.querySelectorAll('#tabela-spraw tr').length === 2);
  await p.click('#przyklad'); await h.wszystko(); await h.wpisz('klient.nr', '99'); await p.waitForTimeout(1300); await p.click('#powrot'); await p.waitForTimeout(500); assert.equal(await p.locator('#tabela-spraw tr').count(), 2);
  await p.evaluate(async () => { const s = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Zgloszenia testowe')).getDirectoryHandle('Sprawy'), u = await (await s.getDirectoryHandle('zepsuta', { create: true })).getFileHandle('sprawa.json', { create: true }), w = await u.createWritable(); await w.write('{"x"'); await w.close(); });
  await p.click('#odswiez-liste'); await p.waitForSelector('text=nie da się odczytać');

  // Zapamiętany folder usunięto: jasny komunikat, a sprawa nie otwiera się bez możliwości zapisu
  const usunFolder = () => p.evaluate(async () => (await navigator.storage.getDirectory()).removeEntry('Zgloszenia testowe', { recursive: true }));
  await p.evaluate(() => sessionStorage.setItem('pytaj', '1')); await p.reload(); await p.waitForSelector('#polacz-folder:visible'); await usunFolder();
  await p.click('#nowa'); await p.click('dialog button:has-text("Otwórz")'); await p.waitForSelector('.pasek.zly');
  assert.match(await p.locator('#pasek').innerText(), /już nie ma/); assert.ok(await p.locator('#ekran-sprawa').isHidden()); assert.ok(await p.locator('#polacz-folder').isHidden());
  await p.click('#wybierz-folder'); await p.waitForSelector('#lista-spraw:visible'); await usunFolder(); await p.evaluate(() => sessionStorage.removeItem('pytaj')); await p.reload(); await p.waitForSelector('#wybierz-folder:visible'); assert.ok(await p.locator('#polacz-folder').isHidden());
  await p.click('#wybierz-folder'); await p.waitForSelector('#lista-spraw:visible');

  // Wąskie okno
  await p.setViewportSize({ width: 420, height: 900 });
  for (const e of ['sprawy', 'biblioteka', 'pomoc']) { await p.click(`[data-ekran=${e}]`); await p.waitForTimeout(300); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'poziome przewijanie: ' + e); }
  await p.click('#nowa'); await h.wszystko(); await p.click('[data-dodaj=magazyn]'); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'poziome przewijanie: sprawa'); await h.zrzut('B5_waskie');
  koniec(); await c.close(); serwer.close();
};

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const d = await PDFDocument.create(); d.addPage(); const skan = path.join(out, 'skan.pdf'); fs.writeFileSync(skan, await d.save()); d.addPage(); const skan2 = path.join(out, 'skan2.pdf'); fs.writeFileSync(skan2, await d.save());
  const b = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
  try { await bezFolderu(b, skan); console.log('OK: bez folderu'); await wFolderze(b, skan, skan2); console.log('OK: w folderze'); } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });
