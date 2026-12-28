// Przejście przez aplikację w zainstalowanym Chrome/Edge, tylko fikcyjne dane.
// node testy/przegladarka.cjs <katalog na zrzuty i pobrane pliki>
const { chromium } = require('playwright-core'), path = require('path'), fs = require('fs'), assert = require('node:assert/strict');
const { pathToFileURL } = require('url'), { PDFDocument } = require('pdf-lib');
const out = process.argv[2], html = path.join(__dirname, '../dist/Zgloszenia-OSD.html');
(async () => {
  // Kopia bez profilu firmy, żeby test nie dotykał prawdziwych danych
  const kat = path.join(out, 'app'); fs.mkdirSync(kat, { recursive: true });
  const kopia = path.join(kat, 'app.html'); fs.copyFileSync(html, kopia);
  fs.writeFileSync(path.join(kat, 'profil-firmy.js'), 'globalThis.PROFIL_FIRMY=' + JSON.stringify({ pelnomocnicy: ['Anna Przykładowa'], kontakt: { nazwa: 'Anna Przykładowa', email: 'biuro@example.com', tel: '500100200' }, instalator: { firma: 'Firma Testowa', nazwa: 'Jan Próbny', id: '1234563218', nr: '1', kod: '00-001', miejscowosc: 'Testowo', tel: '500100200', email: 'biuro@example.com', dozor: 'D1/0', eksploatacja: 'E1/0', wazneDo: '2031-01-01' } }));
  const b = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
  const p = await b.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const bledy = [], siec = [];
  p.on('pageerror', e => bledy.push(e.message)); p.on('console', m => m.type() === 'error' && bledy.push(m.text()));
  p.on('request', r => /^https?:/.test(r.url()) && siec.push(r.url()));
  await p.goto(pathToFileURL(kopia).href);
  const zrzut = n => p.screenshot({ path: path.join(out, n + '.png') });
  const wpisz = (k, v) => p.fill(`[data-p="${k}"]`, v), krok = n => p.click(`[data-krok="${n}"]`);
  const pobierz = async sel => { const [d] = await Promise.all([p.waitForEvent('download'), p.click(sel)]); const f = path.join(out, d.suggestedFilename()); await d.saveAs(f); return f; };

  // 1. Ręczne wpisanie od zera, z błędem w PPE
  await wpisz('klient.nazwa', 'Łucja Testowa-Żak'); await wpisz('klient.id', '90010112349'); await wpisz('klient.kod', '00-001'); await wpisz('klient.poczta', 'Łąkowo');
  await wpisz('klient.miejscowosc', 'Gęśle Małe'); await wpisz('klient.nr', '7A'); await wpisz('klient.email', 'lucja@example.com'); await wpisz('klient.tel', '500 000 000');
  await wpisz('siec.ppe', '590243800000000013'); await wpisz('siec.moc', '16,5'); await p.waitForTimeout(300);
  assert.match(await p.locator('label:has([data-p="siec.ppe"]) .kom').innerText(), /błędną cyfrę kontrolną/);
  assert.match(await p.locator('#adres-wynik').innerText(), /^00-001 Łąkowo, Gęśle Małe 7A$/);
  await zrzut('1_klient');
  await wpisz('siec.ppe', '590243800000000012'); await wpisz('klient.id', '');
  for (const x of ['dane', 'osd', 'podpis']) await p.check(`[data-p="potw.${x}"]`);
  await krok(2);
  const rzad = n => p.locator('.urzadzenie').nth(n);
  await p.click('[data-dodaj=modul]'); await rzad(0).locator('select').nth(2).selectOption('SUN480'); await p.fill('[data-p="urzadzenia.0.ile"]', '9');
  await p.click('[data-dodaj=falownik]'); await rzad(1).locator('select').nth(2).selectOption('P3-5.0-SH');
  await p.click('[data-dodaj=magazyn]'); await rzad(2).locator('select').nth(2).selectOption('ECS2900-H4');
  assert.match(await p.locator('#b-suma').innerText(), /10,12/); // 4,32 + 5,8
  assert.ok(await p.locator('#sekcja-integrator').isHidden());
  await p.click('[data-dodaj=istniejaca]');
  await p.fill('[data-p="urzadzenia.3.opis"]', 'Moduły TEST-310'); await p.fill('[data-p="urzadzenia.3.moc"]', '0,31'); await p.fill('[data-p="urzadzenia.3.ile"]', '18');
  await p.fill('[data-p="urzadzenia.4.opis"]', 'Falownik TEST 5.0'); await p.fill('[data-p="urzadzenia.4.moc"]', '5');
  assert.match(await p.locator('#b-suma').innerText(), /15,70/);
  await p.click('#wstaw-integrator');
  assert.equal(await p.inputValue('[data-p="zalC.typFal"]'), 'hybrydowy'); assert.equal(await p.inputValue('[data-p="zalC.lad"]'), '11,52');
  await p.locator('#formularz').evaluate(e => (e.scrollTop = 0)); await zrzut('2_urzadzenia');
  await p.locator('.bilans').scrollIntoViewIfNeeded(); await p.locator('#formularz').evaluate(e => (e.scrollTop = e.scrollHeight)); await zrzut('2_urzadzenia_dol');
  await krok(3); await zrzut('3_zgloszenie');
  await krok(4); await zrzut('4_kontrola_braki');
  assert.match(await p.locator('#pobierz-pdf').innerText(), /szkic/);
  await p.click('#lista-kontroli .blad button >> nth=0'); assert.ok(await p.locator('[data-panel="3"]').isVisible());
  await p.check('#dotyczy input[value="Check Box23"]');
  await wpisz('zgl.termin', new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10)); await p.selectOption('[data-p="podpis.forma"]', 'k');
  await krok(4); assert.equal(await p.locator('#lista-kontroli .blad').count(), 0, await p.locator('#lista-kontroli').innerText());

  // 2. PDF, załączniki, ZIP
  const pdf = await pobierz('#pobierz-pdf'), form = (await PDFDocument.load(fs.readFileSync(pdf))).getForm();
  assert.equal(form.getTextField('Imie_Nazwisko_Nazwa').getText(), 'Łucja Testowa-Żak'); assert.equal(form.getTextField('Łączna_moc').getText(), '15.7');
  const d = await PDFDocument.create(); d.addPage(); const skan = path.join(out, 'skan.pdf'); fs.writeFileSync(skan, await d.save());
  const ile = await p.locator('#zalaczniki li').count(); assert.equal(ile, 5);
  for (let i = 0; i < ile; i++) { await p.locator('#zalaczniki li').nth(i).locator('input[type=file]').setInputFiles(skan); await p.waitForFunction(n => document.querySelectorAll('#zalaczniki .jest').length === n, i + 1); }
  await p.locator('#formularz').evaluate(e => (e.scrollTop = e.scrollHeight)); await zrzut('4_komplet');
  const zip = await pobierz('#pobierz-zip'); assert.match(path.basename(zip), /^Energa_Lucja_Testowa_Zak\.zip$/); assert.ok(fs.statSync(zip).size > 1000);

  // 3. Zapis i odczyt: PESEL nie trafia do pliku
  await krok(1); await wpisz('klient.id', '90010112349'); await p.waitForTimeout(250);
  const sprawa = await pobierz('#zapisz'); assert.ok(!fs.readFileSync(sprawa, 'utf8').includes('90010112349'));
  await p.click('#nowa'); assert.equal(await p.inputValue('[data-p="klient.nazwa"]'), '');
  await p.setInputFiles('#plik-sprawy', sprawa); await p.waitForFunction(() => document.querySelector('[data-p="klient.nazwa"]').value !== '');
  await krok(2); assert.equal(await p.locator('.urzadzenie').count(), 5); assert.match(await p.locator('#b-suma').innerText(), /15,70/);
  await p.setInputFiles('#plik-sprawy', { name: 'zly.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') }); await p.waitForSelector('.pasek.zly');

  // 4. Pytanie o niezapisane zmiany, podgląd, przykład, wąskie okno
  await krok(1); await wpisz('klient.nr', '8'); await p.click('#nowa'); assert.ok(await p.locator('#pytanie').isVisible()); await p.click('#pytanie [value=nie]'); assert.equal(await p.inputValue('[data-p="klient.nr"]'), '8');
  await p.click('#przyklad'); await p.click('#pytanie [value=tak]'); await p.click('[data-widok=pdf]'); await p.waitForFunction(() => document.querySelector('#ramka-pdf').src.startsWith('blob:'));
  await krok(4); assert.match(await p.locator('#lista-kontroli').innerText(), /Brak błędów i uwag/);
  await p.setViewportSize({ width: 420, height: 900 }); await krok(2);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'poziome przewijanie'); await p.locator('.praca').scrollIntoViewIfNeeded(); await zrzut('5_waskie');
  assert.deepEqual(siec, []); assert.deepEqual(bledy, []);
  await b.close(); console.log('OK: przejście w przeglądarce, zero połączeń sieciowych');
})().catch(e => { console.error(e); process.exit(1); });
