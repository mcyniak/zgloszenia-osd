// Tworzy dist/profil-firmy.js z danych firmy wpisanych w częściowo wypełnionym formularzu.
// Użycie: node narzedzia/utworz-profil.cjs "<formularz.pdf>" <data ważności SEP rrrr-mm-dd>
const fs = require('fs'), path = require('path'), { PDFDocument } = require('pdf-lib');
(async () => {
  const [src, wazneDo] = process.argv.slice(2);
  const f = (await PDFDocument.load(fs.readFileSync(src))).getForm(), t = n => (f.getTextField(n).getText() || '').trim();
  const profil = {
    pelnomocnicy: [t('Imie_nazwisko_up')],
    kontakt: { nazwa: t('Imie_nazwisko_up'), email: t('Adres_e-mail_up'), tel: t('Nr_telefonu_up') },
    instalator: {
      firma: t('Nazwa firmy inst'), nazwa: t('Imie_nazwisko_inst'), id: t('PESEL_NIP_inst'), ulica: t('Ulica_inst'), nr: t('Nr_d_inst'), lokal: t('Nr_l_inst'),
      kod: t('Kod_p1_inst') + '-' + t('Kod_p2_inst'), miejscowosc: t('Miasto_inst'), gmina: t('Gmina_inst'), tel: t('Nr_tel_inst'), email: t('Adres e-mail_ins'),
      certOze: t('nr_certyfikatu'), dozor: t('nr_upr_doz'), eksploatacja: t('nr_upr_eksp'), budowlane: t('nr_upr_bud'), wazneDo: wazneDo || '',
    },
  };
  const out = path.join(__dirname, '../dist/profil-firmy.js');
  if (fs.existsSync(out)) throw new Error('Plik już istnieje, usuń go, jeśli ma powstać od nowa: ' + out);
  fs.writeFileSync(out, '// Stałe dane firmy podstawiane w każdej nowej sprawie. Nie publikować.\n// pelnomocnicy: osoby z pełnomocnictwem firmowym do Energi.\nglobalThis.PROFIL_FIRMY = ' + JSON.stringify(profil, null, 2) + ';\n');
  console.log('Zapisano', out);
})().catch(e => { console.error(e.message); process.exit(1); });
