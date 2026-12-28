// Składa dist/odczyt.js: biblioteki, modele i listę kodów do odczytu skanów. Potrzebne tylko po zmianie modeli lub bibliotek.
// Wcześniej raz: python narzedzia/przygotuj-modele.py
const fs = require('fs'), path = require('path'), esbuild = require('esbuild');
const K = path.join(__dirname, '..'), b64 = p => fs.readFileSync(path.join(K, p), 'base64'), txt = p => fs.readFileSync(path.join(K, p), 'utf8');
const zloz = (globalName, contents) => esbuild.buildSync({
  stdin: { resolveDir: K, contents },
  bundle: true, minify: true, format: 'iife', globalName, target: 'chrome120', platform: 'browser', external: ['module', 'fs', 'url', 'path', 'worker_threads', 'node:*'],
  define: { 'import.meta.url': '"blob:odczyt"' }, write: false, logLevel: 'error',
}).outputFiles[0].text;
const pdf = zloz('OSD_PDF', `
  import * as robotnik from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
  import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
  export const wez = () => { globalThis.pdfjsWorker = robotnik; return pdfjs; };`); // bez osobnego wątku, bo plik działa z dysku
const dane = {
  ortJs: zloz('ort', `export * from './node_modules/onnxruntime-web/dist/ort.wasm.min.mjs';`),
  wasm: b64('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm'), wasmJs: txt('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs').replaceAll('import.meta.url', '"file:///odczyt.js"'),
  linie: b64('modele/linie.onnx'), druk: b64('modele/druk.onnx'), pismo: b64('modele/pismo.onnx'), znaki: JSON.parse(txt('modele/znaki.json')), kody: txt('modele/kody.txt').trim(),
};
const out = '/* Biblioteki: ONNX Runtime Web (MIT), PDF.js (Apache 2.0). Modele: PaddleOCR (Apache 2.0). Kody pocztowe: GeoNames (CC BY 4.0). */\n' +
  pdf + '\nglobalThis.OSD_ODCZYT=' + JSON.stringify(dane) + ';OSD_ODCZYT.pdfjs=OSD_PDF.wez;\n';
fs.mkdirSync(path.join(K, 'dist'), { recursive: true });
fs.writeFileSync(path.join(K, 'dist/odczyt.js'), out);
console.log('dist/odczyt.js', (out.length / 1e6).toFixed(1), 'MB');
