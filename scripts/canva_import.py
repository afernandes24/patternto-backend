#!/usr/bin/env python3
"""Import okładki z Canvy (eksport SVG całej okładki: tył + grzbiet + przód) do edytora PatternTo.

Z pliku wyciąga osobne elementy:
  - kolor tła,
  - wzór (warstwa z wieloma kształtami w jednym kolorze) -> PNG na całą okładkę do assets/wzory,
    kolor i przezroczystość zapisane w projekcie,
  - grafiki (obrazki) -> PNG z przezroczystym tłem do assets/okladki (bez duplikatów, po treści),
  - napisy z przodu (nazwa kraju) -> element „title” z kolorem i rozmiarem,
  - napis na grzbiecie i logo z tyłu są pomijane (edytor dodaje je sam).

Pozycje z przodu są liczone względem środka widocznego przodu, więc nie zależą od grubości grzbietu.

Użycie: python3 scripts/canva_import.py okladka.svg --kraj TR --nazwa "Brzoskwinia" --out /tmp/import
Wynik: <out>/projekt.json (projekt okładki) oraz pliki w assets/okladki i assets/wzory.
"""
import argparse, hashlib, io, json, os, re, subprocess, sys
import xml.etree.ElementTree as ET
import numpy as np
from PIL import Image

SVG = 'http://www.w3.org/2000/svg'
ET.register_namespace('', SVG)
ET.register_namespace('xlink', 'http://www.w3.org/1999/xlink')
PT = 25.4 / 72                      # 1 pt (jednostka Canvy w SVG) w mm
CANVA_WRAP = 12                     # zawinięcie w plikach z Canvy (mm) – po przeskalowaniu do Gelato ok. 20 mm
CANVA_SPINE = 6                     # grzbiet w plikach z Canvy (mm) – do sprawdzenia
# Geometria okładki w edytorze przy 30 stronach (zgodnie z editor.js)
ED_W, ED_H, ED_WRAP, ED_SP = 478, 326, 20, 6
ED_BACK = (ED_W - ED_SP) / 2
ED_FRONT_CX = ED_BACK + ED_SP + (ED_BACK - ED_WRAP) / 2
TITLE_FONT, TITLE_CAP = 'display', 1760 / 2048   # Anton („Nagłówkowa”); wys. wielkich liter / rozmiar czcionki
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def tag(e):
    return e.tag.split('}')[-1]


def load(path):
    t = ET.parse(path)
    r = t.getroot()
    vb = [float(v) for v in r.get('viewBox').split()]
    return t, r, vb


def content_groups(r):
    """Elementy treści w kolejności rysowania (Canva: <g clip> > <g transform> > <g clip> > ...)."""
    top = [c for c in r if tag(c) not in ('defs', 'metadata')]
    node = top[-1]
    while True:
        kids = [c for c in node if tag(c) != 'defs']
        if len(kids) == 1:
            node = kids[0]
        elif len(kids) == 2 and tag(kids[0]) == 'path':   # białe tło strony + treść
            node = kids[1]
        else:
            return node


def render(path, keep_idx, px, crop=None):
    """Renderuje tylko wybrane elementy treści. Zwraca obraz RGBA całej okładki (px szerokości)."""
    t, r, vb = load(path)
    top = [c for c in r if tag(c) not in ('defs', 'metadata')][0]
    first = list(top)[0]
    if tag(first) == 'path':           # białe tło strony
        top.remove(first)
    node = content_groups(r)
    for i, k in enumerate(list(node)):
        if i not in keep_idx:
            node.remove(k)
    if crop:
        x0, y0, w, h = crop
        r.set('viewBox', f'{x0} {y0} {w} {h}')
        r.set('width', str(px)); r.set('height', str(round(px * h / w)))
    else:
        r.set('width', str(px)); r.set('height', str(round(px * vb[3] / vb[2])))
    r.set('preserveAspectRatio', 'none')
    png = subprocess.run(['rsvg-convert', '-u'], input=ET.tostring(r), capture_output=True, check=True).stdout
    return Image.open(io.BytesIO(png)).convert('RGBA')


def bbox(im, vbw):
    a = np.array(im)[..., 3] > 8
    ys, xs = np.where(a)
    if not len(xs):
        return None
    k = vbw / im.width
    return xs.min() * k, ys.min() * k, (xs.max() + 1) * k, (ys.max() + 1) * k


