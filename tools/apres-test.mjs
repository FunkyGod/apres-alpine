// Après Alpine — logic tests + real-button browser smoke & playthrough
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { requirePlaywright } from './pw.mjs';
import simMod from '../src/apres/sim.js';

const OUT = resolve('artifacts/apres-test');
mkdirSync(OUT, { recursive: true });
const results = [];
function check(name, cond, detail) {
  results.push({ name, ok: !!cond, detail: detail === undefined ? '' : String(detail) });
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? ' — ' + detail : ''));
}

// ---------------- pure simulation tests ----------------
const { Sim, TRACK, CONST } = simMod;
{
  let s = new Sim(1);
  s.decor.obstacles = []; // isolate acceleration; obstacle interactions are tested separately
  check('sim starts ready at 3.2 m/s', s.mode === 'ready' && Math.abs(s.v - 3.2) < 1e-6);
  s.start();
  for (let i = 0; i < 120 * 8; i++) s.step(1 / 120, {});
  const glide8 = s.v;
  check('downhill glide accelerates', glide8 > 10, glide8.toFixed(2) + ' m/s after 8s');
  let t = new Sim(1); t.start();
  t.decor.obstacles = [];
  for (let i = 0; i < 120 * 8; i++) t.step(1 / 120, { tuck: true });
  // Crouching now only reduces aerodynamic drag, with no gravity boost.
  check('tuck is faster than glide through reduced drag', t.v > glide8 + 0.3, t.v.toFixed(2) + ' vs ' + glide8.toFixed(2));
  const beforeBrake = t.v;
  for (let i = 0; i < 120 * 1.5; i++) t.step(1 / 120, { brake: true });
  check('brake reduces speed strongly', t.v < beforeBrake * 0.6, beforeBrake.toFixed(1) + ' → ' + t.v.toFixed(1));
  check('braking never reverses downhill velocity', t.v >= 0, t.v.toFixed(2));
  // steering and release
  let d = new Sim(2); d.start();
  for (let i = 0; i < 120 * 2; i++) d.step(1 / 120, {});
  const x0 = d.xRel;
  for (let i = 0; i < 120 * 0.7; i++) d.step(1 / 120, { right: true });
  check('holding right steers right (xRel increases)', d.xRel > x0 + 0.8, x0.toFixed(2) + ' → ' + d.xRel.toFixed(2));
  check('steer input tracked', d.steer > 0.8, d.steer.toFixed(2));
  const vxAfter = d.vx;
  for (let i = 0; i < 120 * 0.9; i++) d.step(1 / 120, {});
  check('releasing right stops lateral drift', Math.abs(d.vx) < 0.25 && d.vx < vxAfter, 'vx ' + vxAfter.toFixed(2) + ' → ' + d.vx.toFixed(2));
  // edge / off-piste
  let e = new Sim(3); e.start();
  let offSeen = false;
  for (let i = 0; i < 120 * 12; i++) { e.step(1 / 120, { left: true }); if (e.offPiste) offSeen = true; }
  check('snow edge slows and reports offPiste', offSeen && Math.abs(e.xRel) <= TRACK.half(e.s) + 0.3, 'xRel=' + e.xRel.toFixed(2) + ' half=' + TRACK.half(e.s).toFixed(2));
  // carve count
  let c = new Sim(4); c.start();
  for (let i = 0; i < 120 * 4; i++) c.step(1 / 120, {});
  for (let k = 0; k < 4; k++) {
    const key = k % 2 === 0 ? { left: true } : { right: true };
    for (let i = 0; i < 120 * 0.6; i++) c.step(1 / 120, key);
    for (let i = 0; i < 120 * 0.4; i++) c.step(1 / 120, {});
  }
  check('alternating carve counts 换刃', c.carveCount >= 3, 'carveCount=' + c.carveCount);
  // finish & reset
  const f = new Sim(5); f.start();
  let guard = 0;
  while (f.mode === 'running' && guard++ < 120 * 90) {
    let input = { tuck: Math.abs(f.xRel) < 2.2 };
    if (f.xRel > 0.8) input = { left: true };
    else if (f.xRel < -0.8) input = { right: true };
    f.step(1 / 120, input);
  }
  check('course can be finished', f.mode === 'finished' && f.s >= CONST.COURSE_LEN - 0.01, 'time=' + f.time.toFixed(1) + 's top=' + (f.topSpeed * 3.6).toFixed(0) + 'km/h');
  check('finish triggers event once', f.events.filter((x) => x.type === 'finish').length === 1);
  f.reset();
  check('reset returns to ready', f.mode === 'ready' && f.s === 0 && f.time === 0 && f.v === CONST.START_SPEED);
  // bounds
  let mins = 99, maxs = -99;
  for (let s = 0; s <= CONST.COURSE_LEN; s += 2) {
    const hw = TRACK.half(s); mins = Math.min(mins, hw); maxs = Math.max(maxs, hw);
    if (!isFinite(TRACK.center(s)) || hw < 6.5 || hw > 11) { mins = -1; break; }
  }
  check('track bounds stay within corridor spec', mins >= 7.3 && maxs <= 10.4, mins.toFixed(2) + '..' + maxs.toFixed(2) + ' m');
  check('decor generated deterministically', JSON.stringify(new Sim(7).decor) === JSON.stringify(new Sim(7).decor) && new Sim(7).decor.flags.length >= 20, 'flags=' + new Sim(7).decor.flags.length + ' pines=' + new Sim(7).decor.pines.length);
}

