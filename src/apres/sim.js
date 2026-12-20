// Après Alpine — pure simulation (no DOM). Works in browser + node tests.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.APRES = root.APRES || {};
  root.APRES.Sim = api.Sim;
  root.APRES.TRACK = api.TRACK;
  root.APRES.CONST = api.CONST;
  root.APRES.createDecor = api.createDecor;
  root.APRES.projectGround = api.projectGround;
  root.APRES.interpolate = api.interpolate;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  const CONST = {
    COURSE_LEN: 620,
    START_SPEED: 3.2,
    MAX_SPEED: 32,
    GRAVITY: 9.81,
    MAX_LATERAL_ACCEL: 6.5,
    MAX_LATERAL_JERK: 40,
    MAX_HEADING: 0.42,
    ROLL_I_TUCK: 6,
    ROLL_I_OPEN: 18,
    ROLL_COM_HEIGHT: 0.8,
    ROLL_RADIUS: 1.05,
    // Shared perspective constants consumed by world-render.js and all effects.
    Z_NEAR: 4.0,
    Z_RIDER: 6.8,
    Z_FAR: 180.0,
    HY: 300,
    BOTTOM: 720,
    SPAN: 442,
    PX_PER_M_RIDER: 134,
    K: 134 * 6.8
  };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function smooth(v) { const t=clamp(v,0,1);return t*t*(3-2*t); }
  function wrapAngle(v) { return Math.atan2(Math.sin(v),Math.cos(v)); }
  function rollSupport(angle) {
    return Math.hypot(CONST.ROLL_RADIUS*Math.sin(angle),CONST.ROLL_COM_HEIGHT*Math.cos(angle));
  }

  const TRACK = {
    center(s) { return 6.2 * Math.sin(s / 70) + 3.2 * Math.sin(s / 34 + 0.8) + 1.1 * Math.sin(s / 17 + 2.1); },
    half(s) { return 8.8 + 1.0 * Math.sin(s / 58 + 0.4) + 0.45 * Math.sin(s / 26 + 1.0); },
    grade(s) { return 0.165 + 0.05 * Math.sin(s / 62 + 0.3) + 0.02 * Math.sin(s / 23 + 1.2); },
    height(s, lat) {
      return -0.165 * s + 3.1 * Math.cos(s / 62 + 0.3) + 0.46 * Math.cos(s / 23 + 1.2)
        + 0.014 * lat * Math.sin(s / 48) + 0.003 * lat * lat;
    },
    heading(s) { return (this.center(s + 0.1) - this.center(s - 0.1)) / 0.2; }
  };

  // ONE surface and camera for snow, tracks, props, shadow and board contact.
  function projectGround(s, lat, snap, camera) {
    camera = camera || {};
    const z = s - snap.s + CONST.Z_RIDER;
    if (z < 0.5) return null;
    const px = CONST.K / z;
    const localHeight = TRACK.height(s, lat) - TRACK.height(snap.s, 0)
      + TRACK.grade(snap.s) * (s - snap.s);
    const heading = camera.heading === undefined ? TRACK.heading(snap.s) * 0.6 : camera.heading;
    const cc = (camera.cx || 640) + (TRACK.center(s) - TRACK.center(snap.s)
      - (camera.lat || 0) - heading * (s - snap.s)) * px;
    return { x: cc + lat * px,
      y: CONST.HY + CONST.SPAN * CONST.Z_NEAR / z - localHeight * px,
      px, z, cc };
  }

  function interpolate(a, b, t) {
    const out = Object.assign({}, b);
    for (const key of ['s', 'absX', 'v', 'vx', 'ax', 'steer', 'height', 'crouch', 'landing', 'prone', 'rollAngle', 'rollOmega', 'rollTuck']) {
      out[key] = a[key] + (b[key] - a[key]) * clamp(t, 0, 1);
    }
    out.xRel = out.absX - TRACK.center(out.s);
    out.edgeRatio = clamp(out.xRel / TRACK.half(out.s), -1, 1);
    // The visible interpolated height owns the visible contact state. In the
    // final landing step b is grounded while the interpolated pose is not yet.
    out.height = Math.max(0, out.height);
    out.grounded = out.height <= 0.00001 && b.rollState!=='recovering';
    out.boardHeading = Math.atan2(out.vx, Math.max(0.01, out.v));
    out.visualSteer = clamp(out.boardHeading / CONST.MAX_HEADING, -1, 1);
    if(b.rollState==='idle'&&a.rollState==='recovering')out.rollAngle=a.rollAngle+wrapAngle(b.rollAngle-a.rollAngle)*clamp(t,0,1);
    return out;
  }

  function makeRng(seed) {
    let t = seed >>> 0;
    return function () {
      t += 0x6D2B79F5;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createDecor(seed) {
    const rng = makeRng(seed || 20261220);
    const pines = [], flags = [], boulders = [];
    let s = 4;
    while (s < CONST.COURSE_LEN + 90) {
      for (const side of [-1, 1]) {
        if (rng() < 0.9) {
          const lat = side * (TRACK.half(s) + 2.0 + rng() * 6.2);
          const t = rng();
          const type = t < 0.36 ? 'pine_tall' : (t < 0.74 ? 'pine_mid' : 'pine_small');
          pines.push({ s: s + (rng() - 0.5) * 4, lat, type, scale: 0.82 + rng() * 0.48, flip: rng() < 0.5 });
        }
        if (rng() < 0.14) {
          const lat = side * (TRACK.half(s) + 1.3 + rng() * 1.6);
          boulders.push({ s: s + rng() * 7, lat, scale: 0.8 + rng() * 0.7, flip: rng() < 0.5 });
        }
      }
      s += 4.2 + rng() * 4.2;
    }
    let fs = 32, i = 0;
    while (fs < CONST.COURSE_LEN - 12) {
      const side = (i % 2 === 0) ? -1 : 1;
      flags.push({ s: fs, lat: side * (TRACK.half(fs) - 1.35), scale: 0.72 + (i % 2) * 0.07, flip: side > 0 });
      if (i % 2 === 1) flags.push({ s: fs + 3.2, lat: -side * (TRACK.half(fs + 3.2) - 1.45), scale: 0.69, flip: side < 0 });
      fs += 33 + (i % 3) * 4;
      i++;
    }
    // Obstacles: snow boulders, low banners, wooden fences and slippery ice patches.
    // Every obstacle keeps a wide lateral bypass (>=4 m) and obstacles stay >=16 m apart.
    // The course ramps up from single edge obstacles to denser mixed groups.
    const obstacles = [];
    const addObs = (at, lat, type, opt) => {
      opt = opt || {};
      const sc = opt.scale || 1;
      let radius, clearance, top, height;
      if (type === 'rock') { radius = 1.05 * sc; clearance = 1.15 * sc; top = clearance; height = 1.15 * sc; }
      else if (type === 'low_banner') { radius = 2.1 * sc; clearance = 1.5; top = 1.98; height = 3.8; }
      else if (type === 'fence') { radius = 1.45 * sc; clearance = 0.95 * sc; top = clearance; height = 1.05 * sc; }
      else { radius = 1.7 * sc; clearance = 0.42; top = 0; height = 0; } // ice_patch (flat hazard)
      obstacles.push({ id: 'obstacle-' + obstacles.length, s: at, lat, type, radius, clearance, top, scale: sc, height, flip: !!opt.flip });
    };
    // early: one obstacle at a time, generous spacing
    addObs(44, -2.6, 'rock');
    addObs(66, 2.4, 'rock', { scale: 0.95 });
    addObs(92, 0, 'low_banner');
    addObs(116, -3.0, 'rock');
    addObs(138, 2.7, 'fence', { scale: 0.95 });
    addObs(160, 0, 'low_banner');
    addObs(184, -2.4, 'rock', { scale: 1.05 });
    addObs(204, 3.0, 'ice_patch', { scale: 0.9 });
    // middle: mixed types, slightly tighter rhythm
    addObs(226, 2.2, 'rock', { scale: 1.05 });
    addObs(244, -2.4, 'fence');
    addObs(262, 0, 'low_banner');
    addObs(282, 2.8, 'rock', { scale: 1.15 });
    addObs(300, -2.6, 'ice_patch');
    addObs(318, 0, 'low_banner');
    addObs(338, -2.4, 'rock');
    addObs(356, 2.6, 'fence', { scale: 1.05 });
    addObs(376, -2.6, 'ice_patch', { scale: 0.95 });
    addObs(392, 0, 'low_banner');
    // late: bigger rocks and alternating hazards, still with a full safe line
    addObs(410, -2.8, 'rock', { scale: 1.1 });
    addObs(428, 2.4, 'rock');
    addObs(446, 0, 'fence');
    addObs(464, -2.6, 'ice_patch', { scale: 1.05 });
    addObs(482, 2.4, 'rock', { scale: 1.1 });
    addObs(498, 0, 'low_banner');
    addObs(516, -2.8, 'rock', { scale: 1.2 });
    addObs(534, 2.2, 'fence');
    addObs(552, 0, 'low_banner');
    addObs(570, -2.4, 'rock', { scale: 1.05 });
    addObs(588, 2.6, 'ice_patch');
    return { pines, flags, boulders, obstacles };
  }

  class Sim {
    constructor(seed) {
      this.seed = seed || 20261220;
      this.decor = createDecor(this.seed);
      this.reset();
    }
    reset() {
      this.mode = 'ready'; // ready | running | paused | finished
      this.s = 0;
      this.absX = TRACK.center(0);
      this.xRel = 0;
      this.v = CONST.START_SPEED;
      this.vx = 0;
      this.ax = 0;
      this.steer = 0;
      this.time = 0;
      this.topSpeed = 0;
      this.carveCount = 0;
      this.offPiste = false;
      this.finishAge = 0;
      this.lastSteerSign = 0;
      this.noSteerTime = 0;
      this.lastCarveAt = -99;
      this.input = { left: false, right: false, tuck: false, brake: false, jump: false,prone:false,roll:false };
      this.height = 0; this.vy = 0; this.crouch = 0; this.landing = 0;
      this.jumpHeld = false; this.jumpCount = 0; this.hitCount = 0; this.hitTimer = 0; this.slipCount = 0; this.slipTimer = 0;
      this.worldY = TRACK.height(0,0); this.verticalVelocity = 0; this.flightActive = false;
      this.landingImpact = 0;
      this.prone=0;this.standBlocked=false;
      this.proneHeld=false;
      this.rollState='idle';this.rollAngle=0;this.rollOmega=0;this.rollTuck=1;
      this.rollMomentum=0;this.rollInertia=CONST.ROLL_I_TUCK;this.rollHeld=false;this.rollPrep=0;
      this.rollAttempts=0;this.rollCount=0;this.rollFails=0;this.rollHit=false;
      this.recoveryTimer=0;this.recoveryTarget=0;this.recoveryFailed=false;
      this.actionNotice='';
      this.obstaclesPassed = new Set();
      this.events = [];
    }
    start() {
      if (this.mode === 'ready' || this.mode === 'finished') {
        this.reset();
        this.mode = 'running';
        this.events.push({ type: 'start' });
      }
    }
    togglePause() {
      if (this.mode === 'running') { this.mode = 'paused'; return true; }
      if (this.mode === 'paused') { this.mode = 'running'; return true; }
      return false;
    }
    surfaceVelocity() {
      const d=0.01;
      const ahead=TRACK.height(this.s+d, this.absX-TRACK.center(this.s+d));
      const behind=TRACK.height(this.s-d, this.absX-TRACK.center(this.s-d));
      const across=(TRACK.height(this.s,this.xRel+d)-TRACK.height(this.s,this.xRel-d))/(2*d);
      return (ahead-behind)/(2*d)*this.v+across*this.vx;
    }
    remainingAirTime() {
      return Math.max(0,(this.vy+Math.sqrt(this.vy*this.vy+2*CONST.GRAVITY*Math.max(0,this.height)))/CONST.GRAVITY);
    }
    beginRoll() {
      const duration=this.remainingAirTime(),direction=this.steer<-.2?-1:1;
      let integral=0;
      for(let i=0;i<120;i++) {
        const remaining=duration-(i+.5)*duration/120;
        const inertia=CONST.ROLL_I_TUCK+(CONST.ROLL_I_OPEN-CONST.ROLL_I_TUCK)*smooth(1-remaining/.30);
        integral+=(duration/120)/inertia;
      }
      this.rollAngle=0;this.rollTuck=1;this.rollInertia=CONST.ROLL_I_TUCK;
      this.rollMomentum=direction*2*Math.PI/Math.max(.01,integral);
      this.rollOmega=this.rollMomentum/this.rollInertia;this.rollState='spinning';
      this.rollAttempts++;this.rollHit=false;this.events.push({type:'roll_start'});
    }
    advanceRoll(dt,inp) {
      if(this.rollState!=='spinning')return;
      const target=inp.tuck?1:1-smooth(1-this.remainingAirTime()/.30);
      this.rollTuck+=clamp(target-this.rollTuck,-6*dt,6*dt);
      this.rollInertia=CONST.ROLL_I_OPEN-(CONST.ROLL_I_OPEN-CONST.ROLL_I_TUCK)*this.rollTuck;
      this.rollOmega=this.rollMomentum/this.rollInertia;
      this.rollAngle+=this.rollOmega*dt;
    }
    advanceRecovery(dt) {
      const error=this.rollAngle-this.recoveryTarget;
      const accel=clamp(-100*error-20*this.rollOmega,-90,90);
      this.rollOmega+=accel*dt;this.rollAngle+=this.rollOmega*dt;
      this.rollMomentum=this.rollOmega*this.rollInertia;
      this.recoveryTimer=Math.max(0,this.recoveryTimer-dt);
      this.height=Math.max(0,rollSupport(this.rollAngle)-CONST.ROLL_COM_HEIGHT);
      this.worldY=TRACK.height(this.s,this.xRel)+this.height;
      if(this.recoveryTimer===0&&Math.abs(this.rollAngle-this.recoveryTarget)<.025&&Math.abs(this.rollOmega)<.25) {
        this.rollAngle=0;this.rollOmega=0;this.rollMomentum=0;this.rollState='idle';this.height=0;
        this.worldY=TRACK.height(this.s,this.xRel);this.events.push({type:'roll_recovered'});
      }
    }
    advanceFlight(dt) {
      if(this.rollState==='recovering'){this.advanceRecovery(dt);return;}
      if(this.height<=0&&!this.flightActive) {
        this.worldY=TRACK.height(this.s,this.xRel);return;
      }
      if(!this.flightActive) {
        // Compatibility for a loaded/debug airborne state.
        this.worldY=TRACK.height(this.s,this.xRel)+this.height;
        this.verticalVelocity=this.vy+this.surfaceVelocity();this.flightActive=true;
      }
      this.worldY+=this.verticalVelocity*dt-0.5*CONST.GRAVITY*dt*dt;
      this.verticalVelocity-=CONST.GRAVITY*dt;
      const floor=TRACK.height(this.s,this.xRel);
      this.height=this.worldY-floor;
      this.vy=this.verticalVelocity-this.surfaceVelocity();
      const support=this.rollState==='spinning'?Math.max(0,rollSupport(this.rollAngle)-CONST.ROLL_COM_HEIGHT):0;
      if(this.height<=support) {
        this.landingImpact=Math.max(0,-this.vy);
        this.height=0;this.vy=0;this.worldY=floor;this.verticalVelocity=0;this.flightActive=false;
        this.landing=clamp(this.landingImpact/7,0.15,1);
        this.v*=1-Math.min(0.025,this.landingImpact*0.003);
        if(this.rollState==='spinning') {
          const clean=Math.abs(wrapAngle(this.rollAngle))<.52&&Math.abs(this.rollOmega)<8&&!this.rollHit;
          this.recoveryFailed=!clean;this.rollState='recovering';
          this.recoveryTarget=Math.round(this.rollAngle/(2*Math.PI))*2*Math.PI;
          this.recoveryTimer=clean?.18:.85;
          this.rollOmega*=.25; // angular impulse is absorbed by snow contact
          this.rollMomentum=this.rollOmega*this.rollInertia;
          if(clean){this.rollCount++;this.events.push({type:'roll_clean'});}
          else {this.rollFails++;this.v*=.5;this.vx*=.5;this.hitTimer=Math.max(this.hitTimer,.85);this.events.push({type:'roll_failed'});}
          this.height=support;this.worldY=floor+support;
        }
        this.events.push({type:'land',impact:this.landingImpact,rollResult:this.rollState==='recovering'?(this.recoveryFailed?'failed':'clean'):null});
      }
    }
    step(dt, input) {
      dt = Math.min(Math.max(dt || 0, 0), 0.05);
      this.input = input || { left: false, right: false, tuck: false, brake: false };
      if (this.mode === 'finished') {
        if(this.rollState==='preparing'){this.rollState='idle';this.rollPrep=0;}
        this.prone=Math.max(0,this.prone-2.8*dt);
        this.crouch+=(0-this.crouch)*(1-Math.exp(-12*dt));
        this.advanceRoll(dt,this.input);
        this.finishAge += dt;
        if(this.height===0)this.v = Math.max(0, this.v - 5.0 * dt);
        this.s += this.v * dt;
        this.absX += this.vx * dt;
        this.xRel = this.absX - TRACK.center(this.s);
        this.advanceFlight(dt);
        if(this.height===0)this.vx += clamp(-this.vx*2.5,-CONST.MAX_LATERAL_ACCEL,CONST.MAX_LATERAL_ACCEL)*dt;
        return;
      }
      if (this.mode !== 'running') return;
      const inp = this.input;
      const prevS = this.s, prevX = this.xRel;
      const prevHeight=this.height,prevCrouch=this.crouch;
      const prevProne=this.prone;
      const prevRollAngle=this.rollAngle,wasRolling=this.rollState==='spinning'||this.rollState==='recovering';
      this.hitTimer = Math.max(0, this.hitTimer - dt);
      this.slipTimer = Math.max(0, this.slipTimer - dt);
      this.landing *= Math.exp(-9 * dt);
      const underBanner=this.height===0&&this.decor.obstacles.some(o=>o.type==='low_banner'&&Math.abs(o.s-this.s)<1.1&&Math.abs(o.lat-this.xRel)<o.radius+.45);
      this.standBlocked=underBanner&&(this.crouch>.6||this.prone>.15||this.standBlocked);
      const recovering=this.rollState==='recovering';
      const proneTarget=!this.flightActive&&!recovering&&inp.prone?1:recovering&&this.recoveryFailed?1:0;
      this.prone+=clamp(proneTarget-this.prone,-2.8*dt,3.4*dt);
      const rollEdge=!!inp.roll&&!this.rollHeld;
      if(rollEdge) {
        if(this.height===0&&!recovering&&this.prone<.15&&!inp.prone&&this.hitTimer===0&&this.v>=5&&!underBanner) {
          this.rollState='preparing';this.rollPrep=.16;this.events.push({type:'roll_prepare'});
        } else {this.actionNotice=this.flightActive?'翻滚需要蹬地起跳':'先起身并加速，再点翻滚';this.events.push({type:'action_denied',message:this.actionNotice});}
      }
      this.rollHeld=!!inp.roll;
      let launchRoll=false;
      if(this.rollState==='preparing') {
        if(inp.prone||inp.brake||underBanner){this.rollState='idle';this.rollPrep=0;}
        else {this.rollPrep=Math.max(0,this.rollPrep-dt);launchRoll=this.rollPrep===0;}
      }
      const crouchTarget=inp.tuck||this.prone>.01||this.rollState==='preparing'||recovering||this.standBlocked?1:0;
      this.crouch += (crouchTarget-this.crouch) * (1 - Math.exp(-12 * dt));
      const jumpEdge=!!inp.jump&&!this.jumpHeld;
      const canJump=this.height===0&&!recovering&&this.prone<.15&&!inp.prone&&!underBanner&&this.hitTimer===0&&(!launchRoll||this.v>=5);
      if ((launchRoll||jumpEdge&&this.rollState==='idle') && canJump) {
        this.vy = 5.6 + this.crouch * 0.65;
        this.height = 0.0001;
        this.worldY=TRACK.height(this.s,this.xRel)+this.height;
        this.verticalVelocity=this.surfaceVelocity()+this.vy;this.flightActive=true;
        this.jumpCount++;
        this.events.push({ type: 'takeoff' });
        if(launchRoll)this.beginRoll();
      } else if(jumpEdge&&!canJump){this.events.push({type:'action_denied',message:'先起身，离开飘带后再跳跃'});}
      if(this.rollState==='preparing'&&launchRoll&&!canJump){this.rollState='idle';this.rollPrep=0;this.events.push({type:'action_denied',message:'准备中速度或姿态不足，翻滚取消'});}
      if(inp.prone&&this.flightActive&&!this.proneHeld){this.events.push({type:'action_denied',message:'匍匐需要先落地'});}
      this.proneHeld=!!inp.prone;
      this.advanceRoll(dt,inp);
      this.jumpHeld = !!inp.jump;
      const airborne=this.flightActive||this.height>0&&!recovering;
      const steerTarget = recovering?0:(inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      const brake = !!inp.brake&&!recovering;
      const v = this.v;

      // steering edge
      const steerRate = steerTarget ? 9.5 : 8.0;
      this.steer += (steerTarget - this.steer) * (1 - Math.exp(-steerRate * dt));

      if (steerTarget !== 0 && !airborne) {
        // 换刃: switching edge from left to right (or back) at speed counts once
        if (this.lastSteerSign !== 0 && steerTarget !== this.lastSteerSign && (this.time - this.lastCarveAt) > 0.22 && v > 8) {
          this.carveCount++;
          this.lastCarveAt = this.time;
          this.events.push({ type: 'carve' });
        }
        this.lastSteerSign = steerTarget;
      }

      const turnFactor = (1-this.crouch*0.28)*(1-this.prone*.8) * (brake ? 0.62 : 1);
      if(!airborne) {
        const targetVx=this.steer*Math.min(5.7,v*Math.tan(CONST.MAX_HEADING))*turnFactor;
        const targetAx=clamp((targetVx-this.vx)*5,-CONST.MAX_LATERAL_ACCEL,CONST.MAX_LATERAL_ACCEL);
        this.ax+=clamp(targetAx-this.ax,-CONST.MAX_LATERAL_JERK*dt,CONST.MAX_LATERAL_JERK*dt);
        this.vx+=this.ax*dt;
      } else this.ax=0; // torso/board input is not a midair propulsion force

      // downhill acceleration and drag
      const grade=TRACK.grade(this.s);
      const a=CONST.GRAVITY*grade/(1+grade*grade);
      const dragK=0.0032*(1-this.crouch*0.45)*(1-this.prone*.10);
      const dragConst = 0.035;
      let extraDrag = 0;
      const actualTurn=clamp(Math.abs(Math.atan2(this.vx,Math.max(.01,v)))/CONST.MAX_HEADING,0,1);
      if (!airborne) extraDrag += 0.55 * actualTurn * (0.35 + v / 30);
      if (brake && this.height === 0) extraDrag += 8.2 + 0.06 * v;
      if(recovering)extraDrag+=this.recoveryFailed?3.0+.10*v:1.0;

      this.s += v * dt;
      this.absX += this.vx * dt;
      const hw = TRACK.half(this.s);
      this.xRel = this.absX - TRACK.center(this.s);
      const limit = hw - 0.55;
      this.offPiste = Math.abs(this.xRel) > limit;
      if (this.offPiste && !airborne) {
        const over = Math.abs(this.xRel) - limit;
        const sgn = Math.sign(this.xRel);
        extraDrag += 3.6 + 0.10 * v + Math.min(4, over * 3);
        const bankForce=Math.min(10,over*10)+Math.max(0,sgn*this.vx)*2;
        this.vx-=sgn*bankForce*dt;
      }

      const drag = dragConst + dragK * v * v + extraDrag;
      if(!airborne)this.v += (a - drag) * dt;
      this.advanceFlight(dt);
      for (const obstacle of this.decor.obstacles) {
        if (this.obstaclesPassed.has(obstacle.id) || obstacle.s < prevS || obstacle.s > this.s) continue;
        this.obstaclesPassed.add(obstacle.id);
        const fraction = (obstacle.s - prevS) / Math.max(0.000001, this.s - prevS);
        const crossX = prevX + (this.xRel - prevX) * fraction;
        const crossHeight=prevHeight+(this.height-prevHeight)*fraction;
        const crossCrouch=prevCrouch+(this.crouch-prevCrouch)*fraction;
        const crossProne=prevProne+(this.prone-prevProne)*fraction;
        const rollCollision=wasRolling||this.rollState==='spinning'||this.rollState==='recovering';
        const angleStep=this.rollState==='idle'&&wasRolling?wrapAngle(this.rollAngle-prevRollAngle):this.rollAngle-prevRollAngle;
        const crossAngle=prevRollAngle+angleStep*fraction;
        const support=rollSupport(crossAngle);
        const bodyBottom=rollCollision?crossHeight+CONST.ROLL_COM_HEIGHT-support:crossHeight;
        const bodyTop=rollCollision?crossHeight+CONST.ROLL_COM_HEIGHT+support:crossHeight+1.95-.70*crossCrouch-.40*crossProne;
        const overlaps = Math.abs(crossX - obstacle.lat) < obstacle.radius + 0.45;
        let cleared;
        if (obstacle.type === 'low_banner') cleared = bodyTop<obstacle.clearance || bodyBottom>(obstacle.top||1.98);
        else if (obstacle.type === 'ice_patch') cleared = crossHeight > 0.42; // jump clears the ice patch
        else cleared = bodyBottom > obstacle.clearance;
        if (overlaps && !cleared) {
          if (obstacle.type === 'ice_patch') {
            if (this.slipTimer <= 0) {
              const dir = Math.sign(crossX - obstacle.lat) || 1;
              this.vx += dir * 1.35;   // sideways slip
              this.v *= 0.93;          // slight speed scrub
              this.slipCount++;
              this.slipTimer = 0.55;
              this.events.push({ type: 'slip', id: obstacle.id });
            }
          } else if (this.hitTimer === 0) {
            this.v *= 0.56; this.vx*=0.56;this.ax=0;this.hitTimer = 0.7; this.hitCount++;
            if(this.rollState==='spinning'){this.rollMomentum*=.65;this.rollOmega=this.rollMomentum/this.rollInertia;this.rollHit=true;}
            this.events.push({ type: 'hit', id: obstacle.id });
          }
        } else {
          this.events.push({ type: cleared && overlaps ? 'clear' : 'avoid', id: obstacle.id });
        }
      }
      if (this.v < 0 && !airborne) this.v = 0; // braking can stop; it cannot reverse the run
      if (this.v > CONST.MAX_SPEED) this.v = CONST.MAX_SPEED;

      this.time += dt;
      if (this.v > this.topSpeed) this.topSpeed = this.v;

      if (this.s >= CONST.COURSE_LEN) {
        this.s = CONST.COURSE_LEN;
        this.xRel = this.absX - TRACK.center(this.s);
        this.mode = 'finished';
        this.finishAge = 0;
        this.events.push({ type: 'finish' });
      }
    }
    drainEvents() {
      const e = this.events;
      this.events = [];
      return e;
    }
    snapshot() {
      const progress = clamp(this.s / CONST.COURSE_LEN, 0, 1);
      return {
        mode: this.mode,
        s: this.s,
        sCam: this.s,
        xRel: this.xRel,
        v: this.v,
        kmh: this.v * 3.6,
        steer: this.steer,
        vx: this.vx,
        ax:this.ax,worldY:this.worldY,verticalVelocity:this.verticalVelocity,
        boardHeading:Math.atan2(this.vx,Math.max(.01,this.v)),
        visualSteer:clamp(Math.atan2(this.vx,Math.max(.01,this.v))/CONST.MAX_HEADING,-1,1),
        landingImpact:this.landingImpact,
        prone:this.prone,standBlocked:this.standBlocked,
        rollState:this.rollState,rollAngle:this.rollAngle,rollOmega:this.rollOmega,rollTuck:this.rollTuck,
        rollMomentum:this.rollMomentum,rollInertia:this.rollInertia,
        rollCount:this.rollCount,rollAttempts:this.rollAttempts,rollFails:this.rollFails,
        height: this.height, vy: this.vy, crouch: this.crouch, landing: this.landing,
        grounded: this.height === 0&&this.rollState!=='recovering', jumpCount: this.jumpCount,
        hitCount: this.hitCount, hitTimer: this.hitTimer, slipCount: this.slipCount, slipTimer: this.slipTimer,
        edgeRatio: clamp(this.xRel / TRACK.half(this.s), -1, 1),
        offPiste: this.offPiste,
        absX: this.absX,
        decor: this.decor,
        time: this.time,
        topSpeed: this.topSpeed,
        topKmh: this.topSpeed * 3.6,
        carveCount: this.carveCount,
        progress,
        finishAge: this.finishAge,
        input: this.input
      };
    }
  }

  return { Sim, TRACK, CONST, createDecor, projectGround, interpolate };
});
