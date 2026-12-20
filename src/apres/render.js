// Après Alpine — 2D pseudo-3D slope renderer
(function (g) {
  const AP = g.APRES = g.APRES || {};
  const CONST = AP.CONST, TRACK = AP.TRACK;

  const PINE_HEIGHT = { pine_tall: 10.6, pine_mid: 7.1, pine_small: 4.5 };
  const PROP_HEIGHT = { flag_gate: 2.55, snow_boulder: 1.95 };

  class Renderer {
    constructor(canvas, images, viewWidth) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.images = images;
      this.time = 0;
      this.renderScale = 1;
      this.W = viewWidth || 1280;
      this.cx = this.W / 2;
      this._resize();
      this.snowPattern = null;
      try { this.snowPattern = this.ctx.createPattern(images.snow_tile, 'repeat'); } catch (_) {}
      this.pose = 'glide';
    }
    setViewWidth(w) {
      this.W = Math.max(1280, w || 1280);
      this.cx = this.W / 2;
      this.canvas.style.width = this.W + 'px';
      this.canvas.style.height = '720px';
      this._forceResize = true;
      this._resize();
    }
    _resize() {
      const dpr = Math.min(2, Math.max(1, g.devicePixelRatio || 1));
      const rs = Math.max(1, Math.min(2, dpr));
      const tw = Math.round(this.W * rs), th = Math.round(720 * rs);
      if (this._forceResize || this.canvas.width !== tw || this.canvas.height !== th) {
        this._forceResize = false;
        this.renderScale = rs;
        this.canvas.width = tw;
        this.canvas.height = th;
      }
    }
    onResize() { this._resize(); }

    // ---------- projection shared with sim constants ----------
    // Depth is measured from a camera Z_RIDER behind the rider (rider world s = snap.s).
    // So at the rider's world s the depth equals Z_RIDER and screen y = 560.
    project(sAbs, latAbs, snap) {
      const z = sAbs - snap.s + CONST.Z_RIDER;
      if (z < 0.5) return null;
      const px = CONST.K / z;
      const y = CONST.HY + CONST.SPAN * CONST.Z_NEAR / z;
      const cc = this.cx + (TRACK.center(sAbs) - TRACK.center(snap.s)) * px;
      return { x: cc + latAbs * px, y, px, z, cc };
    }
    _trackSlices(snap) {
      const out = [];
      const N = 58;
      const zNear = CONST.Z_NEAR, zFar = CONST.Z_FAR;
      const cRef = TRACK.center(snap.s);
      const camS = snap.s - CONST.Z_RIDER;
      for (let i = 0; i <= N; i++) {
        const z = zNear * Math.pow(zFar / zNear, i / N);
        const s = camS + z;
        const px = CONST.K / z;
        const y = CONST.HY + CONST.SPAN * zNear / z;
        const cc = this.cx + (TRACK.center(s) - cRef) * px;
        const half = TRACK.half(s);
        out.push({ s, z, px, y, cc, half, left: cc - half * px, right: cc + half * px, ol: cc - (half + 1.75) * px, or: cc + (half + 1.75) * px });
      }
      return out;
    }

    // ---------- background & slope ----------
    _drawBackground(ctx, snap) {
      const img = this.images.bg;
      const cover = Math.max(1, this.W / 1280);
      const zoom = cover * 1.04 + Math.min(1, snap.v / 30) * 0.02;
      const ox = -snap.xRel * 2.0 - snap.steer * 5;
      const oy = -Math.sin(this.time * 1.1) * 0.9;
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.translate(this.cx + ox, 360 + oy);
      ctx.scale(zoom, zoom);
      ctx.translate(-640, -360);
      ctx.drawImage(img, 0, 0, 1280, 720);
      ctx.restore();
    }
    _drawSlope(ctx, snap) {
      const slices = this._trackSlices(snap);
      const n = slices.length;
      // outer snowbank band
      ctx.beginPath();
      ctx.moveTo(slices[0].ol, slices[0].y);
      for (let i = 1; i < n; i++) ctx.lineTo(slices[i].ol, slices[i].y);
      for (let i = n - 1; i >= 0; i--) ctx.lineTo(slices[i].or, slices[i].y);
      ctx.closePath();
      const gOut = ctx.createLinearGradient(0, 360, 0, 740);
      gOut.addColorStop(0, '#EAE5F2');
      gOut.addColorStop(0.55, '#E3DDEB');
      gOut.addColorStop(1, '#D8D0E6');
      ctx.fillStyle = gOut;
      ctx.fill();
      ctx.strokeStyle = 'rgba(94,78,116,0.32)';
      ctx.lineWidth = 1.7;
      // edges of snowbank (outer) subtle
      ctx.beginPath();
      ctx.moveTo(slices[0].ol, slices[0].y);
      for (let i = 1; i < n; i++) ctx.lineTo(slices[i].ol, slices[i].y);
      ctx.moveTo(slices[0].or, slices[0].y);
      for (let i = 1; i < n; i++) ctx.lineTo(slices[i].or, slices[i].y);
      ctx.stroke();

      // inner piste
      ctx.beginPath();
      ctx.moveTo(slices[0].left, slices[0].y);
      for (let i = 1; i < n; i++) ctx.lineTo(slices[i].left, slices[i].y);
      for (let i = n - 1; i >= 0; i--) ctx.lineTo(slices[i].right, slices[i].y);
      ctx.closePath();
      const gIn = ctx.createLinearGradient(0, 368, 0, 740);
      gIn.addColorStop(0, '#ECE9F3');
      gIn.addColorStop(0.35, '#F3F1F6');
      gIn.addColorStop(1, '#F8F6F9');
      ctx.fillStyle = gIn;
      ctx.fill();
      const innerPath = new Path2D();
      innerPath.moveTo(slices[0].left, slices[0].y);
      for (let i = 1; i < n; i++) innerPath.lineTo(slices[i].left, slices[i].y);
      for (let i = n - 1; i >= 0; i--) innerPath.lineTo(slices[i].right, slices[i].y);
      innerPath.closePath();

      // snow texture inside piste (scrolls vertically with slope)
      if (this.snowPattern) {
        ctx.save();
        ctx.clip(innerPath);
        ctx.globalAlpha = 0.30;
        const off = (snap.s * 24) % 1024;
        ctx.translate(0, off);
        ctx.fillStyle = this.snowPattern;
        ctx.fillRect(-100, -1024, this.W + 200, 2600);
        ctx.restore();
      }

      // corduroy grooves (constant lateral world offset) + moving dashes
      ctx.save();
      ctx.clip(innerPath);
      ctx.lineCap = 'round';
      for (let k = -13; k <= 13; k++) {
        const u = k * 0.58;
        if (Math.abs(u) > 7.9) continue;
        let started = false;
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const sl = slices[i];
          if (Math.abs(u) > sl.half - 0.35) { started = false; continue; }
          const x = sl.cc + u * sl.px;
          if (!started) { ctx.moveTo(x, sl.y); started = true; } else ctx.lineTo(x, sl.y);
        }
        ctx.strokeStyle = k % 2 === 0 ? 'rgba(132,116,160,0.34)' : 'rgba(146,132,172,0.24)';
        ctx.lineWidth = 1.45;
        ctx.stroke();
      }
      // short white dashes sliding down grooves for speed cue
      const period = 4.6;
      const camS = snap.s - CONST.Z_RIDER;
      const cref = TRACK.center(snap.s);
      const baseDash = Math.floor((camS + CONST.Z_NEAR) / period) * period;
      for (let k = -12; k <= 12; k += 2) {
        const u = k * 0.58;
        for (let d = -1; d < 8; d++) {
          const sd = baseDash + d * period + (k % 4 === 0 ? 0 : 2.1);
          const z0 = sd - camS;
          const z1 = z0 + 0.85;
          if (z0 < CONST.Z_NEAR + 0.05 || z1 > CONST.Z_FAR - 0.5) continue;
          const s0 = sd, s1 = sd + 0.85;
          if (Math.abs(u) > TRACK.half(s0) - 0.5) continue;
          const c0 = TRACK.center(s0) - cref;
          const c1 = TRACK.center(s1) - cref;
          const x0 = this.cx + c0 * (CONST.K / z0) + u * (CONST.K / z0);
          const y0 = CONST.HY + CONST.SPAN * CONST.Z_NEAR / z0;
          const x1 = this.cx + c1 * (CONST.K / z1) + u * (CONST.K / z1);
          const y1 = CONST.HY + CONST.SPAN * CONST.Z_NEAR / z1;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.strokeStyle = 'rgba(255,255,255,0.62)';
          ctx.lineWidth = Math.max(1.1, 2.0 * (z0 / 8));
          ctx.stroke();
        }
      }
      ctx.restore();

      // piste edges
      ctx.strokeStyle = 'rgba(94,78,116,0.42)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(slices[0].left, slices[0].y);
      for (let i = 1; i < n; i++) ctx.lineTo(slices[i].left, slices[i].y);
      ctx.moveTo(slices[0].right, slices[0].y);
      for (let i = 1; i < n; i++) ctx.lineTo(slices[i].right, slices[i].y);
      ctx.stroke();
      // inner white lip highlight
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const sl = slices[i];
        const x = sl.left + 1.6, y = sl.y + 1.2;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      for (let i = n - 1; i >= 0; i--) {
        const sl = slices[i];
        const x = sl.right - 1.6, y = sl.y + 1.2;
        if (i === n - 1) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // horizon haze blending the dynamic slope into the painted backdrop
      ctx.save();
      ctx.translate(this.cx, 384);
      ctx.scale(1, 0.24);
      const rg = ctx.createRadialGradient(0, 0, 8, 0, 0, 300);
      rg.addColorStop(0, 'rgba(244,242,248,0.97)');
      rg.addColorStop(0.55, 'rgba(244,242,248,0.82)');
      rg.addColorStop(1, 'rgba(244,242,248,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(0, 0, 300, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // ---------- props (pines, flags, boulders) ----------
    _collectProps(snap, nearSide) {
      const list = [];
      const push = (item, kind, hM, imgKey) => {
        const z = item.s - snap.s + CONST.Z_RIDER;
        if (z < 2.05 || z > 29.5) return;
        if ((z >= CONST.Z_RIDER) !== nearSide) return;
        const p = this.project(item.s, item.lat, snap);
        if (!p) return;
        const img = this.images[imgKey];
        if (!img) return;
        const hpx = hM * item.scale * p.px;
        const wpx = hpx * (img.width / img.height);
        if (p.x + wpx * 0.6 < -60 || p.x - wpx * 0.6 > 1340) return;
        let alpha = 1;
        if (z > 21) alpha = Math.max(0, Math.min(1, (29.5 - z) / 8.5));
        if (alpha <= 0.01) return;
        list.push({ z, x: p.x, y: p.y, px: p.px, w: wpx, h: hpx, img, flip: item.flip, alpha, kind });
      };
      for (const p of snap.decor.pines) push(p, 'shadow', PINE_HEIGHT[p.type] || 7, p.type);
      for (const b of snap.decor.boulders) push(b, 'shadow', PROP_HEIGHT.snow_boulder, 'snow_boulder');
      for (const f of snap.decor.flags) push(f, 'flag', PROP_HEIGHT.flag_gate, 'flag_gate');
      list.sort((a, b) => b.z - a.z);
      return list;
    }
    _drawProps(ctx, list) {
      for (const o of list) {
        ctx.save();
        ctx.globalAlpha = o.alpha;
        // soft contact shadow
        if (o.kind === 'shadow' && o.z < 16) {
          ctx.save();
          ctx.globalAlpha = o.alpha * 0.18;
          ctx.fillStyle = '#403246';
          ctx.beginPath();
          ctx.ellipse(o.x, o.y - 2, o.w * 0.27, Math.max(2.5, o.w * 0.055), 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.translate(o.x, o.y);
        if (o.flip) ctx.scale(-1, 1);
        ctx.drawImage(o.img, -o.w / 2, -o.h, o.w, o.h);
        ctx.restore();
      }
    }

    // ---------- skid trail ----------
    _drawTrail(ctx, snap, fx) {
      const pts = fx.trail;
      if (!pts || pts.length < 2) return;
      const cref = TRACK.center(snap.s);
      const out = [];
      for (const p of pts) {
        const z = p.s - snap.s + CONST.Z_RIDER;
        if (z < 1.62 || z > 30) continue;
        const px = CONST.K / z;
        out.push({
          x: this.cx + (TRACK.center(p.s) - cref) * px + (p.x - TRACK.center(p.s)) * px,
          y: CONST.HY + CONST.SPAN * CONST.Z_NEAR / z,
          px, strength: p.strength, age: p.age
        });
      }
      if (out.length < 2) return;
      // pts are added oldest -> newest: oldest is farthest behind (smaller z, lower on screen)
      out.sort((a, b) => b.y - a.y);
      let strength = 0, age = 0;
      for (const o of out) { strength += o.strength; age += o.age; }
      strength /= out.length; age /= out.length;
      const fade = Math.max(0, 1 - age / 4.2);
      const basePx = out[out.length - 1].px;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(out[0].x, out[0].y);
      for (let i = 1; i < out.length; i++) ctx.lineTo(out[i].x, out[i].y);
      ctx.strokeStyle = 'rgba(112,95,140,' + (0.42 * fade * (0.45 + strength * 0.55)).toFixed(3) + ')';
      ctx.lineWidth = Math.max(2.2, 0.34 * basePx * (0.45 + strength * 0.6));
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(out[0].x, out[0].y - 0.8);
      for (let i = 1; i < out.length; i++) ctx.lineTo(out[i].x, out[i].y - 0.8);
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.75 * fade * Math.min(1, strength * 1.1)).toFixed(3) + ')';
      ctx.lineWidth = Math.max(1.2, 0.11 * basePx);
      ctx.stroke();
      ctx.restore();
    }

    // ---------- rider ----------
    _pickPose(snap) {
      if (snap.mode === 'ready' || snap.mode === 'paused') return 'glide';
      if (snap.mode === 'finished') return snap.finishAge > 0.12 ? 'finish' : 'glide';
      if (snap.input && snap.input.brake) return 'brake';
      if (snap.input && snap.input.tuck) return 'tuck';
      if (snap.steer < -0.28) return 'carve_left';
      if (snap.steer > 0.28) return 'carve_right';
      return 'glide';
    }
    _drawRider(ctx, snap, time) {
      const pose = this._pickPose(snap);
      this.pose = pose;
      const meta = g.APRES_ASSETS.characters[pose] || g.APRES_ASSETS.characters.glide;
      const img = this.images[pose] || this.images.glide;
      if (!img) return;
      const s = 0.5; // char2x is half master; draw at 0.5 => 0.25 of master
      const rx = this.cx + snap.xRel * 33.4;
      const speedNorm = Math.min(1, snap.v / 28);
      const bob = Math.sin(time * (7 + speedNorm * 6)) * (0.6 + speedNorm * 1.4) * (snap.mode === 'running' ? 1 : 0.3);
      const ry = 560 + bob;
      // ground shadow
      const shW = 86 + Math.abs(snap.steer) * 12;
      const grad = ctx.createRadialGradient(rx, 563, 4, rx, 563, shW);
      grad.addColorStop(0, 'rgba(60,48,72,0.34)');
      grad.addColorStop(0.6, 'rgba(64,50,70,0.18)');
      grad.addColorStop(1, 'rgba(64,50,70,0)');
      ctx.save();
      ctx.translate(rx, 566);
      ctx.scale(1, 0.24);
      ctx.translate(-rx, -566);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(rx, 566, shW, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      let rot = snap.steer * 0.055 + snap.edgeRatio * 0.018;
      if (pose === 'brake') rot *= 0.3;
      let squashY = 1, offX = 0, offY = 0;
      if (pose === 'tuck') { squashY = 0.995; offY = 2; }
      if (snap.offPiste) { rot += (snap.xRel < 0 ? -1 : 1) * 0.04; offY += 3; }
      // pose-switch little bounce
      if (this._lastPose && this._lastPose !== pose) this._poseSwitchT = 0.14;
      this._lastPose = pose;
      if (this._poseSwitchT > 0) {
        this._poseSwitchT = Math.max(0, this._poseSwitchT - 1 / 60);
        offY += Math.sin((this._poseSwitchT / 0.14) * Math.PI) * 2.4;
      }
      const ax = meta.anchor[0], ay = meta.anchor[1];
      ctx.save();
      ctx.translate(rx + offX, ry + offY);
      ctx.rotate(rot);
      ctx.scale(1, squashY);
      ctx.drawImage(img, -ax * s, -ay * s, meta.w * s, meta.h * s);
      ctx.restore();
    }

    // ---------- fx ----------
    _drawFX(ctx, snap, fx) {
      // snow spray puffs
      for (const p of fx.particles) {
        const a = Math.max(0, p.life / p.maxLife);
        ctx.save();
        ctx.globalAlpha = Math.min(0.9, p.alpha * a);
        ctx.fillStyle = p.tint ? '#D8D0E6' : '#FFFFFF';
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.size * 0.9, p.size * 0.62, p.rot * 0.25, 0, Math.PI * 2);
        ctx.fill();
        if (!p.tint) {
          ctx.globalAlpha = Math.min(0.8, p.alpha * a * 0.65);
          ctx.fillStyle = '#D9D1E7';
          ctx.beginPath();
          ctx.ellipse(p.x + p.size * 0.25, p.y + p.size * 0.22, p.size * 0.55, p.size * 0.34, p.rot * 0.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      // ambient snow
      for (const f of fx.flakes) {
        ctx.globalAlpha = f.a;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      // speed lines at screen edges
      for (const ln of fx.lines) {
        const grd = ctx.createLinearGradient(ln.x, ln.y - ln.len, ln.x, ln.y);
        grd.addColorStop(0, 'rgba(255,255,255,0)');
        grd.addColorStop(0.5, 'rgba(255,255,255,' + ln.a.toFixed(3) + ')');
        grd.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.strokeStyle = grd;
        ctx.lineWidth = ln.w;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ln.x, ln.y - ln.len);
        ctx.lineTo(ln.x, ln.y);
        ctx.stroke();
      }
      // confetti
      for (const c of fx.confetti) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.4);
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
        ctx.restore();
      }
      // finish flash (soft, no strobe)
      if (fx.flash > 0) {
        ctx.save();
        ctx.globalAlpha = fx.flash * 0.22;
        ctx.fillStyle = '#FFF7EA';
        ctx.fillRect(0, 0, this.W, 720);
        ctx.restore();
      }
    }
    _drawVignette(ctx) {
      const grd = ctx.createRadialGradient(this.cx, 400, 280 * (this.W / 1280), this.cx, 400, 780 * (this.W / 1280));
      grd.addColorStop(0, 'rgba(64,50,70,0)');
      grd.addColorStop(0.8, 'rgba(64,50,70,0.06)');
      grd.addColorStop(1, 'rgba(64,50,70,0.17)');
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, this.W, 720);
    }

    render(snap, fx, dt) {
      this.time += dt || 0;
      this._resize();
      const ctx = this.ctx;
      const rs = this.renderScale;
      ctx.setTransform(rs, 0, 0, rs, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.clearRect(0, 0, 1280, 720);

      this._drawBackground(ctx, snap);
      this._drawSlope(ctx, snap);
      this._drawTrail(ctx, snap, fx);
      const farProps = this._collectProps(snap, true);
      this._drawProps(ctx, farProps);
      this._drawRider(ctx, snap, this.time);
      const nearProps = this._collectProps(snap, false);
      this._drawProps(ctx, nearProps);
      this._drawFX(ctx, snap, fx);
      this._drawVignette(ctx);
    }
  }
  AP.Renderer = Renderer;
})(window);
