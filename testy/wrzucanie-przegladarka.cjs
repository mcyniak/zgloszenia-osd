// Wrzucanie wielu plików, zapamiętywanie kart i podpowiadanie adresu, w zainstalowanym Chrome/Edge na zmyślonych danych. Wymaga dist/odczyt.js.
// node testy/wrzucanie-przegladarka.cjs <katalog na zrzuty>   (nie w AppData: Chrome nie pozwala upuszczać stamtąd folderów)
const { chromium } = require('playwright-core'), path = require('path'), fs = require('fs'), http = require('http'), assert = require('node:assert/strict'), { pathToFileURL } = require('url'), { PDFDocument, StandardFonts } = require('pdf-lib');
const { DANE, kartka } = require('./kartka.cjs'), out = path.resolve(process.argv[2]), dist = path.join(__dirname, '../dist');
const PROFIL = { pelnomocnicy: ['Anna Testowa'], kontakt: { nazwa: 'Anna Testowa', email: 'biuro@example.com', tel: '500100200' }, instalator: { firma: 'Firma Testowa', nazwa: 'Jan Testowy', id: '1234563218', nr: '1', kod: '00-001', miejscowosc: 'Testowo', tel: '500100200', email: 'biuro@example.com', dozor: 'D1/0', eksploatacja: 'E1/0', wazneDo: '2031-01-01' } };
const karta = async tekst => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); tekst.split('\n').forEach((t, i) => (i ? d.getPage(0) : d.addPage()).drawText(t, { x: 40, y: 780 - i * 24, size: 14, font: f })); return d.save(); };

