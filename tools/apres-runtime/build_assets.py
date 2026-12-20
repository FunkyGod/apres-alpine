#!/usr/bin/env python3
"""Après Alpine runtime asset builder.
Raw AI concept plates -> transparent sprites/backgrounds in art/2d/apres-runtime.
Run from repository root: python tools/apres-runtime/build_assets.py
"""
from pathlib import Path
import json, math
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / 'art' / '2d' / 'apres-runtime'
RAW = ART / 'raw'
OUT_BG = ART / 'bg'
OUT_CHAR = ART / 'char'
OUT_CHAR2X = ART / 'char2x'
OUT_ENV = ART / 'env'
for d in (OUT_BG, OUT_CHAR, OUT_CHAR2X, OUT_ENV):
    d.mkdir(parents=True, exist_ok=True)

def chroma_key(img: Image.Image, t_lo=28.0, t_hi=92.0) -> Image.Image:
    """Remove pure-ish green screen background with soft matte + despill."""
    rgb = np.asarray(img.convert('RGB')).astype(np.float32)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = np.maximum(r, b)
    # green excess over strongest other channel, plus green dominance
    excess = g - mx
    alpha = 1.0 - np.clip((excess - t_lo) / (t_hi - t_lo), 0.0, 1.0)
    # also require green actually bright for full key
    brightness = np.clip((g - 70.0) / 60.0, 0.0, 1.0)
    key = np.clip((excess - t_lo) / (t_hi - t_lo), 0.0, 1.0) * brightness
    alpha = np.clip(1.0 - key, 0.0, 1.0)
    # despill: pull g down toward max(r,b) on semi-transparent / keyed edges
    spill = np.clip(g - mx, 0.0, None)
    edge = np.clip(1.0 - alpha, 0.0, 1.0)
    g2 = np.where(excess > 12.0, g - spill * (0.55 + 0.45 * edge), g)
    rgb2 = np.stack([r, np.clip(g2, 0, 255), b], axis=-1)
    out = np.concatenate([rgb2, (alpha * 255.0)[..., None]], axis=-1).astype(np.uint8)
    im = Image.fromarray(out, 'RGBA')
    # tiny alpha cleanup: remove faint green haze noise
    arr = np.asarray(im).copy()
    a = arr[..., 3]
    a[a < 10] = 0
    arr[..., 3] = a
    return Image.fromarray(arr, 'RGBA')

def bbox_of_alpha(img: Image.Image, thresh=8):
    a = np.asarray(img)[..., 3]
    ys, xs = np.where(a > thresh)
    if len(xs) == 0:
        return (0, 0, img.width, img.height)
    return (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)

def trim(img: Image.Image, pad=16):
    x0, y0, x1, y1 = bbox_of_alpha(img)
    x0 = max(0, x0 - pad); y0 = max(0, y0 - pad)
    x1 = min(img.width, x1 + pad); y1 = min(img.height, y1 + pad)
    return img.crop((x0, y0, x1, y1)), (x0, y0, x1, y1)

def split_columns(img: Image.Image, thresh=8, min_gap=18, min_width=40):
    a = np.asarray(img)[..., 3] > thresh
    col = a.sum(axis=0) > 4
    parts, start = [], None
    gap = 0
    for x, on in enumerate(col):
        if on:
            if start is None:
                start = x
            gap = 0
        else:
            if start is not None:
                gap += 1
                if gap >= min_gap:
                    end = x - gap
                    if end - start >= min_width:
                        parts.append((start, end))
                    start = None
    if start is not None:
        parts.append((start, img.width - 1))
    return parts

manifest = {'sprites': {}, 'backgrounds': {}, 'notes': {}}

# ---------- 1. clean background plate ----------
clean = Image.open(RAW / 'cleanplate_v001.png').convert('RGB')
# crop tiny aspect to 16:9 then resize
w, h = clean.size
target_ratio = 16 / 9
if w / h > target_ratio:
    nw = int(h * target_ratio); x0 = (w - nw) // 2; clean = clean.crop((x0, 0, x0 + nw, h))
else:
    nh = int(w / target_ratio); y0 = (h - nh) // 2; clean = clean.crop((0, y0, w, y0 + nh))
