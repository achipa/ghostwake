"""Slice the source sheets into a PixiJS atlas and the nebula plate. Needs pillow, numpy, scipy."""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

root = Path(__file__).parent
SHEETS = [
    ('planets', 3, ['planet/earth','planet/proxima-b','planet/barnard-b','planet/ross-128-b','planet/default','planet/moon'], 256),
    ('ships', 4, ['hull/INTERCEPTOR','hull/SCOUT','hull/DESTROYER','hull/SCANNER','hull/CRUISER','hull/TENDER','hull/DREADNOUGHT','hull/CARRIER'], 128),
    ('structures', 3, ['structure/EXTRACTOR','structure/HABITAT','structure/SHIPYARD','structure/LAB','structure/ANSIBLE_HUB','structure/BASTION'], 128),
    ('planets-2', 3, ['planet/luyten-b','planet/teegarden-b','planet/wolf-1061-c','planet/gliese-887-b','planet/tau-ceti-e','planet/kapteyn-b'], 256),
    ('planets-3', 3, ['planet/gj-357-d','planet/l-98-59-d','planet/toi-700-d','planet/gj-486-b','planet/lhs-1140-b','planet/trappist-1-e'], 256),
    ('planets-4', 3, ['planet/k2-18-b','planet/gj-1214-b','planet/gj-1132-b'], 256),
]
SCALE = {'hull/INTERCEPTOR': .78, 'hull/SCOUT': .8, 'hull/DESTROYER': .9, 'hull/SCANNER': .88}

def slices(sheet, cols, names):
    image = Image.open(root / 'source' / f'{sheet}.png').convert('RGBA')
    pixels = np.array(image)
    alpha = pixels[..., 3]
    solid = alpha > 24
    labels, count = ndimage.label(solid)
    ids = range(1, count + 1)
    sizes = ndimage.sum(solid, labels, ids)
    centers = ndimage.center_of_mass(solid, labels, ids)
    height, width = alpha.shape
    # Shapes may cross grid lines, so each one belongs to the cell holding its centre.
    owner = {i: int(cy * 2 // height) * cols + int(cx * cols // width)
             for i, size, (cy, cx) in zip(ids, sizes, centers) if size > 150}
    for index, name in enumerate(names):
        mask = np.isin(labels, [i for i, cell in owner.items() if cell == index])
        art = pixels.copy()
        art[..., 3] = np.where(ndimage.binary_dilation(mask, iterations=2), alpha, 0)
        ys, xs = np.where(mask)
        box = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
        print(name, box, 'pieces', sum(cell == index for cell in owner.values()))
        yield name, Image.fromarray(art).crop(box)

atlas = Image.new('RGBA', (1024, 1664))
slots = {256: [(c * 256, 0) for c in range(4)] + [(0, 256), (256, 256)]
              + [(c * 256, 640 + r * 256) for r in range(3) for c in range(4)]
              + [(c * 256, 1408) for c in range(3)],
         128: [(512 + c * 128, 256 + r * 128) for r in range(2) for c in range(4)] + [(c * 128, 512) for c in range(8)]}
frames = {}
for sheet, cols, names, size in SHEETS:
    for name, art in slices(sheet, cols, names):
        limit = (size - 8) * SCALE.get(name, 1)
        ratio = limit / max(art.size)
        # Premultiply so transparent pixels cannot bleed into the edges.
        art = art.convert('RGBa').resize([max(1, round(v * ratio)) for v in art.size], Image.LANCZOS).convert('RGBA')
        x, y = slots[size].pop(0)
        atlas.paste(art, (x + (size - art.width) // 2, y + (size - art.height) // 2))
        frames[name] = {'frame': {'x': x, 'y': y, 'w': size, 'h': size}, 'rotated': False, 'trimmed': False,
                        'spriteSourceSize': {'x': 0, 'y': 0, 'w': size, 'h': size}, 'sourceSize': {'w': size, 'h': size},
                        'anchor': {'x': .5, 'y': .5}}
atlas.save(root / 'starmap-atlas.webp', quality=88, alpha_quality=95, method=6)
(root / 'starmap-atlas.json').write_text(json.dumps({'frames': frames, 'meta': {
    'image': 'starmap-atlas.webp', 'format': 'RGBA8888', 'size': {'w': 1024, 'h': 1664}, 'scale': '1'}}, indent=2) + '\n')
Image.open(root / 'source' / 'nebula.png').convert('RGB').save(root / 'starmap-nebula.webp', quality=82, method=6)