/* Prawdziwe upuszczenie plików albo folderu z dysku */
const upusc = async (p, sel, ...pliki) => {
  const c = await p.context().newCDPSession(p), b = await p.locator(sel).boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2, data = { items: [], files: pliki, dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await c.send('Input.dispatchDragEvent', { type, x, y, data });
};

(async () => {
  fs.rmSync(path.join(out, 'klient'), { recursive: true, force: true }); fs.mkdirSync(path.join(out, 'klient', 'karty'), { recursive: true });
  const b = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
  const serwer = http.createServer((q, r) => { const f = { '/app.html': 'Zgloszenia-OSD.html', '/odczyt.js': 'odczyt.js' }[q.url]; if (!f) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': (f.endsWith('js') ? 'text/javascript' : 'text/html') + '; charset=utf-8' }).end(f.endsWith('js') ? fs.readFileSync(path.join(dist, f)) : fs.readFileSync(path.join(dist, f), 'utf8').replace('blob: file:;', "blob: file: 'self';")); }).listen(0);
  try {
    const c = await b.newContext({ viewport: { width: 1440, height: 900 } }), p = await c.newPage(), bledy = [];
    p.on('pageerror', e => bledy.push(e.message));
    await c.addInitScript(x => { globalThis.PROFIL_FIRMY = x; globalThis.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Test', { create: true }); }, PROFIL);
    await p.goto(pathToFileURL(path.join(dist, 'Zgloszenia-OSD.html')).href);
    const zapisz = (n, d) => { const f = path.join(out, n); fs.writeFileSync(f, d); return f; }, druk = async (n, zmiany) => zapisz(n, Buffer.from(await kartka(p, { ...DANE, ...zmiany }, 0.5), 'base64'));
    const A = await druk('klient/skan0001.jpg', {}), B = await druk('skan0002.jpg', { nazwa: 'Marek Zmyślony', licznik: '20000002' });
    const pel = zapisz('klient/skan0003.pdf', await karta('PELNOMOCNICTWO\nJa, nizej podpisany\nPESEL/NIP\nNr dowodu osobistego\nniniejszym upowazniam firme:\nPodpis klienta ................................................'));
    zapisz('klient/karty/abc.pdf', await karta('P3-6.0-SH falownik hybrydowy, karta katalogowa\nInwerter trojfazowy, MPPT 2, certificate of conformity\nTestowy dokument bez prawdziwych danych'));
    const mag = zapisz('klient/karty/def.pdf', await karta('ECS2900-H3 magazyn energii, karta katalogowa\nLiFePO4, akumulator, zasobnik\nTestowy dokument bez prawdziwych danych')), dziwny = zapisz('klient/dziwny.pdf', await karta('Faktura za cos zupelnie innego, co nie ma zwiazku ze zgloszeniem\nTestowy dokument bez prawdziwych danych'));
    zapisz('klient/notatka.txt', 'nic');
    const pole = k => p.locator(`#formularz [data-p="${k}"]`), wiersze = () => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.wrzucone li')].map(l => [l.querySelector('button').textContent, l.querySelector('select').value])));

    // 1. Z dysku (file://): upuszczony cały folder rozpoznaje się i dzieli
    await p.click('#przyklad'); await upusc(p, '#strefa', path.join(out, 'klient'));
    await p.waitForSelector('.wrzucone', { timeout: 120000 });
    assert.deepEqual(await wiersze(), { 'skan0001.jpg': 'skan', 'skan0003.pdf': 'pelnKlient', 'abc.pdf': 'falownik', 'def.pdf': 'magazyn', 'dziwny.pdf': '' });
    await p.screenshot({ path: path.join(out, 'W1_okno.png') }); await p.click('dialog button:has-text("Anuluj")');
    console.log('OK: folder upuszczony z dysku');

    // 2. W folderze: wszystko naraz na liście spraw -> nowa sprawa, odczyt rusza sam, karty zostają w Bibliotece
    await p.goto('http://localhost:' + serwer.address().port + '/app.html'); await p.click('#wybierz-folder'); await p.waitForSelector('#lista-spraw:visible'); await p.screenshot({ path: path.join(out, 'W2_lista.png') });
    await upusc(p, '#wrzutnia', path.join(out, 'klient')); await p.waitForSelector('.wrzucone', { timeout: 120000 }); await p.click('dialog button:has-text("Dodaj do sprawy (4)")');
    await p.waitForSelector('.okno-odczytu', { timeout: 300000 }); await p.click('text=Wstaw do sprawy'); await p.waitForFunction(() => /^Wstawiono/.test(document.querySelector('#pasek').textContent), null, { timeout: 5000 });
    assert.deepEqual([await pole('klient.kod').inputValue(), await pole('klient.miejscowosc').inputValue(), await pole('klient.poczta').inputValue(), await pole('klient.nr').inputValue()], ['11-500', 'Kamionki', 'Giżycko', '7A']);
    await p.click('[data-krok="2"]'); assert.equal(await p.locator('.karta-info.jest').count(), 2, await p.locator('#urzadzenia').innerText());
    await p.screenshot({ path: path.join(out, 'W3_urzadzenia.png') });
    await p.click('[data-krok="4"]'); await p.waitForFunction(() => /Zapamiętano w Bibliotece/.test(document.querySelector('#pasek').textContent));
    const z = p.locator('#zalaczniki'); assert.match(await z.innerText(), /Dołącza się samo z Biblioteki: abc\.pdf/); assert.match(await z.innerText(), /Dołącza się samo z Biblioteki: def\.pdf/); assert.match(await z.innerText(), /skan0003\.pdf/);
    await p.screenshot({ path: path.join(out, 'W4_kontrola.png') });
    // drugi plik (certyfikat) dokłada się do tego samego urządzenia, a „Usuń” cofa zapamiętanie
    const wiersz = t => p.locator('#zalaczniki li', { hasText: t }), biblioteka = () => p.evaluate(async () => { const k = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Test')).getDirectoryHandle('Biblioteka'), pl = []; for await (const n of (await k.getDirectoryHandle('Pliki')).keys()) pl.push(n); return { b: JSON.parse(await (await (await k.getFileHandle('biblioteka.json')).getFile()).text()), pl: pl.sort() }; });
    const wybierz = async (loc, f) => { const [w] = await Promise.all([p.waitForEvent('filechooser'), loc.click()]); await w.setFiles(f); };
    await wybierz(wiersz('Falownik').getByText('Dodaj kolejny'), dziwny); await p.waitForFunction(() => /abc\.pdf, dziwny\.pdf/.test(document.querySelector('#zalaczniki').innerText));
    await wiersz('Magazyn').getByText('Usuń').click(); await p.waitForFunction(() => [...document.querySelectorAll('#zalaczniki li')].some(l => /Magazyn/.test(l.innerText) && /Brak pliku/.test(l.innerText)));
    let s = await biblioteka(); assert.deepEqual(s.pl, ['abc.pdf', 'dziwny.pdf']); assert.equal(s.b.karty['falownik:P3-6.0-SH'].length, 2); assert.ok(!s.b.karty['magazyn:ECS2900-H3']?.length);
    await wybierz(wiersz('Magazyn').getByText('Wybierz plik'), mag); await p.waitForFunction(() => /Biblioteki: def\.pdf/.test(document.querySelector('#zalaczniki').innerText));
    // moduły wpisane ręcznie trafiają do Biblioteki razem z kartą
    await p.click('[data-krok="2"]'); await pole('urzadzenia.0.opis').fill('Moduły PV Zmyślone 500'); await pole('urzadzenia.0.moc').fill('0,5'); await p.click('[data-krok="4"]');
    const kartaMod = zapisz('moduly.pdf', await karta('PV module TOPCon half-cell')); await wybierz(wiersz('Moduły PV').getByText('Wybierz plik'), kartaMod); await p.waitForFunction(() => /Biblioteki: moduly\.pdf/.test(document.querySelector('#zalaczniki').innerText));
    s = await biblioteka(); assert.equal(s.b.urzadzenia[0].moc, 0.5); assert.equal(s.b.karty['modul:Moduły PV Zmyślone 500'].length, 1);
    console.log('OK: karty zapamiętane');

    // 3. Skany dwóch klientów -> dwie sprawy, odczyt po kolei w tle
    await p.waitForFunction(() => /^Zapisano \d/.test(document.querySelector('#stan-zapisu').textContent)); await p.click('#powrot'); await p.waitForSelector('#tabela-spraw tr');
    await upusc(p, '#wrzutnia', A, B, pel); await p.waitForSelector('.wrzucone', { timeout: 120000 }); await p.screenshot({ path: path.join(out, 'W5_kilku.png') });
    await p.click('dialog button:has-text("Utwórz sprawy (2)")'); await p.waitForFunction(() => document.querySelectorAll('#tabela-spraw tr').length === 3); await p.screenshot({ path: path.join(out, 'W6_kolejka.png') });
    await p.waitForFunction(() => document.querySelectorAll('#tabela-spraw .znacznik.ok').length === 2, null, { timeout: 400000 }); await p.screenshot({ path: path.join(out, 'W7_gotowe.png') });
    await p.click('text=Bez nazwiska: skan0002.jpg'); await p.waitForSelector('.okno-odczytu'); assert.equal(await p.inputValue('.okno-odczytu [name=licznik]'), '20000002');
    await p.fill('.okno-odczytu [name=nazwa]', 'Marek Zmyślony'); await p.click('text=Wstaw do sprawy'); await p.click('[data-krok="4"]'); // karty falownika i magazynu już bez wybierania
    await p.waitForFunction(() => { const t = document.querySelector('#zalaczniki').innerText; return /Biblioteki: abc\.pdf, dziwny\.pdf/.test(t) && /Biblioteki: def\.pdf/.test(t); });
    await p.waitForFunction(() => /^Zapisano \d/.test(document.querySelector('#stan-zapisu').textContent)); await p.click('#powrot'); await p.waitForFunction(() => document.querySelectorAll('#tabela-spraw .znacznik.ok').length === 1);
    assert.match(await p.locator('#tabela-spraw').innerText(), /Marek Zmyślony/);
    console.log('OK: skany kilku klientów');

    // 4. Adres wpisywany ręcznie
    await p.click('#nowa'); await p.waitForSelector('#ekran-sprawa:visible'); await pole('klient.kod').pressSequentially('11500'); assert.equal(await pole('klient.kod').inputValue(), '11-500'); assert.match(await pole('klient.miejscowosc').getAttribute('placeholder'), /wybierz z listy/);
    await pole('klient.miejscowosc').focus(); assert.ok(await p.evaluate(() => [...document.querySelectorAll('#podp-miejsca option')].some(o => o.value === 'Kamionki')));
    await pole('klient.kod').fill('');
    const jeden = await p.evaluate(() => { const l = document.querySelector('#dane-kody').textContent.trim().split('\n').map(w => w.split('|')).find(w => w.length === 2); return l; });
    await pole('klient.kod').pressSequentially(jeden[0].replace('-', '')); assert.equal(await pole('klient.miejscowosc').inputValue(), jeden[1]);
    await pole('klient.kod').fill(''); await pole('klient.miejscowosc').fill('Kamionki'); await pole('klient.kod').focus(); assert.ok(await p.evaluate(() => [...document.querySelectorAll('#podp-kody option')].some(o => o.value === '11-500')));
    await pole('klient.kod').fill('11-500'); await pole('klient.nr').fill('7'); await pole('lok.taki').uncheck(); assert.deepEqual([await pole('lok.miejscowosc').inputValue(), await pole('lok.kod').inputValue(), await pole('lok.nr').inputValue()], ['Kamionki', '11-500', '7']);
    await p.screenshot({ path: path.join(out, 'W8_adres.png') });
    assert.deepEqual(bledy, []); console.log('OK: adres');
  } finally { await b.close(); serwer.close(); }
})().catch(e => { console.error(e); process.exit(1); });