clean_1600 = clean.resize((1600, 900), Image.LANCZOS)
clean_1280 = clean.resize((1280, 720), Image.LANCZOS)
clean_1600.save(OUT_BG / 'bg_scene_1600x900.png', optimize=True)
clean_1280.save(OUT_BG / 'bg_scene_1280x720.png', optimize=True)
clean_1280.save(OUT_BG / 'bg_scene_1280x720.jpg', quality=93, optimize=True)
# 2x master
clean.resize((2560, 1440), Image.LANCZOS).save(OUT_BG / 'bg_scene@2x.png', optimize=True)
manifest['backgrounds']['scene'] = {'file': 'bg/bg_scene_1280x720.jpg', 'png': 'bg/bg_scene_1280x720.png', 'master': 'bg/bg_scene_1600x900.png', 'w': 1280, 'h': 720}

# ---------- 2. character poses ----------
pose_names = ['glide', 'tuck', 'carve_left', 'carve_right', 'brake', 'crash', 'finish', 'prone', 'roll_tuck']
char_meta = {}
# First pass: cut out and measure, determine common scale so all poses same pixel scale (they already share raw canvas).
for name in pose_names:
    src = Image.open(RAW / f'char_{name}_green_v001.png').convert('RGB')
    rgba = chroma_key(src)
    trimmed, tb = trim(rgba, pad=18)
    # anchor: bottom-center of opaque bbox inside trimmed
    bx0, by0, bx1, by1 = bbox_of_alpha(trimmed, 8)
    # For crash, use overall bottom; for others use lowest 22% of pixels to estimate board bottom center.
    a = np.asarray(trimmed)[..., 3] > 24
    ys, xs = np.where(a)
    ymax = ys.max(); ymin = ys.min()
    # anchor x = midpoint of board/contact pixels in the lowest 12% (robust for tilted boards)
    band = ys >= ymax - max(8, int((ymax - ymin) * 0.38))
    if band.any():
        bx = xs[band]
        lo, hi = np.percentile(bx, 2), np.percentile(bx, 98)
        anchor_x = float((lo + hi) / 2)
    else:
        anchor_x = (bx0 + bx1) / 2
    if name == 'crash':
        anchor_x = (bx0 + bx1) / 2
    anchor_y = float(ymax)
    out_path = OUT_CHAR / f'char_{name}.png'
    trimmed.save(out_path, optimize=True)
    # game-ready 2x display resolution (half of master)
    gw, gh = max(1, round(trimmed.width / 2)), max(1, round(trimmed.height / 2))
    game = trimmed.resize((gw, gh), Image.LANCZOS)
    game.save(OUT_CHAR2X / f'char_{name}.png', optimize=True)
    char_meta[name] = {
        'file': f'char2x/char_{name}.png',
        'w': gw, 'h': gh,
        'anchor': [round(anchor_x / 2, 1), round(anchor_y / 2, 1)],
        'masterFile': f'char/char_{name}.png',
        'masterSize': [trimmed.width, trimmed.height],
        'masterAnchor': [round(anchor_x, 1), round(anchor_y, 1)],
        'src_crop': list(tb),
        'opaque': int(a.sum() / 4),
    }
    # The lowest pixel is an upturned board tip, NOT the ground contact center.
    # Fit the actual underside beneath the bindings, ignoring the raised tips.
    ga = np.asarray(game)[..., 3]
    columns = []
    for xx in range(game.width):
        yy = np.where(ga[:, xx] > 160)[0]
        if len(yy) and yy[-1] > game.height * 0.70:
            columns.append((xx, int(yy[-1])))
    lo, hi = columns[0][0], columns[-1][0]
    central = [(xx, yy) for xx, yy in columns if lo + (hi-lo)*0.23 < xx < lo + (hi-lo)*0.77]
    if len(central) > 12:
        line = np.polyfit([p[0] for p in central], [p[1] for p in central], 1)
        ends = [lo + (hi-lo)*0.27, lo + (hi-lo)*0.73]
        char_meta[name]['contact'] = {
            'left': [round(ends[0], 2), round(float(np.polyval(line, ends[0])), 2)],
            'right': [round(ends[1], 2), round(float(np.polyval(line, ends[1])), 2)],
            'center': [round((lo+hi)/2, 2), round(float(np.polyval(line, (lo+hi)/2)), 2)],
            'boardSpan': round(hi-lo, 2),
            'method': 'underside-alpha-envelope-between-bindings-v2'
        }
    print('char', name, (gw, gh), 'anchor', char_meta[name]['anchor'])