def classify(path, r, vb):
    """Rodzaj każdego elementu: tło, wzór (kształty lub obrazek na całą okładkę), grafika, litery napisu, logo."""
    node = content_groups(r)
    masks = {m.get('id'): m for m in r.iter(f'{{{SVG}}}mask')}
    W, H = vb[2] * PT, vb[3] * PT
    out = []
    for i, e in enumerate(node):
        fills = [x.get('fill') for x in e.iter() if x.get('fill')]
        has_img = any(tag(x) == 'image' for x in e.iter())
        mask_id = next((re.search(r'#([^)]+)', x.get('mask')).group(1) for x in e.iter() if x.get('mask')), None)
        opacity = 1.0
        if mask_id and mask_id in masks:
            rect = next((x for x in masks[mask_id].iter() if tag(x) == 'rect' and x.get('fill-opacity')), None)
            if rect is not None:
                opacity = float(rect.get('fill-opacity'))
            if any(tag(x) == 'image' for x in masks[mask_id].iter()):
                has_img = True
        paths = sum(1 for x in e.iter() if tag(x) == 'path')
        it = {'i': i, 'fill': fills[0] if fills else None, 'fills': set(fills), 'opacity': opacity}
        if i == 0 and len(set(fills)) == 1 and paths == 1 and not has_img:
            it['kind'] = 'bg'; out.append(it); continue
        b = bbox(render(path, {i}, 700), vb[2])
        if not b:
            continue
        x0, y0, x1, y1 = [v * PT for v in b]
        it['box'] = (x0, y0, x1, y1)
        big = (x1 - x0) > 0.4 * W or (y1 - y0) > 0.85 * H
        if has_img:
            it['kind'] = 'pattern-img' if big else 'image'
        elif e.get('fill') is not None and tag(e) == 'g':
            it['kind'] = 'glyph'                       # litera napisu (Canva: <g fill> z przesunięciem)
        elif x1 < W / 2 - 8 and y1 < 95 and (x1 - x0) < 60:
            it['kind'] = 'logo'                        # logo z tyłu – edytor dodaje własne
        else:
            it['kind'] = 'pattern'                     # kształty wzoru (także pocięte na kawałki)
        out.append(it)
    # Napis zamieniony w Canvie na jeden kształt: inny kolor niż wzór, z przodu, niewysoki -> to napis, nie wzór
    from collections import Counter
    # kolor wzoru = najczęstszy kolor kształtów, które leżą też na tyle okładki (wzór pokrywa całą okładkę)
    cnt = Counter(it['fill'] for it in out if it['kind'] == 'pattern' and it['box'][0] < W / 2 - 10)
    if not cnt:
        # Wzór to obrazek (albo go nie ma): kształty wektorowe tylko z przodu to rysunek
        for it in out:
            if it['kind'] == 'pattern' and it['box'][0] > W / 2 + 3 and (it['box'][2] - it['box'][0]) < 0.45 * W:
                it['kind'] = 'glyph'
        cnt = Counter(it['fill'] for it in out if it['kind'] == 'pattern')
    if cnt:
        main_fill = cnt.most_common(1)[0][0]
        back = [it for it in out if it['kind'] == 'pattern' and it['box'][0] < W / 2 - 10]
        main_op = Counter(it['opacity'] for it in back).most_common(1)[0][0] if back else None
        # Kształty narysowane PO pierwszym napisie/grafice z przodu leżą nad nimi – to rysunek, nie wzór
        first_front = min([it['i'] for it in out if it['kind'] in ('image', 'glyph') and it['box'][0] > W / 2 + 3] or [10 ** 6])
        for it in out:
            if it['kind'] == 'pattern' and it['i'] > first_front and it['box'][0] > W / 2 + 3 and (it['box'][2] - it['box'][0]) < 0.45 * W:
                it['kind'] = 'glyph'
        for it in out:
            if it['kind'] == 'pattern' and (it['fill'] != main_fill or (main_op is not None and abs(it['opacity'] - main_op) > 0.01)):
                x0, y0, x1, y1 = it['box']
                if x0 > W / 2 + 3 and (x1 - x0) < 0.45 * W:
                    it['kind'] = 'glyph'
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('svg')
    ap.add_argument('--kraj', required=True)
    ap.add_argument('--nazwa', default='')
    ap.add_argument('--slug', default=None)
    ap.add_argument('--podpis', default='', help='tekst drugiego napisu pod nazwą kraju (np. HUNGARORING)')
    ap.add_argument('--miasto', default='', help='nazwa miejsca po angielsku (np. Seville)')
    ap.add_argument('--miasto-pl', default='', help='nazwa miejsca po polsku (np. Sewilla)')
    ap.add_argument('--okazja', default='', help='okładka okolicznościowa (kraj ZZ): kategoria, np. dziecko; napis = --miasto, dwa wiersze to jeden napis')
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    slug = a.slug or re.sub(r'[^a-z0-9]+', '-', os.path.splitext(os.path.basename(a.svg))[0].lower()).strip('-')
    os.makedirs(a.out, exist_ok=True)
    t, r, vb = load(a.svg)
    W, H = vb[2], vb[3]
    Wmm, Hmm = W * PT, H * PT
    items = classify(a.svg, r, vb)
    spine_c = Wmm / 2
    front_cx = ((spine_c + CANVA_SPINE / 2) + (Wmm - CANVA_WRAP)) / 2
    front_cy = Hmm / 2

    # Pliki z Canvy są mniejsze niż szablon Gelato (np. 458 × 310 zamiast 478 × 326 mm) – Gelato rozciąga je do
    # swojego rozmiaru, więc skalujemy tak samo (wg wysokości), względem środka przodu.
    S = ED_H / Hmm

    def to_editor(x, y):
        return round((x - front_cx) * S + ED_FRONT_CX, 1), round((y - front_cy) * S + ED_H / 2, 1)

    cover = {'bg': '#FFFFFF', 'pattern': None, 'patternSize': 40, 'patternOpacity': 100, 'patternColor': None, 'patternZoom': 100,
             'spine': {'color': None, 'font': TITLE_FONT, 'pos': 'center'}, 'elements': []}
    report = []
    uid = iter(range(1, 999))

    for it in items:
        if it['kind'] == 'bg':
            cover['bg'] = it['fill'].upper()
    # Wzór: wszystkie warstwy wzoru razem, na całą okładkę.
    # Kształty w jednym kolorze -> maska (kolor i widoczność w projekcie, klient może zmienić kolor);
    # obrazek albo kilka kolorów -> obrazek w oryginalnych kolorach.
    pat = [it for it in items if it['kind'] in ('pattern', 'pattern-img')]
    if pat:
        im = render(a.svg, {it['i'] for it in pat}, 4000)
        colors = set().union(*[it['fills'] for it in pat])
        one_color = all(it['kind'] == 'pattern' for it in pat) and len(colors) == 1
        if one_color:
            op = pat[0]['opacity']
            al = np.clip(np.array(im)[..., 3].astype(float) / max(op, 0.01), 0, 255).astype(np.uint8)
            out_im = Image.fromarray(np.dstack([np.full_like(al, 255), al]), 'LA')
        else:
            out_im = im
        buf = io.BytesIO(); out_im.save(buf, 'PNG')
        h = hashlib.sha1(np.array(out_im.resize((200, round(200 * out_im.height / out_im.width)))).tobytes()).hexdigest()[:10]
        name = f'c-{h}.png'
        dest = os.path.join(REPO, 'assets', 'wzory', name)
        if not os.path.exists(dest):
            open(dest, 'wb').write(buf.getvalue())
        if one_color:
            cover.update(pattern=name, patternColor=list(colors)[0].upper(), patternOpacity=round(pat[0]['opacity'] * 100))
            report.append(f'wzór: {name}, kolor {list(colors)[0]}, widoczność {round(pat[0]["opacity"] * 100)}%')
        else:
            cover.update(pattern=name, patternColor=None, patternOpacity=100)
            report.append(f'wzór: {name} (oryginalne kolory)')
    # Grafiki
    for it in items:
        if it['kind'] != 'image':
            continue
        full = render(a.svg, {it['i']}, 1600)
        b = bbox(full, W)
        if not b:
            continue
        x0, y0, x1, y1 = b
        wmm, hmm = (x1 - x0) * PT * S, (y1 - y0) * PT * S
        px = max(800, round(wmm / 25.4 * 330))      # 220 dpi z zapasem na powiększenie o 50%
        full_px = min(9000, round(px * W / (x1 - x0)))
        big = render(a.svg, {it['i']}, full_px)
        k = big.width / W
        g = big.crop((int(x0 * k), int(y0 * k), int(np.ceil(x1 * k)), int(np.ceil(y1 * k))))
        if np.array(g)[..., 3].max() == 0:
            report.append('UWAGA: pusta grafika, pominięta'); continue
        buf = io.BytesIO(); g.save(buf, 'PNG')
        h = hashlib.sha1(np.array(g.resize((64, round(64 * g.height / g.width)))).tobytes()).hexdigest()[:10]
        name = f'g-{h}.png'
        dest = os.path.join(REPO, 'assets', 'okladki', name)
        if not os.path.exists(dest):
            open(dest, 'wb').write(buf.getvalue())
        ex, ey = to_editor(x0 * PT, y0 * PT)
        cover['elements'].append({'id': f'g{next(uid)}', 'rot': 0, 'type': 'sticker', 'lib': 'okladki', 'src': name, 'x': ex, 'y': ey, 'w': round(wmm, 1), 'h': round(hmm, 1)})
        report.append(f'grafika: {name} ({wmm:.0f} × {hmm:.0f} mm)')
    # Napisy z przodu: kształty w jednym kolorze, w całości na przodzie, pogrupowane w linie
    shapes = [it for it in items if it['kind'] == 'glyph']
    lines = []
    spine_y = []
    front = []
    for it in shapes:
        x0, y0, x1, y1 = it['box']
        if abs((x0 + x1) / 2 - spine_c) < CANVA_SPINE:   # napis na grzbiecie: zapamiętaj tylko położenie
            spine_y.append((y0 + y1) / 2 / Hmm)
            continue
        if x0 < spine_c + CANVA_SPINE:          # tył – pomijamy
            continue
        front.append(it)
        for ln in lines:
            if ln['fill'] == it['fill'] and abs(ln['y1'] - y1) < 3 and abs(ln['y0'] - y0) < 15:
                ln.update(x0=min(ln['x0'], x0), x1=max(ln['x1'], x1), y0=min(ln['y0'], y0))
                ln['items'].append(it)
                break
        else:
            lines.append({'fill': it['fill'], 'x0': x0, 'y0': y0, 'x1': x1, 'y1': y1, 'items': [it]})
    # Wiersz napisu = kilka liter w jednej linii; nazwa = najwyżej położony taki wiersz z dużymi literami.
    # Pozostałe kształty z przodu (np. narty narysowane wektorowo) to grafika.
    text_lines = [l for l in lines if len(l['items']) >= 2 or (l['x1'] - l['x0']) > 40]
    big = [l for l in text_lines if (l['y1'] - l['y0']) >= 15]
    used = []
    if big:
        title_ln = min(big, key=lambda l: l['y0'])
        chosen = [title_ln]
        below = sorted([l for l in text_lines if l is not title_ln and 0 <= l['y0'] - title_ln['y1'] < 20 and len(l['items']) >= 2 and (l['y1'] - l['y0']) <= 1.2 * (title_ln['y1'] - title_ln['y0'])], key=lambda l: l['y0'])
        if below:
            chosen.append(below[0])
    else:
        chosen = []
    for n, ln in enumerate(chosen):
        used += ln['items']
        cap = (ln['y1'] - ln['y0']) * S
        size = round(cap / TITLE_CAP, 1)
        hbox = round(size * 1.25, 1)
        cx = (ln['x0'] + ln['x1']) / 2
        ex, ey = to_editor(cx, (ln['y0'] + ln['y1']) / 2)
        w = round((ln['x1'] - ln['x0']) * S + 4, 1)
        el = {'id': f't{next(uid)}', 'rot': 0, 'x': round(ex - w / 2, 1), 'y': round(ey - hbox / 2, 1), 'w': w, 'h': hbox,
              'size': size, 'color': ln['fill'].upper(), 'align': 'center', 'font': TITLE_FONT}
        if n == 0:
            el['type'] = 'title'
            title_el = el
        elif not a.miasto and a.podpis:
            # Okładka kraju z dodatkowym podpisem (np. HUNGARORING) – zwykły tekst do edycji
            d = {'right': abs(ln['x1'] - title_ln['x1']), 'left': abs(ln['x0'] - title_ln['x0']),
                 'center': abs((ln['x0'] + ln['x1']) / 2 - (title_ln['x0'] + title_ln['x1']) / 2)}
            el.update(type='text', text=a.podpis, bold=False, upper=True, align=min(d, key=d.get), x=title_el['x'], w=title_el['w'])
        elif not a.miasto or a.okazja:
            # Okładka kraju: drugi wiersz to dalsza część nazwy (np. AND HERZEGOVINA) – nazwa w edytorze łamie się sama
            title_el['multiline'] = True
            bottom = to_editor(0, ln['y1'])[1]
            title_el['h'] = round(max(title_el['h'], bottom - title_el['y'] + 2), 1)
            report.append(f'nazwa w dwóch wierszach (drugi wiersz {cap:.1f} mm)')
            continue
        else:
            # Drugi napis pod nazwą miasta = nazwa kraju (np. SPAIN pod SEVILLE); wyrównanie jak w projekcie
            el.update(type='text', text='', bold=False, role='country')
            tl = title_ln
            d = {'right': abs(ln['x1'] - tl['x1']), 'left': abs(ln['x0'] - tl['x0']),
                 'center': abs((ln['x0'] + ln['x1']) / 2 - (tl['x0'] + tl['x1']) / 2)}
            el.update(align=min(d, key=d.get), x=title_el['x'], w=title_el['w'])
        cover['elements'].append(el)
        report.append(f'{["nazwa", "podpis (kraj)"][min(n, 1)]}: kolor {ln["fill"]}, wysokość liter {cap:.1f} mm' + (f', wyrównanie {el["align"]}' if n else ''))
    # Grafika wektorowa z przodu (wszystko, co nie jest napisem) -> jedna grafika PNG
    rest = [it for it in front if it not in used]
    if rest:
        boxes = [it['box'] for it in rest]
        x0, y0 = min(b[0] for b in boxes) / PT, min(b[1] for b in boxes) / PT
        x1, y1 = max(b[2] for b in boxes) / PT, max(b[3] for b in boxes) / PT
        wmm, hmm = (x1 - x0) * PT * S, (y1 - y0) * PT * S
        if wmm > 8 and hmm > 8:
            px = max(800, round(wmm / 25.4 * 300))
            big_im = render(a.svg, {it['i'] for it in rest}, min(9000, round(px * W / (x1 - x0))))
            k = big_im.width / W
            g = big_im.crop((int(x0 * k), int(y0 * k), int(np.ceil(x1 * k)), int(np.ceil(y1 * k))))
            buf = io.BytesIO(); g.save(buf, 'PNG')
            h = hashlib.sha1(np.array(g.resize((64, max(1, round(64 * g.height / g.width))))).tobytes()).hexdigest()[:10]
            name = f'g-{h}.png'
            dest = os.path.join(REPO, 'assets', 'okladki', name)
            if not os.path.exists(dest):
                open(dest, 'wb').write(buf.getvalue())
            ex, ey = to_editor(x0 * PT, y0 * PT)
            cover['elements'].insert(0, {'id': f'g{next(uid)}', 'rot': 0, 'type': 'sticker', 'lib': 'okladki', 'src': name, 'x': ex, 'y': ey, 'w': round(wmm, 1), 'h': round(hmm, 1)})
            report.append(f'grafika wektorowa: {name} ({wmm:.0f} × {hmm:.0f} mm, {len(rest)} kształtów)')
    if spine_y:
        top = min(spine_y)
        cover['spine']['pos'] = 'start' if top < 0.35 else 'end' if top > 0.65 else 'center'
        report.append(f'napis na grzbiecie: {cover["spine"]["pos"]}')
    proj = {'country': a.kraj.upper(), 'name': a.nazwa or slug, 'bg': cover['bg'], 'design': cover, 'geom': {'back': ED_BACK, 'sp': ED_SP},
            'canva': {'w_mm': round(Wmm, 1), 'h_mm': round(Hmm, 1)}}
    json.dump(proj, open(os.path.join(a.out, f'{slug}.json'), 'w'), ensure_ascii=False, indent=1)
    # Gotowa okładka w repozytorium (serwer pokazuje ją klientom; podgląd JPG robi scripts/cover_previews.mjs)
    seed_path = os.path.join(REPO, 'assets', 'gotowe-okladki', 'okladki.json')
    os.makedirs(os.path.dirname(seed_path), exist_ok=True)
    seeds = json.load(open(seed_path)) if os.path.exists(seed_path) else []
    seeds = [x for x in seeds if x['id'] != slug]
    seed = {'id': slug, 'country': proj['country'], 'name': proj['name'], 'file': f'{slug}.jpg', 'filePl': f'{slug}-pl.jpg', 'hasTitle': True,
            'bg': proj['bg'], 'design': cover, 'geom': proj['geom']}
    if a.miasto:
        seed['place'] = {'en': a.miasto, 'pl': a.miasto_pl or a.miasto}
    if a.okazja:
        seed['occasion'] = a.okazja
    seeds.append(seed)
    seeds.sort(key=lambda x: (x['country'], x['id']))
    json.dump(seeds, open(seed_path, 'w'), ensure_ascii=False, indent=1)
    print(f'{slug}: Canva {Wmm:.0f} × {Hmm:.0f} mm')
    for line in report:
        print('  ' + line)


if __name__ == '__main__':
    main()