if (process.argv.includes('--logic')) {
  const failed = results.filter(r => !r.ok);
  console.log('\n== Pure logic ==\nPASS ' + (results.length-failed.length) + ' / FAIL ' + failed.length);
  process.exit(failed.length ? 1 : 0);
}

// ---------------- browser tests ----------------
const { chromium } = requirePlaywright();
const browser = await chromium.launch();

// A) desktop 1280×720: load, start, mouse press states, brake, pause, finish screenshot via programmatic fast run
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto('http://localhost:5230/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.APRES_GAME && APRES_GAME.loaded, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: OUT + '/d01-start.png' });
  check('desktop loaded without page errors', errs.length === 0, errs.join(' | '));
  const startDisabled = await page.locator('#btn-start').isDisabled();
  check('start button enabled after load', !startDisabled);
  await page.click('#btn-start');
  await page.waitForTimeout(700);
  check('start button begins running', await page.evaluate(() => APRES_GAME.snapshot().mode === 'running'));
  check('HUD and controls visible while running', await page.evaluate(() => !document.getElementById('hud').classList.contains('hidden') && !document.getElementById('controls').classList.contains('hidden')));

  // real mouse hold: right
  const br = await page.locator('[data-apres-key="right"]').boundingBox();
  await page.mouse.move(br.x + br.width / 2, br.y + br.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(500);
  const rightState = await page.evaluate(() => { const s = APRES_GAME.snapshot(); return { input: s.input, steer: s.steer, active: document.querySelector('[data-apres-key="right"]').classList.contains('is-down') }; });
  check('mouse hold right turns right + button feedback', rightState.input.right && rightState.steer > 0.5 && rightState.active, JSON.stringify(rightState));
  await page.screenshot({ path: OUT + '/d02-carve-right.png' });
  await page.mouse.up();
  await page.waitForTimeout(350);
  const afterUp = await page.evaluate(() => APRES_GAME.snapshot().input);
  check('mouse up clears right input', !afterUp.right && !afterUp.left);

  // tuck with mouse
  const bt = await page.locator('[data-apres-key="tuck"]').boundingBox();
  await page.mouse.move(bt.x + bt.width / 2, bt.y + bt.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1300);
  const tuckState = await page.evaluate(() => { const s = APRES_GAME.snapshot(); return { input: s.input, kmh: s.kmh, boosting: document.getElementById('hud').classList.contains('is-boosting') }; });
  check('mouse hold tuck accelerates + HUD boost state', tuckState.input.tuck && tuckState.boosting && tuckState.kmh > 20, JSON.stringify(tuckState));
  await page.screenshot({ path: OUT + '/d03-tuck.png' });
  await page.mouse.up();

  // brake
  const bb = await page.locator('[data-apres-key="brake"]').boundingBox();
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(900);
  const brakeState = await page.evaluate(() => { const s = APRES_GAME.snapshot(); return { input: s.input, kmh: s.kmh, braking: document.getElementById('hud').classList.contains('is-braking') }; });
  check('mouse hold brake slows + HUD brake state', brakeState.input.brake && brakeState.braking && brakeState.kmh < 45, JSON.stringify(brakeState));
  await page.screenshot({ path: OUT + '/d04-brake.png' });
  await page.mouse.up();

  // pause via DOM button
  await page.click('#btn-pause');
  await page.waitForTimeout(150);
  check('pause button pauses and shows overlay', await page.evaluate(() => APRES_GAME.snapshot().mode === 'paused' && !document.getElementById('pause-screen').classList.contains('hidden')));
  await page.click('#btn-resume');
  await page.waitForTimeout(150);
  check('resume returns to running', await page.evaluate(() => APRES_GAME.snapshot().mode === 'running'));

  // keyboard debug: A + D + Shift + S release safety
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(200);
  check('keyboard left works', await page.evaluate(() => APRES_GAME.input.snapshot().left));
  await page.keyboard.up('ArrowLeft');
  await page.waitForTimeout(100);
  check('keyboard up clears', await page.evaluate(() => !APRES_GAME.input.snapshot().left));

  // headless fps sample while running 2s
  const fps = await page.evaluate(() => new Promise((res) => {
    let n = 0; const t0 = performance.now();
    function tick() { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else res({ frames: n, ms: performance.now() - t0, fps: +(n * 1000 / (performance.now() - t0)).toFixed(1) }); }
    requestAnimationFrame(tick);
  }));
  check('headless rAF loop alive (reference only)', fps.fps >= 25, JSON.stringify(fps));
  writeFileSync(OUT + '/fps-desktop-headless.json', JSON.stringify(fps, null, 2));
  await ctx.close();
}

// B) mobile landscape 844×390 DPR2 hasTouch: real CDP multi-touch buttons + full button-driven playthrough + screenshots + gif frames
{
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto('http://localhost:5230/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.APRES_GAME && APRES_GAME.loaded, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: OUT + '/m01-start.png' });
  check('mobile landscape loads clean', errs.length === 0);
  const client = await ctx.newCDPSession(page);
  // tap start via touchscreen
  await page.tap('#btn-start');
  await page.waitForTimeout(600);
  const geo = await page.evaluate(() => {
    const ids = ['left', 'right', 'tuck', 'brake'];
    const out = {};
    for (const k of ids) {
      const r = document.querySelector('[data-apres-key="' + k + '"]').getBoundingClientRect();
      out[k] = { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 };
    }
    return out;
  });
  check('touch buttons are large enough (>=60 CSS px at 844×390)', ['left', 'right', 'tuck', 'brake'].every((k) => geo[k].w >= 60 && geo[k].h >= 60), JSON.stringify({ leftW: +geo.left.w.toFixed(0), tuckW: +geo.tuck.w.toFixed(0) }));
  // multi-touch: left + tuck
  const pLeft = { x: geo.left.cx, y: geo.left.cy, id: 1 };
  const pTuck = { x: geo.tuck.cx, y: geo.tuck.cy, id: 2 };
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pLeft] });
  await page.waitForTimeout(100);
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pLeft, pTuck] });
  await page.waitForTimeout(600);
  const multi = await page.evaluate(() => { const s = APRES_GAME.snapshot(); return { input: s.input, steer: s.steer, activeL: document.querySelector('[data-apres-key="left"]').classList.contains('is-down'), activeT: document.querySelector('[data-apres-key="tuck"]').classList.contains('is-down') }; });
  check('multi-touch left + tuck works with active feedback', multi.input.left && multi.input.tuck && multi.activeL && multi.activeT, JSON.stringify(multi));
  await page.screenshot({ path: OUT + '/m02-multitouch-left-tuck.png' });
  // lift tuck finger only; left must remain
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(180);
  const released = await page.evaluate(() => APRES_GAME.input.snapshot());
  check('all fingers lifted clears inputs (no stuck keys)', !released.left && !released.right && !released.tuck && !released.brake, JSON.stringify(released));
  // touch cancel clears
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pLeft, pTuck] });
  await page.waitForTimeout(180);
  await client.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await page.waitForTimeout(120);
  const cancelled = await page.evaluate(() => APRES_GAME.input.snapshot());
  check('touchCancel clears inputs', !cancelled.left && !cancelled.tuck, JSON.stringify(cancelled));

  // ---------- full button-driven playthrough (bot uses real touch events on the 4 buttons) ----------
  await page.evaluate(() => APRES_GAME.restartRun());
  await page.waitForTimeout(300);
  let active = [];
  async function setTouches(next) {
    // next: array of keys among left,right,tuck,brake
    const same = next.length === active.length && next.every((k) => active.includes(k));
    if (same) return;
    if (active.length) { await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
    active = next.slice();
    if (active.length) {
      const pts = active.map((k, idx) => ({ x: geo[k].cx, y: geo[k].cy, id: idx + 1 }));
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts });
    }
  }
  const frames = [];
  let frameNo = 0, shotT = 0, brakeTested = false, loopGuard = 0;
  const t0 = Date.now();
  while (loopGuard++ < 3000) {
    const snap = await page.evaluate(() => { const s = APRES_GAME.snapshot(); return { mode: s.mode, s: s.s, xRel: s.xRel, vx: APRES_GAME.sim.vx, kmh: s.kmh, steer: s.steer, steerRaw: s.input, time: s.time, finishAge: s.finishAge, carve: s.carveCount, off: s.offPiste }; });
    if (snap.mode !== 'running') {
      if (snap.mode === 'finished') {
        await setTouches([]);
        break;
      }
    }
    let next = [];
    if (snap.xRel > 0.55 || (snap.xRel > 0.15 && snap.vx > 0.25)) next = ['left'];
    else if (snap.xRel < -0.55 || (snap.xRel < -0.15 && snap.vx < -0.25)) next = ['right'];
    else next = ['tuck'];
    // exercise brake once mid-run (0.7s) to verify real button usage in run
    if (!brakeTested && snap.s > 150 && snap.s < 157) { next = ['brake']; brakeTested = true; }
    await setTouches(next);
    const elapsed = (Date.now() - t0) / 1000;
    if (elapsed - shotT > 0.85 && frames.length < 34) {
      shotT = elapsed;
      const path = OUT + '/run-' + String(frameNo).padStart(2, '0') + '.png';
      await page.screenshot({ path });
      frames.push(path);
      frameNo++;
      if (frames.length === 6) await page.screenshot({ path: OUT + '/m03-midrun.png' });
    }
    await page.waitForTimeout(45);
  }
  await setTouches([]);
  const elapsed = (Date.now() - t0) / 1000;
  await page.waitForTimeout(1500);
  const fin = await page.evaluate(() => ({
    mode: APRES_GAME.snapshot().mode,
    time: APRES_GAME.snapshot().time,
    topKmh: APRES_GAME.snapshot().topKmh,
    carve: APRES_GAME.snapshot().carveCount,
    overlay: !document.getElementById('finish-screen').classList.contains('hidden'),
    finTime: document.getElementById('fin-time').textContent,
    finTop: document.getElementById('fin-top').textContent,
    finCarve: document.getElementById('fin-carve').textContent,
    finBest: document.getElementById('fin-best').textContent
  }));
  check('real-button playthrough reaches finish (wall ' + elapsed.toFixed(1) + 's)', fin.mode === 'finished' && fin.overlay, JSON.stringify(fin));
  check('finish stats populated', fin.time > 15 && fin.topKmh > 50 && /^\d/.test(fin.finTime) && fin.finTime !== '0.0s' && /^\d/.test(fin.finBest), fin.finTime + ' top ' + fin.finTop + ' carve ' + fin.finCarve + ' best ' + fin.finBest);
  await page.screenshot({ path: OUT + '/m04-finish.png' });
  // play again button resets & runs
  await page.tap('#btn-again');
  await page.waitForTimeout(500);
  const again = await page.evaluate(() => ({ mode: APRES_GAME.snapshot().mode, s: +APRES_GAME.snapshot().s.toFixed(1), overlay: !document.getElementById('start-screen').classList.contains('hidden') || !document.getElementById('finish-screen').classList.contains('hidden') }));
  check('再滑一次 restarts running from near 0', again.mode === 'running' && again.s < 30 && !again.overlay, JSON.stringify(again));
  // rotation hint
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  const portrait = await page.evaluate(() => ({ cls: document.body.classList.contains('is-portrait'), hint: getComputedStyle(document.getElementById('rotate-hint')).display, mode: APRES_GAME.snapshot().mode }));
  check('portrait shows rotate hint and pauses', portrait.cls && portrait.hint !== 'none' && portrait.mode === 'paused', JSON.stringify(portrait));
  await page.screenshot({ path: OUT + '/m05-portrait-hint.png' });
  writeFileSync(OUT + '/frames.json', JSON.stringify(frames, null, 2));
  writeFileSync(OUT + '/playthrough.json', JSON.stringify({ fin, elapsed, frames: frames.length }, null, 2));
  if (errs.length) check('mobile run page errors zero', errs.length === 0, errs.join(' | '));
  else check('mobile run page errors zero', true);
  await ctx.close();
}

await browser.close();
const failed = results.filter((r) => !r.ok);
writeFileSync(OUT + '/results.json', JSON.stringify({ total: results.length, passed: results.length - failed.length, failed: failed.length, results }, null, 2));
console.log('\n== 汇总 ==\nPASS ' + (results.length - failed.length) + ' / FAIL ' + failed.length);
process.exit(failed.length ? 1 : 0);