manifest['characters'] = char_meta

# ---------- 3. pines ----------
pines = chroma_key(Image.open(RAW / 'pines_green_v001.png').convert('RGB'))
parts = split_columns(pines, min_gap=24, min_width=60)
print('pine parts', parts)
pine_names = ['pine_tall', 'pine_mid', 'pine_small']
if len(parts) == 3:
    for idx, (x0, x1) in enumerate(parts):
        crop = pines.crop((max(0, x0 - 12), 0, min(pines.width, x1 + 12), pines.height))
        crop, _ = trim(crop, pad=10)
        crop.save(OUT_ENV / f'{pine_names[idx]}.png', optimize=True)
        manifest.setdefault('env', {})[pine_names[idx]] = {
            'file': f'env/{pine_names[idx]}.png', 'w': crop.width, 'h': crop.height,
            'anchor': [round(crop.width / 2, 1), float(crop.height)],
        }
        print('pine', pine_names[idx], crop.size)

# ---------- 4. props ----------
props = chroma_key(Image.open(RAW / 'props_green_v001.png').convert('RGB'))
parts = split_columns(props, min_gap=24, min_width=50)
print('prop parts', parts)
prop_names = ['flag_gate', 'snow_boulder']
if len(parts) == 2:
    for idx, (x0, x1) in enumerate(parts):
        crop = props.crop((max(0, x0 - 12), 0, min(props.width, x1 + 12), props.height))
        crop, _ = trim(crop, pad=10)
        crop.save(OUT_ENV / f'{prop_names[idx]}.png', optimize=True)
        manifest.setdefault('env', {})[prop_names[idx]] = {
            'file': f'env/{prop_names[idx]}.png', 'w': crop.width, 'h': crop.height,
            'anchor': [round(crop.width / 2, 1), float(crop.height)],
        }
        print('prop', prop_names[idx], crop.size)

# ---------- 5. snow texture tile (mirror-seamless 1024) ----------
tex = Image.open(RAW / 'snow_tex_v001.png').convert('RGB')
# use central square crop 940x940 then downscale to 512 base, mirror-tile to 1024
side = min(tex.size)
x0 = (tex.width - side) // 2; y0 = (tex.height - side) // 2
tile = tex.crop((x0, y0, x0 + side, y0 + side)).resize((512, 512), Image.LANCZOS)
base = np.asarray(tile).astype(np.float32)
# mirror 2x2 so edges are continuous at 1024 period
top = np.concatenate([base, base[:, ::-1]], axis=1)
rows = np.concatenate([top, top[::-1, :]], axis=0)
tile1024 = Image.fromarray(np.clip(rows, 0, 255).astype(np.uint8), 'RGB')
# lift slightly toward snow base #F0EEF3 for subtle pattern
arr = np.asarray(tile1024).astype(np.float32)
arr = arr * 0.82 + np.array([240, 238, 243], dtype=np.float32) * 0.18
tile1024 = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), 'RGB')
tile1024.save(OUT_ENV / 'snow_tile_1024.png', optimize=True)
tile1024.save(OUT_ENV / 'snow_tile_1024.jpg', quality=92, optimize=True)
tile1024.resize((460, 460), Image.LANCZOS).save(OUT_ENV / 'snow_tile_460.png', optimize=True)
manifest.setdefault('env', {})['snow_tile'] = {
    'file': 'env/snow_tile_1024.jpg', 'png': 'env/snow_tile_1024.png', 'small': 'env/snow_tile_460.png', 'w': 1024, 'h': 1024,
    'note': 'mirror-seamless corduroy snow texture derived from raw snow_tex_v001.png',
}

(ART / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
print('WROTE', ART / 'manifest.json')
