// One projected snowfield. Artwork supplies the distant skyline and billboards;
// all traversable terrain, contact points, trails and props share projectGround.
(function (g) {
  const AP = g.APRES, C = AP.CONST, T = AP.TRACK;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  class Renderer {
    constructor(canvas, images, width) {
      this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.images = images;
      this.W = width || 1280; this.cx = this.W / 2; this.time = 0;
      this.camera = { cx: this.cx, lat: 0, heading: T.heading(0) * 0.6 };
      this.pose = 'glide'; this.weights = { glide: 1 }; this.contact = null;
      this.riderLayer = document.createElement('canvas');
      this.riderLayer.width = 700; this.riderLayer.height = 550;
      this._resize();
    }
    _resize() {
      this.renderScale = Math.min(2, Math.max(1, g.devicePixelRatio || 1));
      const w = Math.round(this.W * this.renderScale), h = Math.round(720 * this.renderScale);
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w; this.canvas.height = h;
      }
    }
    setViewWidth(width) {
      this.W = Math.max(1280, width); this.cx = this.W / 2; this.camera.cx = this.cx;
      this.canvas.style.width = this.W + 'px'; this.canvas.style.height = '720px'; this._resize();
    }
    onResize() { this._resize(); }
    project(s, lat, snap) { return AP.projectGround(s, lat, snap, this.camera); }
    _background(ctx, snap) {
      ctx.fillStyle = '#47AAB7'; ctx.fillRect(0, 0, this.W, 720);
      // Only the distant mountains/sky are a painting. Its old static piste
      // and foreground are never used as a second terrain underneath the game.
      const drift = -this.camera.heading * 75 - this.camera.lat * 1.8;
      ctx.drawImage(this.images.bg, 0, 0, 1280, 310, -60 + drift, 0, this.W + 120, 346);
      const snow = ctx.createLinearGradient(0, 300, 0, 720);
      snow.addColorStop(0, 'rgba(236,234,243,0)');
      snow.addColorStop(0.07, 'rgba(236,234,243,0.80)');
      snow.addColorStop(0.105, '#ECEAF3'); snow.addColorStop(1, '#F7F5F8');
      ctx.fillStyle = snow; ctx.fillRect(0, 300, this.W, 420);
    }
    _slices(snap) {
      const result = [];
      // Far to near, equal screen-depth subdivisions: stable foreground detail.
      for (let i = 0; i <= 84; i++) {
        const z = C.Z_NEAR * Math.pow(C.Z_FAR / C.Z_NEAR, 1 - i / 84);
        const s = snap.s - C.Z_RIDER + z;
        const half = T.half(s);
        result.push({ s, z, half, p: this.project(s, 0, snap),
          left: this.project(s, -half, snap), right: this.project(s, half, snap) });
      }
      return result;
    }
    _ground(ctx, snap) {
      const slices = this._slices(snap);
      // Low-contrast groomed snow, part of the same snowfield, not a raised road.
      ctx.beginPath();
      slices.forEach((r, i) => i ? ctx.lineTo(r.left.x, r.left.y) : ctx.moveTo(r.left.x, r.left.y));
      slices.slice().reverse().forEach(r => ctx.lineTo(r.right.x, r.right.y));
      ctx.closePath(); ctx.fillStyle = 'rgba(255,254,255,0.25)'; ctx.fill();
      // Perspective textured slices. Texture coordinates live in WORLD metres;
      // forward motion and turns therefore follow exactly the prop projection.
      const texture = this.images.snow_tile;
      if (texture) {
        ctx.save(); ctx.globalAlpha = 0.13;
        for (let i = 1; i < slices.length; i++) {
          const a = slices[i - 1], b = slices[i];
          const y0 = a.p.y, y1 = b.p.y;
          if (y1 <= y0 || y1 < 326) continue;
          const near = Math.max(y0, 326), height = y1 - near;
          const texY = ((b.s * 29) % texture.height + texture.height) % texture.height;
          const texH = Math.min(texture.height - texY, Math.max(1, (a.s - b.s) * 29));
          const half = 30 * b.p.px;
          ctx.drawImage(texture, 0, texY, texture.width, texH,
            b.p.cc - half, near, half * 2, height + 0.8);
        }
        ctx.restore();
      }
      // Thin groomer grooves across the broad snowfield. No thick outlines,
      // white lips, screen-space scroll or independent horizon patch.
      for (let lateral = -18; lateral <= 18; lateral += 0.46) {
        ctx.beginPath();
        for (let i = 0; i < slices.length; i++) {
          const r = slices[i], p = this.project(r.s, lateral, snap);
          if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
        }
        const inside = Math.abs(lateral) < 8;
        ctx.strokeStyle = inside ? 'rgba(136,121,158,0.18)' : 'rgba(136,121,158,0.08)';
        ctx.lineWidth = inside ? 1.05 : 0.7; ctx.stroke();
      }
      // Sparse snow-grain streaks glued to terrain coordinates, not a video overlay.
      const first = Math.floor((snap.s - 4) / 1.4) * 1.4;
      ctx.lineCap = 'round';
      for (let k = 0; k < 38; k++) {
        const s = first + k * 1.4;
        for (let j = -3; j <= 3; j++) {
          const lat = j * 2.1 + Math.sin(s * 2.3 + j) * 0.25;
          const a = this.project(s, lat, snap), b = this.project(s + 0.16, lat + 0.03, snap);
          if (!a || !b || a.y < 335) continue;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = 'rgba(255,255,255,0.66)'; ctx.lineWidth = Math.max(0.6, a.px * 0.028); ctx.stroke();
        }
      }
      // Local banks and wind drifts are laid on the same terrain, rather than
      // an opaque straight border separating a road from the landscape.
      const firstBank = Math.floor((snap.s - 7) / 7) * 7;
      for (let k = 0; k < 15; k++) {
        const s = firstBank + k * 7;
        for (const side of [-1, 1]) {
          const lat = side * (T.half(s) + 0.9);
          const points = [[s-1,lat], [s+2,lat+side*1.2], [s+5,lat+side*3.0], [s+1,lat+side*4.2]];
          const projected = points.map(p=>this.project(p[0],p[1],snap));
          if (projected.some(p=>!p)) continue;
          ctx.beginPath(); projected.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));
          ctx.closePath();ctx.fillStyle='rgba(181,167,201,0.08)';ctx.fill();
          ctx.beginPath();ctx.moveTo(projected[0].x,projected[0].y);ctx.quadraticCurveTo(projected[1].x,projected[1].y,projected[2].x,projected[2].y);
          ctx.strokeStyle='rgba(155,138,180,0.16)';ctx.lineWidth=1.4;ctx.stroke();
        }
      }
    }
    _trail(ctx, snap, fx) {
      for (let i = 1; i < fx.trail.length; i++) {
        const a = fx.trail[i - 1], b = fx.trail[i];
        if (b.s - a.s > 1.8) continue; // no trail bridging an airborne interval
        const pa = this.project(a.s, a.x - T.center(a.s), snap);
        const pb = this.project(b.s, b.x - T.center(b.s), snap);
        if (!pa || !pb) continue;
        ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y);
        ctx.strokeStyle = 'rgba(126,108,151,' + (0.27 * Math.max(0, 1 - b.age / 4.2)).toFixed(3) + ')';
        ctx.lineWidth = Math.max(1, pb.px * (0.06 + b.strength * 0.08)); ctx.stroke();
      }
    }
    _props(snap) {
      const all = [];
      const add = (item, key, metres, kind) => {
        const p = this.project(item.s, item.lat, snap);
        if (!p || p.z < C.Z_NEAR || p.z > C.Z_FAR) return;
        const image = this.images[key];
        const h = metres * (item.scale || 1) * p.px;
        const w = (kind === 'banner' || kind === 'fence') ? item.radius * 2 * p.px : h * image.width / image.height;
        if (p.x + w / 2 < -80 || p.x - w / 2 > this.W + 80) return;
        all.push({ item, p, image, h, w, kind });
      };
      for (const item of snap.decor.pines) add(item, item.type, { pine_tall: 10.6, pine_mid: 7.1, pine_small: 4.5 }[item.type], 'pine');
      for (const item of snap.decor.flags) add(item, 'flag_gate', 2.8, 'flag');
      for (const item of snap.decor.boulders) add(item, 'snow_boulder', 1.4, 'rock');
      for (const item of snap.decor.obstacles) {
        if (item.type === 'ice_patch') continue; // ground decal, drawn before props/rider
        if (item.type === 'rock') add(item, 'snow_boulder', 1.15, 'obstacle');
        else if (item.type === 'low_banner') add(item, 'snow_boulder', 3.8, 'banner');
        else if (item.type === 'fence') add(item, 'snow_boulder', 1.05, 'fence');
      }
      return all.sort((a, b) => b.p.z - a.p.z);
    }
    _icePatches(ctx, snap) {
      for (const item of snap.decor.obstacles) {
        if (item.type !== 'ice_patch') continue;
        const center = this.project(item.s, item.lat, snap);
        if (!center) continue;
        // Organic ice sheet outline in world space (oval with a slightly wavy rim).
        const pts = [];
        const N = 18;
        for (let i = 0; i < N; i++) {
          const a = (i / N) * Math.PI * 2;
          const s = item.s + Math.cos(a) * 1.9;
          const lat = item.lat + Math.sin(a) * item.radius * (1 + 0.06 * Math.sin(a * 3 + item.s * 0.7));
          const q = this.project(s, lat, snap);
          if (q) pts.push(q);
        }
        if (pts.length < 8) continue;
        if (pts.every((q) => q.x < -40) || pts.every((q) => q.x > this.W + 40)) continue;
        const alpha = clamp((C.Z_FAR - center.z) / 42, 0, 1);
        if (alpha <= 0.01) continue;
        ctx.save(); ctx.globalAlpha = alpha;
        ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.closePath();
        const g = ctx.createLinearGradient(0, center.y - 0.6 * center.px, 0, center.y + 0.6 * center.px);
        g.addColorStop(0, 'rgba(212,240,250,0.88)');
        g.addColorStop(0.5, 'rgba(166,219,241,0.84)');
        g.addColorStop(1, 'rgba(203,234,247,0.90)');
        ctx.fillStyle = g; ctx.fill();
        ctx.strokeStyle = 'rgba(64,116,146,0.48)'; ctx.lineWidth = Math.max(1.2, center.px * 0.05); ctx.stroke();
        // Inner snow lip so the sheet sits in the terrain rather than on top of it.
        ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = Math.max(1, center.px * 0.035);
        ctx.save(); ctx.clip();
        const line = (ds0, dl0, ds1, dl1, style, width) => {
          const a = this.project(item.s + ds0, item.lat + dl0, snap);
          const b = this.project(item.s + ds1, item.lat + dl1, snap);
          if (!a || !b) return;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = style; ctx.lineWidth = Math.max(1, center.px * width); ctx.lineCap = 'round'; ctx.stroke();
        };
        line(-1.0, -0.55, -0.15, -0.15, 'rgba(255,255,255,0.78)', 0.06);
        line(-0.2, 0.35, 0.75, 0.55, 'rgba(255,255,255,0.72)', 0.055);
        line(0.5, -0.75, 1.25, -0.45, 'rgba(255,255,255,0.62)', 0.05);
        line(-0.3, -0.25, 0.15, 0.05, 'rgba(70,124,156,0.45)', 0.022);
        line(0.15, 0.05, 0.0, 0.45, 'rgba(70,124,156,0.45)', 0.022);
        line(0.7, 0.1, 1.1, 0.2, 'rgba(70,124,156,0.38)', 0.02);
        ctx.restore();
        ctx.restore();
      }
    }
    _prop(ctx, obj) {
      const { p, w, h, item, kind } = obj;
      ctx.save(); ctx.globalAlpha = clamp((C.Z_FAR - p.z) / 45, 0, 1);
      if (kind === 'banner') {
        // Draped low fabric lane; side bypass always remains open.
        const a = this.project(item.s, item.lat - item.radius, this.snap);
        const b = this.project(item.s, item.lat + item.radius, this.snap);
        const topA = a.y - 1.98 * a.px, topB = b.y - 1.98 * b.px;
        ctx.lineWidth = Math.max(1.2, p.px * 0.055); ctx.strokeStyle = '#85656C'; ctx.lineCap='round';
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x, topA-0.15*a.px);
        ctx.moveTo(b.x, b.y); ctx.lineTo(b.x, topB-0.15*b.px); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(a.x, topA); ctx.lineTo(b.x, topB);
        ctx.lineTo(b.x, b.y - 1.56 * b.px); ctx.quadraticCurveTo(p.x, p.y - 1.5 * p.px, a.x, a.y - 1.56 * a.px);
        ctx.closePath(); ctx.fillStyle = '#85405D'; ctx.fill();
        ctx.lineWidth=Math.max(1,p.px*0.018);ctx.strokeStyle='#56334D';ctx.stroke();
        ctx.beginPath();ctx.moveTo(a.x+0.12*a.px,topA+0.08*a.px);ctx.lineTo(b.x-0.12*b.px,topB+0.08*b.px);
        ctx.strokeStyle='#F3E3C6';ctx.setLineDash([Math.max(2,p.px*0.10),Math.max(1,p.px*0.08)]);ctx.stroke();ctx.setLineDash([]);
        if (p.z < 38) {
          ctx.fillStyle = '#F3E3C6'; ctx.font = 'bold ' + Math.max(10, Math.min(20, p.px * 0.8)) + 'px sans-serif';
          ctx.textAlign = 'center'; ctx.fillText('压低通过 ↓', p.x, p.y - 1.68 * p.px);
        }
      } else if (kind === 'fence') {
        // Low wooden snow fence: jump over or steer around.
        const a = this.project(item.s, item.lat - item.radius, this.snap);
        const b = this.project(item.s, item.lat + item.radius, this.snap);
        const postH = 1.0 * item.scale; // world metres
        const topA = a.y - postH * a.px, topB = b.y - postH * b.px;
        ctx.fillStyle = 'rgba(110,92,133,0.16)';
        ctx.beginPath(); ctx.ellipse(p.x, p.y + 1, Math.abs(b.x - a.x) * 0.52, Math.max(2, p.px * 0.22), 0, 0, Math.PI * 2); ctx.fill();
        // posts
        ctx.lineCap = 'round';
        for (const [pt, top] of [[a, topA], [b, topB]]) {
          ctx.beginPath(); ctx.moveTo(pt.x, pt.y); ctx.lineTo(pt.x, top - 0.08 * pt.px);
          ctx.strokeStyle = '#403246'; ctx.lineWidth = Math.max(2, pt.px * 0.16); ctx.stroke();
          ctx.strokeStyle = '#B27C5C'; ctx.lineWidth = Math.max(1.2, pt.px * 0.10); ctx.stroke();
          ctx.fillStyle = '#F7F5F8';
          ctx.beginPath(); ctx.ellipse(pt.x, top - 0.10 * pt.px, Math.max(1.5, pt.px * 0.12), Math.max(1, pt.px * 0.055), 0, 0, Math.PI * 2); ctx.fill();
        }
        // two planks with snow caps + coral warning block
        for (const frac of [0.78, 0.42]) {
          const yA = a.y - postH * frac * a.px, yB = b.y - postH * frac * b.px;
          ctx.beginPath(); ctx.moveTo(a.x, yA); ctx.lineTo(b.x, yB);
          ctx.strokeStyle = '#403246'; ctx.lineWidth = Math.max(2.2, p.px * 0.17); ctx.stroke();
          ctx.strokeStyle = '#C99A72'; ctx.lineWidth = Math.max(1.3, p.px * 0.11); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(a.x, yA - 0.085 * a.px); ctx.lineTo(b.x, yB - 0.085 * b.px);
          ctx.strokeStyle = '#F7F5F8'; ctx.lineWidth = Math.max(1, p.px * 0.055); ctx.stroke();
        }
        // coral diamond marker at the center of the upper plank
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - postH * 0.78 * p.px;
        const r = Math.max(1.8, p.px * 0.13);
        ctx.beginPath(); ctx.moveTo(mx, my - r); ctx.lineTo(mx + r, my); ctx.lineTo(mx, my + r); ctx.lineTo(mx - r, my); ctx.closePath();
        ctx.fillStyle = '#DC756C'; ctx.fill(); ctx.strokeStyle = '#403246'; ctx.lineWidth = Math.max(1, p.px * 0.03); ctx.stroke();
      } else {
        // Small elongated ground shadow. There is no white snow-disc sprite.
        ctx.fillStyle = 'rgba(110,92,133,0.14)';
        ctx.beginPath(); ctx.ellipse(p.x + w * 0.12, p.y, w * 0.42, Math.max(1, w * 0.05), -0.1, 0, Math.PI * 2); ctx.fill();
        ctx.translate(p.x, p.y); if (item.flip) ctx.scale(-1, 1);
        ctx.drawImage(obj.image, -w / 2, -h, w, h);
      }
      ctx.restore();
    }
    _targetPose(snap) {
      const steer = snap.visualSteer === undefined ? snap.steer : snap.visualSteer;
      if(snap.rollState==='spinning')return snap.rollTuck>.5?'roll_tuck':'glide';
      if(snap.rollState==='recovering')return 'roll_tuck';
      if (snap.mode === 'finished') return 'finish';
      if(snap.prone>.5)return 'prone';
      if(snap.rollState==='preparing')return 'tuck';
      if (snap.height > 0.05 || snap.crouch > 0.48) return 'tuck';
      if (snap.input.brake) return 'brake';
      if (steer < -0.55 || (this.pose === 'carve_left' && steer < -0.18)) return 'carve_left';
      if (steer > 0.55 || (this.pose === 'carve_right' && steer > 0.18)) return 'carve_right';
      return 'glide';
    }
    _rider(ctx, snap, dt) {
      this.pose = this._targetPose(snap);
      const steer = snap.visualSteer === undefined ? snap.steer : snap.visualSteer;
      const ground = this.project(snap.s, snap.xRel, snap);
      const yaw = -0.42 + steer * 0.55;
      const halfSpan = 0.85; // 1.7 m board, same metres as the terrain and obstacles
      const left = this.project(snap.s - yaw * halfSpan, snap.xRel - halfSpan, snap);
      const right = this.project(snap.s + yaw * halfSpan, snap.xRel + halfSpan, snap);
      const angle = Math.atan2(right.y - left.y, right.x - left.x);
      const airOffset = snap.height * ground.px;
      // Cover the subpixel alpha-envelope residual in ordinary carving; landing
      // compression adds only another half pixel instead of burying the board.
      const sink = snap.grounded ? 1.9 + snap.landing * 0.5 : 0;
      const board = { x: ground.x, y: ground.y - airOffset + sink };
      // Contact shadow follows the same projected board segment. Airborne
      // height only separates the board; the shadow remains on the snow.
      ctx.save(); ctx.translate(ground.x, ground.y + 1.2); ctx.rotate(angle);
      ctx.scale(1, 0.15);
      const radius = halfSpan * ground.px * Math.max(0.55, 1 - snap.height * 0.15);
      const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
      shadow.addColorStop(0, 'rgba(82,65,103,' + (0.35 / (1 + snap.height)).toFixed(3) + ')');
      shadow.addColorStop(1, 'rgba(82,65,103,0)');
      ctx.fillStyle = shadow; ctx.beginPath(); ctx.arc(0, 0, radius, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      const blend = 1 - Math.exp(-18 * dt);
      const rolling=snap.rollState==='spinning'||snap.rollState==='recovering';
      const desired={};
      if(rolling) {
        const compact=snap.rollState==='recovering'?1:snap.rollTuck;
        desired.roll_tuck=compact;desired.glide=1-compact;
      } else if(snap.prone>0) {
        desired.prone=snap.prone;
        const base=this.pose==='prone'?'tuck':this.pose;
        desired[base]=(desired[base]||0)+1-snap.prone;
      } else desired[this.pose]=1;
      for (const key of Object.keys(g.APRES_ASSETS.characters)) {
        this.weights[key] = (this.weights[key] || 0) + ((desired[key]||0) - (this.weights[key] || 0)) * blend;
      }
      let weight = 0;
      for (const key of Object.keys(this.weights)) weight += this.weights[key];
      const contactSegments = [];
      const layer = this.riderLayer.getContext('2d');
      layer.setTransform(1,0,0,1,0,0); layer.clearRect(0,0,700,550);
      layer.globalCompositeOperation = 'lighter';
      for (const [key, value] of Object.entries(this.weights)) {
        if (value < 0.005) continue;
        const meta = g.APRES_ASSETS.characters[key], image = this.images[key];
        if (!image || !meta.contact) continue;
        const contact = meta.contact;
        const sourceAngle = Math.atan2(contact.right[1] - contact.left[1], contact.right[0] - contact.left[0]);
        // At the sides of the slope, perspective changes the board span as
        // well as its angle. A center-only px/m scale lets a raised tip drift
        // into the intended support zone (most visible during a left carve).
        const scale = Math.hypot(right.x-left.x, right.y-left.y)
          * Math.cos(sourceAngle) / contact.boardSpan;
        layer.save(); layer.globalAlpha = value / Math.max(0.001, weight);
        layer.translate(350, 450); layer.rotate(angle - sourceAngle);
        // Lean/squash only perpendicular to the fitted contact line. A plain
        // shear/squash rotates that line during a carve or landing and can
        // lift one end even though the declared center remains grounded.
        const lean = steer * 0.025, squash = 1 - snap.landing * 0.025;
        const slope = Math.tan(sourceAngle);
        layer.transform(1-lean*slope, (1-squash)*slope, lean, squash, 0, 0);
        layer.drawImage(image, -contact.center[0] * scale, -contact.center[1] * scale, meta.w * scale, meta.h * scale);
        layer.restore();
        contactSegments.push({ pose: key, weight: value, scale });
      }
      const rotation=rolling?snap.rollAngle:0, com=C.ROLL_COM_HEIGHT*ground.px;
      if(snap.rollState==='recovering') {
        // Ground reaction acts at the rotating bundle's visible contour,
        // rather than letting a shoulder/head/board clip below the snow.
        const alpha=layer.getImageData(150,130,400,400).data;
        const sin=Math.sin(rotation),cos=Math.cos(rotation),floorSlope=Math.tan(angle);
        let support=-Infinity;
        for(let y=0;y<400;y+=2)for(let x=0;x<400;x+=2)if(alpha[(y*400+x)*4+3]>=160) {
          const dx=x+150-350,dy=y+130-450+com;
          const px=dx*cos-dy*sin,py=dx*sin+dy*cos;
          support=Math.max(support,py-floorSlope*px);
        }
        if(Number.isFinite(support))board.y=ground.y+com-support-.6;
      }
      ctx.save();ctx.translate(board.x,board.y-com);ctx.rotate(rotation);
      ctx.drawImage(this.riderLayer,-350,-450+com);ctx.restore();
      // Tiny snow grains at the board edge fuse it with the actual surface.
      if (snap.grounded) {
        ctx.save(); ctx.translate(ground.x, ground.y + 2); ctx.rotate(angle);
        ctx.fillStyle = '#F7F5F8';
        for (let i = -3; i <= 3; i++) {
          ctx.beginPath(); ctx.ellipse(i * 18, 2 + Math.sin(i * 2.7) * 0.5,
            2.3 + Math.abs(steer) * 1.5, 1.1, 0, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }
      this.contact = { ground, board, airOffset, grounded: snap.grounded,
        gap: ground.y - board.y, angle, rollAngle:rotation,comHeight:com,segments: contactSegments };
    }
    _effects(ctx, snap, fx) {
      for (const p of fx.particles) {
        ctx.globalAlpha = clamp(p.life / p.maxLife * p.alpha, 0, 0.78);
        ctx.fillStyle = p.tint ? '#D5CDDF' : '#FFFFFF';
        ctx.beginPath(); ctx.ellipse(p.x, p.y, p.size * 0.7, p.size * 0.4, p.rot * 0.15, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      for (const p of fx.lines) {
        ctx.strokeStyle = 'rgba(255,255,255,' + (p.a * 0.65).toFixed(3) + ')';
        ctx.lineWidth = p.w; ctx.beginPath(); ctx.moveTo(p.x, p.y - p.len); ctx.lineTo(p.x, p.y); ctx.stroke();
      }
      if (snap.hitTimer > 0) {
        ctx.fillStyle = 'rgba(220,117,108,' + (snap.hitTimer * 0.09).toFixed(3) + ')';
        ctx.fillRect(0, 0, this.W, 720);
      }
      for (const p of fx.confetti) {
        ctx.fillStyle = p.color; ctx.fillRect(p.x, p.y, p.w, p.h);
      }
    }
    render(snap, fx, dt) {
      dt = dt || 0; this.time += dt; this.snap = snap;
      if (snap.s < 0.1 || !this.initialized) {
        this.camera.lat = snap.xRel * 0.72; this.camera.heading = T.heading(snap.s) * 0.6; this.initialized = true;
      }
      const follow = 1 - Math.exp(-4 * dt);
      this.camera.lat += (snap.xRel * 0.72 - this.camera.lat) * follow;
      this.camera.heading += (T.heading(snap.s) * 0.6 - this.camera.heading) * follow;
      const ground = this.project(snap.s, snap.xRel, snap);
      snap.riderScreen = ground;
      const ctx = this.ctx; ctx.setTransform(this.renderScale, 0, 0, this.renderScale, 0, 0);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.clearRect(0, 0, this.W, 720);
      this._background(ctx, snap); this._ground(ctx, snap); this._trail(ctx, snap, fx); this._icePatches(ctx, snap);
      const props = this._props(snap);
      for (const prop of props) if (prop.p.z >= C.Z_RIDER) this._prop(ctx, prop);
      this._rider(ctx, snap, dt);
      for (const prop of props) if (prop.p.z < C.Z_RIDER) this._prop(ctx, prop);
      this._effects(ctx, snap, fx);
    }
  }
  AP.Renderer = Renderer;
})(window);
