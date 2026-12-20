# Après Alpine · 雪后初晴

A single-slope snowboard game for landscape phones. One rider, one board, one continuous downhill run — built with HTML5 Canvas, classic JavaScript and pre-rendered illustrated sprites.

**Play online:** <https://apres.funkygod.vip> (Cloudflare Pages)

## Features

- One 620 m continuous piste with changing gradient, wide curves, and a snowbank boundary.
- Seven large on-screen buttons engineered for thumbs: **左转 / 右转 / 压低·加速 / 减速 / 跳跃 / 匍匐 / 翻滚**. Multi-touch is supported.
- Momentum-based downhill physics: gravity along the live slope, aerodynamic drag, edge control, braking to a stop and restarting from the gradient, jump trajectories that preserve horizontal momentum, and simplified angular dynamics for a full 360° side roll.
- Mixed obstacles with guaranteed safe bypasses: snow rocks, low banners (duck under with 匍匐), wooden fences (jump or steer around) and slippery ice patches (sideways slip + speed scrub, clearable by jumping).
- Frame-sampled polished animation poses (glide, tuck, carve left/right, brake, finish, crash, prone, roll tuck) with snow spray, skid trail, ambient snow, speed lines and unified projected terrain/contact.
- Keyboard debug controls (arrows/WASD, Space, C, F, P, Enter, R); best time saved in `localStorage` when available.
- No tracking, no accounts, no network calls, no build step at runtime.

## Run locally

```bash
node tools/serve.mjs 5230   # or any static file server
# open http://localhost:5230/
```

If you use the original workspace layout, the entry is `apres/index.html`; this repository puts the entry at the root for static hosting.

## Project layout

| Path | Contents |
| --- | --- |
| `index.html`, `apres.css` | Game page and responsive landscape UI |
| `src/apres/sim.js` | Pure physics, terrain, state machine, obstacles, animation interpolation |
| `src/apres/world-render.js` | Unified camera/ground projection, terrain, props, rider composition, contact checks |
| `src/apres/fx.js`, `input.js`, `main.js`, `palette.js`, `assets.js` | Snow effects, pointer/touch input, UI loop, runtime asset manifest |
| `art/2d/apres-runtime/` | Runtime sprites, clean background, environment props, snow texture, provenance |
| `docs/apres/` | Design, physics, grounding and trick notes plus verification reports |
| `tools/apres-*.cjs`, `tools/apres-test.mjs` | Regression tests (logic + Playwright smoke) |

## Tests

```bash
node tools/apres-test.mjs --logic
node tools/apres-world-test.cjs
node tools/apres-physics-test.cjs
node tools/apres-tricks-test.cjs
node tools/apres-obstacles-test.cjs
# optional browser check (needs Playwright + a local server on :5230):
node tools/apres-test.mjs
```

The logic suites cover terrain/ground contact, locomotion inertia and gravity, prone/roll state transitions, and all four obstacle kinds. Browser checks drive the real on-screen buttons with pointer/touch events.

## Art and AI provenance

The visual direction follows a set of five reference illustrations ("Après Alpine"): fine retro animation linework, natural snow with lavender shadows, pine forests and layered alpine peaks, and teal/berry/cream snow-wear. Runtime assets were produced by redrawing the character, clean background, pines, props and snow texture from that direction, using image generation (`openai/gpt-image-2` via Cindy Art) with manual review, chroma-key cutout, despilling, anchor normalization and composition in code. Details are recorded in [`art/2d/apres-runtime/provenance.md`](art/2d/apres-runtime/provenance.md). No third-party images, fonts or trademarks are included.

## Known limitations

- Designed for landscape phones; portrait shows a rotate hint and pauses.
- True phone frame rate, memory and touch latency are not benchmarked in this repository; browser headless tests are indicative only.
- Animation uses curated key poses plus continuous transforms and effects rather than full skeletal/joint animation; the roll is a simplified single-axis 360° side roll.
- No audio yet.

## License

MIT — see [LICENSE](LICENSE).
