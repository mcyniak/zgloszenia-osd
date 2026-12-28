// Kopiuje gotową aplikację do folderu roboczego. Nie dotyka spraw ani biblioteki.
// Użycie: npm run build, potem node narzedzia/wydaj.cjs "<folder roboczy>"
const fs = require('fs'), path = require('path');
const cel = process.argv[2];
if (!cel) { console.error('Podaj folder roboczy'); process.exit(1); }
const app = path.join(cel, 'Aplikacja'), dist = path.join(__dirname, '../dist');
fs.mkdirSync(app, { recursive: true });
fs.copyFileSync(path.join(dist, 'Zgloszenia-OSD.html'), path.join(app, 'Zgloszenia-OSD.html'));
const odczyt = path.join(dist, 'odczyt.js'); // modele do odczytu skanów, ok. 70 MB
if (fs.existsSync(odczyt)) fs.copyFileSync(odczyt, path.join(app, 'odczyt.js')); else console.warn('Brak dist/odczyt.js, odczyt skanów nie będzie działał');
const profil = path.join(app, 'profil-firmy.js');
if (!fs.existsSync(profil) && fs.existsSync(path.join(dist, 'profil-firmy.js'))) fs.copyFileSync(path.join(dist, 'profil-firmy.js'), profil);
console.log('Zaktualizowano', app);
