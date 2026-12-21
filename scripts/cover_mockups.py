"""Makiety 3D gotowych okładek: przód (assets/gotowe-okladki/<id>.jpg) + grzbiet (z cover_previews.mjs --grzbiety)
nałożone na assets/makieta/ksiazka.png. Wynik: assets/gotowe-okladki/<id>-3d.webp (przezroczyste tło).
Użycie: python3 scripts/cover_mockups.py /tmp/grzbiety [--all] [--prosto]
--prosto: makieta na wprost (assets/makieta/ksiazka-prosto.png) -> <id>-prosto.webp"""
import json, os, sys
import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIR = os.path.join(ROOT, 'assets', 'gotowe-okladki')
SPINES = sys.argv[1]
ALL = '--all' in sys.argv
ONLY = os.environ.get('ONLY')  # np. ONLY=pt-porto,al-1 – tylko wybrane okładki
OUT_H = 900

STRAIGHT = '--prosto' in sys.argv
SUFFIX = '-prosto.webp' if STRAIGHT else '-3d.webp'
if STRAIGHT:
    m = cv2.imread(os.path.join(ROOT, 'assets', 'makieta', 'ksiazka-prosto.png'), cv2.IMREAD_UNCHANGED)
    FRONT = np.float32([[921, 932], [2546, 932], [2546, 3279], [921, 3279]])
    SPINE = np.float32([[821, 932], [921, 932], [921, 3279], [821, 3279]])
else:
    m = cv2.imread(os.path.join(ROOT, 'assets', 'makieta', 'ksiazka.png'), cv2.IMREAD_UNCHANGED)
    # Przód obejmuje też zaokrąglenie przy grzbiecie (to wciąż przednia okładka),
    # a grzbiet to tylko wąski, zacieniony bok książki widoczny pod kątem.
    FRONT = np.float32([[705, 580], [1775, 538], [1755, 2093], [721, 2155]])
    SPINE = np.float32([[669, 547], [705, 553], [721, 2155], [689, 2157]])
# Makiety mają węższą książkę niż nasze 21 × 28 cm – rozciągamy je w poziomie do proporcji 216:286
w_now = ((FRONT[1, 0] - FRONT[0, 0]) + (FRONT[2, 0] - FRONT[3, 0])) / 2
h_now = ((FRONT[3, 1] - FRONT[0, 1]) + (FRONT[2, 1] - FRONT[1, 1])) / 2
fx = (216 / 286) / (w_now / h_now)
m = cv2.resize(m, (round(m.shape[1] * fx), m.shape[0]), interpolation=cv2.INTER_CUBIC)
FRONT[:, 0] *= fx; SPINE[:, 0] *= fx
ys, xs = np.where(m[..., 3] > 0)
x0, y0, x1, y1 = max(xs.min() - 20, 0), max(ys.min() - 20, 0), xs.max() + 20, ys.max() + 20
m = m[y0:y1, x0:x1]; FRONT -= [x0, y0]; SPINE -= [x0, y0]
H, W = m.shape[:2]
alpha = m[..., 3].astype(np.float32) / 255
lum = cv2.cvtColor(m[..., :3], cv2.COLOR_BGR2GRAY).astype(np.float32)
ref = float(np.median(lum[int(FRONT[:, 1].mean()) - 200:int(FRONT[:, 1].mean()) + 200, int(FRONT[:, 0].mean()) - 200:int(FRONT[:, 0].mean()) + 200]))
shade = (lum / ref)[..., None]


def warp(img, quad):
    h, w = img.shape[:2]
    M = cv2.getPerspectiveTransform(np.float32([[0, 0], [w, 0], [w, h], [0, h]]), quad)
    out = cv2.warpPerspective(img, M, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT)
    msk = cv2.warpPerspective(np.full((h, w), 255, np.uint8), M, (W, H), flags=cv2.INTER_LINEAR)
    return out.astype(np.float32), (msk.astype(np.float32) / 255)[..., None]


seeds = json.load(open(os.path.join(DIR, 'okladki.json')))
for s in seeds:
    if ONLY and s.get('id') not in ONLY.split(','):
        continue
    for f in (s.get('file'), s.get('filePl')):
        if not f:
            continue
        out = os.path.join(DIR, f.rsplit('.', 1)[0] + SUFFIX)
        sp = os.path.join(SPINES, f)
        if not os.path.exists(os.path.join(DIR, f)) or not os.path.exists(sp) or (os.path.exists(out) and not ALL):
            continue
        rgb = m[..., :3].astype(np.float32)
        sp_src = cv2.imread(sp)
        if STRAIGHT:
            # Na wprost grzbietu nie widać – tylko krawędź w kolorze tła okładki, bez napisu
            col = np.median(sp_src.reshape(-1, 3), axis=0)
            sp_src = np.full_like(sp_src, col.astype(np.uint8))
        sp_img, sp_m = warp(sp_src, SPINE)
        fr_img, fr_m = warp(cv2.imread(os.path.join(DIR, f)), FRONT)
        for img, mk in ((sp_img, sp_m), (fr_img, fr_m)):
            lit = np.clip(img * np.minimum(shade, 1) + (255 - img) * np.clip(shade - 1, 0, 1), 0, 255)
            rgb = rgb * (1 - mk) + lit * mk
        res = np.dstack([np.clip(rgb, 0, 255).astype(np.uint8), m[..., 3]])
        res = cv2.resize(res, (round(W * OUT_H / H), OUT_H), interpolation=cv2.INTER_AREA)
        cv2.imwrite(out, res, [cv2.IMWRITE_WEBP_QUALITY, 88])
        print('makieta:', os.path.basename(out))
