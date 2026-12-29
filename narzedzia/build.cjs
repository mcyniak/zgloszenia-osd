// Skleja aplikację w jeden plik HTML działający bez internetu i bez serwera.
const fs = require('fs'), path = require('path');
const K = path.join(__dirname, '..'), czytaj = (p, e = 'utf8') => fs.readFileSync(path.join(K, p), e);
const skrypt = t => '<script>' + t.replace(/<\/script/gi, '<\\/script') + '</script>';
const wstaw = (h, znacznik, tresc) => {
  if (h.split(znacznik).length !== 2) throw new Error('Znacznik ' + znacznik + ' musi wystąpić raz');
  return h.replace(znacznik, () => tresc);
};
let h = czytaj('src/index.html');
h = wstaw(h, '/*STYL*/', czytaj('src/styl.css'));
// Czcionka i logo z src/zasoby jako data:, żeby aplikacja nadal była jednym plikiem
const TYPY = { '.woff2': 'font/woff2', '.png': 'image/png' }, zasob = n => 'data:' + TYPY[path.extname(n)] + ';base64,' + czytaj('src/zasoby/' + n, 'base64');
h = h.replace(/zasoby\/([\w-]+\.(?:woff2|png))/g, (_, n) => zasob(n));
h = wstaw(h, '/*SZABLON*/', czytaj('szablon/energa-2026-07-15.pdf', 'base64'));
h = wstaw(h, '/*CZCIONKA*/', czytaj('node_modules/@expo-google-fonts/pt-sans-narrow/400Regular/PTSansNarrow_400Regular.ttf', 'base64'));
h = wstaw(h, '/*KODY*/', czytaj('modele/kody.txt').trim());
h = wstaw(h, '<!--SKRYPTY-->', [
  '<script src="profil-firmy.js"></script>',
  ...['node_modules/pdf-lib/dist/pdf-lib.min.js', 'node_modules/@pdf-lib/fontkit/dist/fontkit.umd.min.js', 'src/katalog.js', 'src/logika.js', 'src/odczyt.js', 'src/adresy.js', 'src/pdf.js', 'src/ocr.js', 'src/przyklad.js', 'src/folder.js', 'src/ui.js', 'src/odczyt-okno.js', 'src/pliki.js', 'src/biblioteka.js', 'src/app.js'].map(p => skrypt(czytaj(p).replace(/^\/\/# sourceMappingURL.*$/gm, ''))),
].join('\n'));
fs.mkdirSync(path.join(K, 'dist'), { recursive: true });
fs.writeFileSync(path.join(K, 'dist/Zgloszenia-OSD.html'), h);
console.log('dist/Zgloszenia-OSD.html', (h.length / 1e6).toFixed(1), 'MB');
