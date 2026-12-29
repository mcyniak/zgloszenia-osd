// Odczyt skanu w zainstalowanym Chrome/Edge na zmyślonym druku z pismem z czcionki. Wymaga dist/odczyt.js.
// node testy/odczyt-przegladarka.cjs <katalog na zrzuty>
const { chromium } = require('playwright-core'), path = require('path'), fs = require('fs'), assert = require('node:assert/strict'), { pathToFileURL } = require('url'), { PDFDocument } = require('pdf-lib');
const out = process.argv[2], html = path.join(__dirname, '../dist/Zgloszenia-OSD.html');
const { DANE, kartka } = require('./kartka.cjs');

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } }), siec = [], bledy = [];
    p.on('request', r => /^https?:/.test(r.url()) && siec.push(r.url())); p.on('pageerror', e => bledy.push(e.message));
    await p.goto(pathToFileURL(html).href);
    const zapisz = (n, d) => { const f = path.join(out, n); fs.writeFileSync(f, d); return f; };
    const prosta = Buffer.from(await kartka(p, DANE, 1.3), 'base64'), odwrocona = Buffer.from(await kartka(p, DANE, 180), 'base64'), obca = zapisz('obca.jpg', Buffer.from(await kartka(p, DANE, 0, true), 'base64'));
    const doc = await PDFDocument.create(), img = await doc.embedJpg(odwrocona); doc.addPage(); doc.addPage([595, 842]).drawImage(img, { x: 0, y: 0, width: 595, height: 842 }); // druk na drugiej stronie i do góry nogami
    const jpg = zapisz('prosta.jpg', prosta), pdf = zapisz('odwrocona.pdf', await doc.save());
    const otworz = async f => { const [c] = await Promise.all([p.waitForEvent('filechooser'), p.click('#otworz-skan')]); await c.setFiles(f); };
    const pole = k => p.locator(`#formularz [data-p="${k}"]`).inputValue();
    await p.click('#nowa'); await p.click('dialog button:has-text("Pracuj bez zapisywania")');
    assert.ok(await p.locator('#czytaj-skan').isHidden());

    for (const f of [jpg, pdf]) {
      await otworz(f);
      const t0 = Date.now();
      await p.waitForSelector('.okno-odczytu, .pasek.zly', { timeout: 300000 }); // odczyt rusza sam po rozpoznaniu druku
      assert.equal(await p.locator('.pasek.zly').count(), 0, await p.locator('#pasek').innerText());
      const w = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.okno-odczytu [name]')].map(e => [e.name, e.value])));
      console.log(path.basename(f), Math.round((Date.now() - t0) / 1000) + ' s', JSON.stringify(w));
      assert.equal(w.ppe, DANE.ppe); assert.equal(w.licznik, DANE.licznik); assert.equal(w.falownik, DANE.falownik); assert.equal(w.magazyn, DANE.magazyn); assert.equal(w.ile, '12'); assert.equal(w.mocPV.replace(/0$/, ''), '6,2');
      assert.deepEqual([w['adres.kod'], w['adres.miejscowosc'], w['adres.poczta']], ['11-500', 'Kamionki', 'Giżycko']);
      if (f === jpg) { await p.screenshot({ path: path.join(out, 'okno.png') }); await p.locator('.okno-odczytu').evaluate(d => (d.scrollTop = 1e5)); await p.screenshot({ path: path.join(out, 'okno-dol.png') }); await p.click('text=Odrzuć odczyt'); assert.equal(await pole('klient.nazwa'), ''); await p.click('#czytaj-skan'); await p.click('text=Odrzuć odczyt'); }
    }
    await p.fill('.okno-odczytu [name=nazwa]', 'Łucja Poprawiona'); await p.click('text=Wstaw do sprawy'); await p.waitForFunction(() => /^Wstawiono/.test(document.querySelector('#pasek').textContent));
    assert.deepEqual([await pole('klient.nazwa'), await pole('siec.ppe'), await pole('klient.miejscowosc'), await pole('podpis.miejscowosc')], ['Łucja Poprawiona', DANE.ppe, 'Kamionki', 'Giżycko']);
    await p.screenshot({ path: path.join(out, 'po-wstawieniu.png') });
    assert.equal(await p.locator('.urzadzenie').count(), 5); assert.equal(await p.locator('.urzadzenie:visible').count(), 1); // pyta tylko o model nowych modułów
    assert.equal(await pole('integrator.typ'), 'Smart EMS');
    assert.equal(await pole('urzadzenia.3.moc'), '0,31'); assert.equal(await pole('urzadzenia.3.ile'), '20'); assert.equal(await pole('urzadzenia.4.moc'), '5'); assert.equal(await pole('urzadzenia.2.zalC.typFal'), 'hybrydowy');
    await p.screenshot({ path: path.join(out, 'urzadzenia.png') });

    await otworz(obca); await p.selectOption('.wrzucone select', 'skan'); await p.click('text=Dodaj do sprawy'); await p.click('#czytaj-skan:enabled'); await p.waitForSelector('.pasek.zly', { timeout: 300000 }); assert.match(await p.locator('#pasek').innerText(), /Nie rozpoznano druku/);
    assert.equal(await pole('klient.nazwa'), 'Łucja Poprawiona');
    assert.deepEqual(siec, [], 'połączenia sieciowe'); assert.deepEqual(bledy, []);

    // Bez pliku z modelami aplikacja działa dalej i mówi, czego brakuje
    const kat = path.join(out, 'bez'); fs.mkdirSync(kat, { recursive: true }); fs.copyFileSync(html, path.join(kat, 'app.html'));
    await p.goto('about:blank'); await p.goto(pathToFileURL(path.join(kat, 'app.html')).href); await p.click('#nowa'); await p.click('dialog button:has-text("Pracuj bez zapisywania")');
    await otworz(jpg); await p.selectOption('.wrzucone select', 'skan'); await p.click('text=Dodaj do sprawy'); await p.click('#czytaj-skan:enabled'); await p.waitForSelector('.pasek.zly'); assert.match(await p.locator('#pasek').innerText(), /Brakuje pliku „odczyt\.js”/);
    console.log('OK: odczyt skanu');
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });
