#!/usr/bin/env python3
from pathlib import Path
from PIL import Image, ImageDraw
import json

OUT = Path('artifacts/apres-demo'); OUT.mkdir(parents=True, exist_ok=True)
TEST = Path('artifacts/apres-test')
frames = json.loads((TEST / 'frames.json').read_text())
if not frames:
    raise SystemExit('no frames')
imgs = []
for f in frames:
    im = Image.open(f).convert('RGB')
    # crop letterbox? mobile frame includes dark side bars because 844x390; keep full frame, scale to 720 wide
    w = 720; h = round(im.height * w / im.width)
    imgs.append(im.resize((w, h), Image.LANCZOS))
# GIF
gif_frames = [im.convert('P', palette=Image.ADAPTIVE, colors=128) for im in imgs[:32]]
gif_frames[0].save(OUT / 'apres-gameplay-demo.gif', save_all=True, append_images=gif_frames[1:], duration=320, loop=0, optimize=True)
print('gif', (OUT / 'apres-gameplay-demo.gif').stat().st_size, 'frames', len(gif_frames))
# contact sheet 4x3 from 12 evenly spaced frames
pick = [imgs[round(i * (len(imgs) - 1) / 11)] for i in range(12)]
w, h = pick[0].size
sheet = Image.new('RGB', (w * 4, h * 3), '#1b3d45')
d = ImageDraw.Draw(sheet)
for i, im in enumerate(pick):
    x = (i % 4) * w; y = (i // 4) * h
    sheet.paste(im, (x, y))
    d.rectangle([x + 8, y + 8, x + 128, y + 34], fill=(64, 50, 70))
    d.text((x + 16, y + 14), f't={i * 3.6:.1f}s', fill=(251, 242, 223))
sheet.save(OUT / 'apres-run-contact-sheet.png')
# copy selected hero screenshots
import shutil
for src, dst in [('d01-start.png', '01-start-screen.png'), ('d02-carve-right.png', '02-carve-right.png'), ('d03-tuck.png', '03-tuck.png'), ('d04-brake.png', '04-brake.png'), ('m03-midrun.png', '05-mobile-midrun.png'), ('m04-finish.png', '06-finish.png')]:
    p = TEST / src
    if p.exists():
        shutil.copyfile(p, OUT / dst)
print('done')
