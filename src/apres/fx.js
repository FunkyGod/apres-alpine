// Après Alpine — snow spray, skid trail, ambient flakes, speed lines, finish confetti
(function (g) {
  const AP = g.APRES = g.APRES || {};
  const C = AP.CONST;

  function rngFactory(seed) {
    let t = seed >>> 0;
    return function () {
      t += 0x6D2B79F5;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }

  class FX {
    constructor() {
      this.rnd = rngFactory(77123);
      this.flakes = [];
      this._initFlakes();
      this.clear();
    }
    _initFlakes() {
      for (let i = 0; i < 46; i++) {
        this.flakes.push({
          x: this.rnd() * 1280,
          y: this.rnd() * 720,
          r: 1.2 + this.rnd() * 2.4,
          vy: 18 + this.rnd() * 52,
          vx: -18 - this.rnd() * 34,
          a: 0.25 + this.rnd() * 0.45,
          ph: this.rnd() * 6.28
        });
      }
    }
    clear() {
      this.particles = [];
      this.trail = [];
      this.confetti = [];
      this.lines = [];
      this.emitAcc = 0;
      this.trailTimer = 0;
      this.flash = 0;
      this.time = 0;
      this.speedAcc = 0;
    }
    riderScreen(snap) {
      return snap.riderScreen || AP.projectGround(snap.s, snap.xRel, snap, { cx: snap.cx || 640 });
    }
    spawnPuff(x, y, vx, vy, size, life, tint) {
      if (this.particles.length > 190) return;
      this.particles.push({
        x, y, vx, vy,
        size, life, maxLife: life,
        alpha: 0.68 + this.rnd() * 0.30,
        tint: tint || 0,
        rot: this.rnd() * 6.28,
        grow: 14 + this.rnd() * 30,
        grav: -20 + this.rnd() * 40
      });
    }
    update(dt, snap, events) {
      dt = Math.min(Math.max(dt || 0, 0), 0.05);
      this.time += dt;
      const r = this.rnd;
      const vw = snap.viewW || 1280, cx = snap.cx || 640;

      // finish confetti
      if (events) {
        for (const ev of events) {
          if (ev.type === 'land' || ev.type === 'hit') {
            const at = this.riderScreen(snap);
            for (let j = 0; j < 24; j++) this.spawnPuff(at.x + (r() - 0.5) * 95, at.y,
              (r() - 0.5) * 240, -25 - r() * 100, 4 + r() * 9, 0.35 + r() * 0.3, j % 4 === 0);
          }
          if (ev.type === 'finish') {
            this.flash = 1;
            const cols = ['#F3E3C6', '#397F89', '#DC756C', '#B9A3CC', '#E9BB59', '#85405D'];
            for (let i = 0; i < 86; i++) {
              this.confetti.push({
                x: r() * vw, y: -30 - r() * 260,
                vx: (r() - 0.5) * 130, vy: 100 + r() * 220,
                w: 7 + r() * 9, h: 5 + r() * 6,
                rot: r() * 6.28, spin: (r() - 0.5) * 9,
                color: cols[(i + ((r() * 6) | 0)) % cols.length],
                life: 2.6 + r() * 1.4, sway: r() * 6.28
              });
            }
          }
        }
      }

      // trail + spray (running only)
      if (snap.mode === 'running') {
        const steer = snap.visualSteer === undefined ? snap.steer : snap.visualSteer;
        const brake = !!snap.input.brake;
        const tuck = !!snap.input.tuck;
        const vRatio = Math.min(1.2, snap.v / 26);
        const carving = Math.abs(steer) > 0.22;
        const off = snap.offPiste;

        // skid trail points (world space)
        this.trailTimer -= dt;
        if (this.trailTimer <= 0 && snap.grounded) {
          this.trailTimer = 0.055;
          const absX = AP.TRACK.center(snap.s) + snap.xRel;
          const strength = brake ? 1.0 : (carving ? 0.78 : (off ? 0.7 : 0.30));
          this.trail.push({ s: snap.s, x: absX, strength, age: 0 });
          if (this.trail.length > 160) this.trail.shift();
        }

        // spray emission
        const rs = this.riderScreen(snap);
        let intensity = 0;
        if (brake) intensity += 1.35;
        if (carving) intensity += 0.55 * (0.45 + vRatio) * Math.min(1, Math.abs(steer) / 0.7);
        if (off) intensity += 1.0;
        if (snap.v > 20) intensity += (snap.v - 20) / 12 * 0.35;
        if (intensity > 0.02 && snap.grounded) {
          this.emitAcc += intensity * 110 * dt;
          let guard = 0;
          while (this.emitAcc >= 1 && guard++ < 12) {
            this.emitAcc -= 1;
            let dx = 0, vx0 = 0;
            if (brake) {
              const side = r() < 0.5 ? -1 : 1;
              dx = side * (28 + r() * 18); vx0 = side * (80 + r() * 170);
            } else if (carving) {
              const side = steer < 0 ? 1 : -1; // spray opposite to lean (outside edge)
              dx = side * (24 + r() * 16); vx0 = side * (55 + r() * 130);
            } else if (off) {
              const side = snap.xRel < 0 ? -1 : 1;
              dx = side * 26; vx0 = side * (70 + r() * 120);
            } else {
              dx = (r() - 0.5) * 34; vx0 = (r() - 0.5) * 45;
            }
            const size = 5 + r() * (brake ? 18 : 12);
            this.spawnPuff(rs.x + dx, rs.y + 6 + r() * 22, vx0 * 1.15, 55 + r() * 170 + snap.v * 2.4, size, 0.38 + r() * 0.55, r() < 0.24 ? 1 : 0);
          }
        }
      }

      // age trail
      for (const p of this.trail) p.age += dt;
      this.trail = this.trail.filter((p) => p.age < 4.2 && p.s > snap.s - 1.75);

      // particles
      for (const p of this.particles) {
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= Math.max(0, 1 - 1.6 * dt);
        p.vy += p.grav * dt * 0.3;
        p.size += p.grow * dt;
        p.rot += dt * 2;
      }
      this.particles = this.particles.filter((p) => p.life > 0 && p.y < 800 && p.x > -120 && p.x < 1400);

      // ambient flakes
      for (const f of this.flakes) {
        f.ph += dt * 1.7;
        f.x += (f.vx - snap.v * 3.2 * (f.r / 3.4) - Math.sin(f.ph) * 12) * dt;
        f.y += (f.vy + snap.v * 2.2) * dt;
        if (f.x < -20) { f.x = vw + 20; f.y = r() * 700; }
        if (f.y > 740) { f.y = -20; f.x = r() * (vw + 40); }
      }

      // speed lines
      const speedInfo = snap.v > 16.5 ? (snap.v - 16.5) / 12 : 0;
      const wantLines = Math.round(speedInfo * 14);
      while (this.lines.length < wantLines) {
        const side = this.lines.length % 2 === 0 ? -1 : 1;
        this.lines.push({
          side, frac: r(), y: r() * 760 - 40,
          len: 30 + r() * 55,
          sp: 520 + r() * 520,
          a: 0.16 + r() * 0.24,
          w: 1.4 + r() * 2.2
        });
      }
      if (this.lines.length > wantLines) this.lines.length = wantLines;
      for (const ln of this.lines) {
        ln.y += (ln.sp + snap.v * 22) * dt;
        ln.x = ln.side < 0 ? 20 + ln.frac * 180 : vw - 20 - ln.frac * 180;
        if (ln.y > 760) { ln.y = -60; ln.frac = r(); ln.side = r() < 0.5 ? -1 : 1; }
      }

      // confetti
      for (const c of this.confetti) {
        c.life -= dt;
        c.x += (c.vx + Math.sin(c.sway + (2.6 - c.life) * 3.2) * 36) * dt;
        c.y += c.vy * dt;
        c.vy += 70 * dt;
        c.rot += c.spin * dt;
      }
      this.confetti = this.confetti.filter((c) => c.life > 0 && c.y < 800);

      if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 1.8);
    }
  }
  AP.FX = FX;
})(window);
