// Après Alpine — bootstrap, UI state, game loop
(function (g) {
  const AP = g.APRES;
  const A = g.APRES_ASSETS;
  const $ = (id) => document.getElementById(id);

  const stage = $('stage');
  const canvas = $('game');
  const hud = $('hud');
  const controls = $('controls');
  const startScreen = $('start-screen');
  const pauseScreen = $('pause-screen');
  const finishScreen = $('finish-screen');
  const debugEl = $('debug');
  const btnStart = $('btn-start');
  const btnStartText = $('btn-start-text');
  const loadError = $('load-error');
  const hudDist = $('hud-dist');
  const hudSpeed = $('hud-speed');
  const hudProgressFill = $('hud-progress-fill');
  const hudProgressDot = $('hud-progress-dot');
  const hudCarve = $('hud-carve');
  const edgeWarning = $('edge-warning');
  const finTime = $('fin-time');
  const finTop = $('fin-top');
  const finCarve = $('fin-carve');
  const finBest = $('fin-best');

  const DEBUG = /[?&]debug=1/.test(location.search);
  const sim = new AP.Sim(20261220);
  const fx = new AP.FX();
  const input = new AP.Input();
  let renderer = null;
  const images = {};
  let loaded = false;
  let finishShown = false;
  let lastTime = 0;
  let acc = 0;
  let fpsSmooth = 60;
  let debugAt = 0;
  let lastCarve = -1;
  let previous = sim.snapshot();
  let actionMessage = '', actionUntil = 0;
  const BEST_KEY = 'apres.bestTime.v1';

  // ---------- image loading ----------
  function imageList() {
    const list = [{ key: 'bg', src: A.base + A.bg.file }];
    Object.keys(A.characters).forEach((k) => list.push({ key: k, src: A.base + A.characters[k].file }));
    Object.keys(A.env).forEach((k) => {
      const e = A.env[k];
      if (e && e.file) list.push({ key: k, src: A.base + e.file });
    });
    return list;
  }
  function loadImages() {
    const list = imageList();
    let done = 0;
    const total = list.length;
    return Promise.all(list.map((it) => new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        images[it.key] = img;
        done++;
        btnStartText.textContent = '雪场准备中… ' + done + '/' + total;
        resolve(true);
      };
      img.onerror = () => {
        console.warn('[apres] image failed:', it.src);
        done++;
        resolve(false);
      };
      img.src = it.src;
    }))).then((oks) => {
      const failed = oks.filter((x) => !x).length;
      if (!images.bg || !images.glide) {
        loadError.textContent = '美术资源加载失败，请通过本地服务器打开（node tools/serve.mjs 5230）。';
        loadError.classList.remove('hidden');
        return;
      }
      loaded = true;
      btnStart.disabled = false;
      btnStartText.textContent = '开始滑行';
      if (failed > 0) console.warn('[apres] fallback sprites for', failed, 'missing assets');
      renderer = new AP.Renderer(canvas, images, viewW);
      fitStage();
    });
  }

  // ---------- stage fit ----------
  let portraitPaused = false;
  let viewW = 1280;
  function fitStage() {
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const aspect = vw / vh;
    viewW = Math.max(1280, Math.round((720 * aspect) * 100) / 100);
    const s = Math.min(vw / viewW, vh / 720);
    const ox = (vw - viewW * s) / 2;
    const oy = (vh - 720 * s) / 2;
    stage.style.width = viewW + 'px';
    stage.style.height = '720px';
    stage.style.transform = 'translate(' + ox.toFixed(2) + 'px,' + oy.toFixed(2) + 'px) scale(' + s.toFixed(5) + ')';
    const canvasEl = $('game');
    if (canvasEl) { canvasEl.style.width = viewW + 'px'; canvasEl.style.height = '720px'; }
    const portrait = vh > vw * 1.05;
    controls.classList.toggle('compact', viewW < 1420);
    document.body.classList.toggle('is-portrait', portrait);
    if (portrait && sim.mode === 'running') {
      portraitPaused = true;
      pauseGame();
    }
    if (renderer) renderer.setViewWidth(viewW);
  }

  // ---------- UI ----------
  function show(el, on) { el.classList.toggle('hidden', !on); }
  function setScreen(name) {
    show(startScreen, name === 'start');
    show(pauseScreen, name === 'pause');
    show(finishScreen, name === 'finish');
    const playing = name === 'playing';
    show(hud, playing || name === 'pause');
    show(controls, playing);
    if (!playing) show(edgeWarning, false);
  }
  function startRun(fresh) {
    if (!loaded) return;
    if (fresh) sim.reset();
    fx.clear();
    finishShown = false;
    lastCarve = -1;
    acc = 0;
    input.clear();
    sim.start();
    previous = sim.snapshot();
    setScreen('playing');
  }
  function restartRun() { startRun(true); }
  function pauseGame() {
    if (!loaded) return;
    if (sim.mode === 'running') {
      sim.mode = 'paused';
      input.clear();
      setScreen('pause');
    }
  }
  function resumeGame() {
    if (sim.mode === 'paused') {
      sim.mode = 'running';
      input.clear();
      setScreen('playing');
    }
  }
  function pauseToggle() {
    if (sim.mode === 'running') pauseGame();
    else if (sim.mode === 'paused') resumeGame();
  }
  function fmtTime(t) { return (Math.round(t * 10) / 10).toFixed(1); }
  function loadBest() {
    try {
      const v = parseFloat(localStorage.getItem(BEST_KEY));
      return isFinite(v) && v > 0 ? v : null;
    } catch (_) { return null; }
  }
  function saveBest(t) {
    try { localStorage.setItem(BEST_KEY, String(t)); } catch (_) {}
  }
  function showFinish(snap) {
    finishShown = true;
    input.clear();
    let best = loadBest();
    if (best === null || snap.time < best) {
      best = snap.time;
      saveBest(best);
    }
    finTime.innerHTML = fmtTime(snap.time) + '<small>s</small>';
    finTop.innerHTML = Math.round(snap.topKmh) + '<small>km/h</small>';
    finCarve.innerHTML = snap.carveCount + '<small>次</small>';
    finBest.innerHTML = fmtTime(best) + '<small>s</small>';
    $('fin-jump').textContent = String(snap.jumpCount);
    $('fin-hits').textContent = String(snap.hitCount);
    $('fin-roll').textContent=String(snap.rollCount);
    $('fin-roll-fails').textContent=String(snap.rollFails);
    setScreen('finish');
  }

  btnStart.addEventListener('click', () => startRun(true));
  $('btn-resume').addEventListener('click', resumeGame);
  $('btn-restart-pause').addEventListener('click', restartRun);
  $('btn-again').addEventListener('click', restartRun);
  $('btn-pause').addEventListener('click', (e) => { e.preventDefault(); pauseToggle(); });
  // prevent buttons from keeping focus/space scrolling; pause click via pointer is fine
  document.querySelectorAll('button').forEach((b) => {
    b.addEventListener('pointerdown', (e) => { if (b.id !== 'btn-start' && b.id !== 'btn-again') e.preventDefault(); }, { passive: false });
  });

  input.bind(stage, {
    onKeyCommand: (cmd) => {
      if (cmd === 'pause') pauseToggle();
      else if (cmd === 'start') {
        if (!loaded) return;
        if (sim.mode === 'ready') startRun(true);
        else if (sim.mode === 'finished') restartRun();
        else if (sim.mode === 'paused') resumeGame();
      } else if (cmd === 'restart') {
        if (loaded) restartRun();
      }
    }
  });

  function updateHud(snap) {
    const dist = Math.floor(Math.min(AP.CONST.COURSE_LEN, snap.s));
    const speed = Math.round(snap.kmh);
    if (hudDist.textContent !== String(dist)) hudDist.textContent = String(dist);
    if (hudSpeed.textContent !== String(speed)) hudSpeed.textContent = String(speed);
    const pct = (snap.progress * 100).toFixed(1) + '%';
    if (hudProgressFill.style.width !== pct) {
      hudProgressFill.style.width = pct;
      hudProgressDot.style.left = pct;
    }
    if (snap.carveCount !== lastCarve) {
      lastCarve = snap.carveCount;
      hudCarve.textContent = '换刃 × ' + snap.carveCount;
      hudCarve.classList.toggle('is-on', snap.carveCount > 0);
    }
    hud.classList.toggle('is-boosting', !!(snap.input.tuck && snap.mode === 'running'));
    hud.classList.toggle('is-braking', !!(snap.input.brake && snap.mode === 'running'));
    edgeWarning.classList.toggle('hidden', !(snap.offPiste && snap.mode === 'running'));
    const hint = $('action-hint');
    let message = snap.height > 0.12 ? '腾空 · 松开压低舒展落地' : '';
    if(snap.rollState==='preparing')message='翻滚准备 · 蹬地收身';
    if(snap.rollState==='spinning')message='侧滚中 · 松开压低，伸展准备落地';
    if(snap.rollState==='recovering')message='接触雪面 · 稳住姿态后恢复操控';
    if(snap.prone>.45&&snap.rollState==='idle')message='匍匐贴板 · 转向减弱，松手起身';
    if(snap.standBlocked)message='飘带下保持低姿态 · 离开后再起跳';
    if (!message && snap.mode === 'running') {
      const next = snap.decor.obstacles.find(o => o.s > snap.s && o.s - snap.s < Math.max(24, snap.v * 2.5));
      if (next) message = ({
        low_banner: '前方飘带 · 按住压低，或从两侧绕行',
        rock: '前方雪岩 · 左右绕行，或跳跃越过',
        fence: '前方木栅栏 · 绕开或跳跃越过',
        ice_patch: '前方冰面 · 绕开或跳过，别在上面转向'
      })[next.type] || '前方障碍 · 绕行或跳过';
    }
    if (performance.now() < actionUntil) message = actionMessage;
    hint.textContent = message;
    hint.classList.toggle('hidden', !message || snap.mode !== 'running');
  }

  function updateDebug(dt, snap) {
    fpsSmooth = fpsSmooth * 0.92 + (dt > 0 ? (1 / dt) : 60) * 0.08;
    const now = performance.now();
    if (now < debugAt) return;
    debugAt = now + 140;
    const i = input.snapshot();
    debugEl.textContent =
      'fps ' + fpsSmooth.toFixed(0) +
      ' | ' + snap.mode +
      '\ns ' + snap.s.toFixed(1) + ' / ' + AP.CONST.COURSE_LEN +
      '  v ' + snap.v.toFixed(1) + ' m/s (' + snap.kmh.toFixed(0) + ' km/h)' +
      '\nxRel ' + snap.xRel.toFixed(2) + '  steer ' + snap.steer.toFixed(2) + '  off ' + snap.offPiste +
      '\nin L' + (+i.left) + ' R' + (+i.right) + ' T' + (+i.tuck) + ' B' + (+i.brake) +
      '  pose ' + renderer.pose +
      '\nparticles ' + fx.particles.length + '  trail ' + fx.trail.length +
      '  scene ' + AP.CONST.COURSE_LEN + 'm';
  }
  if (DEBUG) debugEl.classList.remove('hidden');

  // ---------- main loop ----------
  function frame(ts) {
    requestAnimationFrame(frame);
    const now = ts / 1000;
    let dt = now - lastTime;
    lastTime = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.1) dt = 0.1;
    if (!loaded || !renderer) return;

    const inp = (sim.mode === 'running') ? input.snapshot() : { left: false, right: false, tuck: false, brake: false };
    if (sim.mode === 'running' || sim.mode === 'finished') {
      acc += dt;
      const step = 1 / 120;
      let guard = 0;
      while (acc >= step && guard++ < 20) {
        previous = sim.snapshot();
        sim.step(step, inp);
        acc -= step;
      }
      if (acc > 0.2) acc = 0;
    }
    const events = sim.drainEvents();
    const snap = sim.mode === 'running' ? AP.interpolate(previous, sim.snapshot(), acc / (1 / 120)) : sim.snapshot();
    snap.decor = sim.decor;
    snap.viewW = renderer.W;
    snap.cx = renderer.cx;
    snap.riderScreen = renderer.project(snap.s, snap.xRel, snap);
    for (const ev of events) {
      if (ev.type === 'finish') {
        input.clear();
      }
      if (ev.type === 'hit' || ev.type === 'clear' || ev.type === 'land' || ev.type === 'slip') {
        actionMessage = ev.type === 'hit' ? '擦碰雪岩 / 栅栏 / 飘带 · 稳住，继续滑行' : ev.type === 'slip' ? '冰面打滑 · 稳住方向！' : ev.type === 'clear' ? '漂亮！顺利通过' : ev.rollResult==='failed'?'落地失衡 · 减速恢复中':ev.rollResult==='clean'?'侧滚一周 · 成功落地':'稳稳落地';
        actionUntil = performance.now() + 1100;
      }
      if(['roll_clean','roll_failed','action_denied'].includes(ev.type)) {
        actionMessage=ev.type==='roll_clean'?'侧滚一周 · 成功落地':ev.type==='roll_failed'?'落地失衡 · 减速恢复中':ev.message;
        actionUntil=performance.now()+1200;
      }
    }
    fx.update(sim.mode === 'paused' ? 0 : dt, snap, events);
    renderer.render(snap, fx, dt);
    updateHud(snap);
    if (DEBUG) updateDebug(dt, snap);
    if (sim.mode === 'finished' && !finishShown && sim.finishAge > 1.15 && !sim.flightActive && sim.rollState==='idle') {
      showFinish(snap);
    }
  }

  window.addEventListener('resize', fitStage);
  window.addEventListener('orientationchange', () => setTimeout(fitStage, 120));
  if (window.visualViewport && window.visualViewport.addEventListener) {
    window.visualViewport.addEventListener('resize', fitStage);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && sim.mode === 'running') pauseGame();
  });

  // test/debug API
  g.APRES_GAME = {
    sim, input, fx,
    get renderer() { return renderer; },
    get loaded() { return loaded; },
    startRun, restartRun, pauseGame, resumeGame, pauseToggle,
    snapshot() { const s = sim.snapshot(); s.decor = sim.decor; return s; }
  };

  fitStage();
  setScreen('start');
  loadImages();
  requestAnimationFrame((ts) => { lastTime = ts / 1000; requestAnimationFrame(frame); });
})(window);
