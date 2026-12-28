// Tworzy pusty szablon z częściowo wypełnionego formularza Energi.
// Użycie: node narzedzia/przygotuj-szablon.cjs "<ścieżka do PDF>"
const fs = require('fs'), path = require('path');
const { PDFDocument, PDFName, PDFNumber, PDFRef, PDFTextField, PDFCheckBox, PDFRadioGroup, StandardFonts } = require('pdf-lib');
(async () => {
  const src = process.argv[2];
  if (!src) throw new Error('Podaj ścieżkę do formularza PDF');
  const doc = await PDFDocument.load(fs.readFileSync(src), { updateMetadata: false });
  const form = doc.getForm();
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  let n = 0;
  for (const f of form.getFields()) {
    const widgets = f.acroField.getWidgets();
    if (f instanceof PDFTextField) {
      if (/^Text(\d+)(\.|$)/.test(f.getName()) && !/^Text(9|10)$/.test(f.getName())) {
        widgets.forEach(w => w.dict.set(PDFName.of('F'), PDFNumber.of(6))); // kreska ukryta
        continue;
      }
      // Stare strumienie wyglądu zawierają wpisany tekst, więc usuwamy je z pliku.
      for (const w of widgets) {
        const ap = w.dict.lookup(PDFName.of('AP'));
        const ref = ap && ap.get(PDFName.of('N'));
        if (ref instanceof PDFRef) doc.context.delete(ref);
        w.dict.delete(PDFName.of('AP'));
      }
      f.setText('');
      f.acroField.dict.delete(PDFName.of('DV'));
      f.updateAppearances(helv);
      n++;
    } else if (f instanceof PDFCheckBox) f.uncheck();
    else if (f instanceof PDFRadioGroup) f.clear();
  }
  doc.setAuthor(''); doc.setTitle('Zgłoszenie mikroinstalacji Energa-Operator, wersja od 15.07.2026');
  const out = path.join(__dirname, '..', 'szablon', 'energa-2026-07-15.pdf');
  fs.writeFileSync(out, await doc.save({ updateFieldAppearances: false }));
  console.log('Wyczyszczono pól:', n, '->', out);
})().catch(e => { console.error(e); process.exit(1); });
