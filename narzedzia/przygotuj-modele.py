"""Pobiera modele OCR (PaddleOCR, licencja Apache 2.0) i zmniejsza je do odczytu polskich dokumentów.
Pobiera też listę kodów pocztowych z miejscowościami (GeoNames, licencja CC BY 4.0).

Uruchamia się raz: python narzedzia/przygotuj-modele.py   (wymaga: pip install onnx numpy)
Wynik trafia do modele/, poza repozytorium. Pobieranie to jedyny moment, w którym potrzebny jest internet.
"""
import collections, hashlib, json, pathlib, urllib.request, zipfile
import numpy as np, onnx
from onnx import TensorProto, helper, numpy_helper

KAT = pathlib.Path(__file__).resolve().parent.parent / 'modele'
ADRES = 'https://www.modelscope.cn/models/RapidAI/RapidOCR/resolve/v3.10.0/onnx/'
ZRODLA = {
    'linie': ('PP-OCRv5/det/ch_PP-OCRv5_det_mobile.onnx', '4d97c44a20d30a81aad087d6a396b08f786c4635742afc391f6621f5c6ae78ae'),
    'druk': ('PP-OCRv6/rec/PP-OCRv6_rec_small.onnx', '6f327246b50388f3c176ae304bd95767ea6dc0c9ae92153ef8cbe210b3c14884'),
    'pismo': ('PP-OCRv6/rec/PP-OCRv6_rec_medium.onnx', 'eef444829dbbe18d7fea59a3f6eb75647518d2b3a9568d27c92e42940204894b'),
}
ZNAKI = [chr(c) for c in range(33, 127)] + list('ąćęłńóśźżĄĆĘŁŃÓŚŹŻ') + [' ']


def pobierz(nazwa):
    sciezka, skrot = ZRODLA[nazwa]
    plik = KAT / 'zrodlo' / pathlib.Path(sciezka).name
    if not plik.exists():
        plik.parent.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(ADRES + sciezka, plik)
    if hashlib.sha256(plik.read_bytes()).hexdigest() != skrot:
        raise SystemExit(f'{plik.name}: zła suma kontrolna, usuń plik i spróbuj ponownie')
    return onnx.load(plik)


def przytnij_znaki(m):
    """Zostawia w ostatniej warstwie tylko potrzebne znaki (z 18 tysięcy)."""
    slownik = [''] + next(p.value for p in m.metadata_props if p.key == 'character').split('\n') + [' ']
    znaki = [z for z in ZNAKI if z in slownik]
    print('brak w modelu:', [z for z in ZNAKI if z not in slownik])
    idx = [0] + [slownik.index(z) for z in znaki[:-1]] + [len(slownik) - 1]
    mno = [n for n in m.graph.node if n.op_type == 'MatMul'][-1]
    dod = next(n for n in m.graph.node if mno.output[0] in n.input)
    wagi = {mno.input[1], *dod.input} & {i.name for i in m.graph.initializer}
    for i in m.graph.initializer:
        if i.name in wagi:
            a = numpy_helper.to_array(i)
            assert a.shape[-1] == len(slownik), a.shape
            i.CopyFrom(numpy_helper.from_array(a[..., idx].copy(), i.name))
    del m.graph.value_info[:]
    m.graph.output[0].type.tensor_type.shape.dim[-1].dim_value = len(idx)
    return znaki


def polowa(m):
    """Wagi w połowie dokładności na dysku; przy wczytaniu wracają do pełnej."""
    nowe, rzuty = [], []
    for i in m.graph.initializer:
        a = numpy_helper.to_array(i)
        if i.data_type == TensorProto.FLOAT and a.size > 256 and np.abs(a).max() < 65000:
            nowe.append(numpy_helper.from_array(a.astype(np.float16), i.name + '_16'))
            rzuty.append(helper.make_node('Cast', [i.name + '_16'], [i.name], to=TensorProto.FLOAT))
        else:
            nowe.append(i)
    wezly = rzuty + list(m.graph.node)
    del m.graph.initializer[:], m.graph.node[:]
    m.graph.initializer.extend(nowe)
    m.graph.node.extend(wezly)


for nazwa in ZRODLA:
    m = pobierz(nazwa)
    if nazwa != 'linie':
        (KAT / 'znaki.json').write_text(json.dumps(przytnij_znaki(m), ensure_ascii=False), 'utf-8')
    polowa(m)
    del m.metadata_props[:]
    onnx.checker.check_model(m)
    onnx.save(m, KAT / f'{nazwa}.onnx')
    print(nazwa, round((KAT / f'{nazwa}.onnx').stat().st_size / 1e6, 1), 'MB')

# Kody pocztowe: wiersz „kod|miejscowość|miejscowość…”
plik = KAT / 'zrodlo' / 'PL.zip'
if not plik.exists():
    z = urllib.request.Request('https://download.geonames.org/export/zip/PL.zip', headers={'User-Agent': 'Mozilla/5.0'})
    plik.write_bytes(urllib.request.urlopen(z).read())
kody = collections.defaultdict(set)
for w in zipfile.ZipFile(plik).read('PL.txt').decode('utf-8').splitlines():
    p = w.split('\t')
    kody[p[1]].add(p[2])
(KAT / 'kody.txt').write_text('\n'.join('|'.join([k, *sorted(n)]) for k, n in sorted(kody.items())), 'utf-8', newline='\n')
print('kody', len(kody))
