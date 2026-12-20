// Regression checks for actual user-reported contact/motion/action defects.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { Sim, TRACK, CONST, projectGround, interpolate } = require('../src/apres/sim.js');
let passed = 0;
function check(name, fn) { fn(); passed++; console.log('PASS ' + name); }
function ticks(sim, count, input = {}) { for(let i=0;i<count;i++)sim.step(1/120,input); }
check('No vertical motion is invented during ordinary steering', () => {
  const s=new Sim();s.start();s.decor.obstacles=[];
  for(let i=0;i<1200;i++) {s.step(1/120,{left:i%240<120,right:i%240>=120});assert.equal(s.height,0);}
});
check('Camera, board contact and objects share the ground origin', () => {
  for(const at of [0,65,166,300,610]) {
    const s=new Sim();s.s=at;s.absX=TRACK.center(at);s.xRel=0;
    const p=projectGround(at,0,s.snapshot(),{cx:640,lat:0});
    assert.ok(Math.abs(p.y-560)<1e-6);assert.equal(p.x,640);assert.equal(p.px,CONST.PX_PER_M_RIDER);
  }
});
check('Rolling slope elevation agrees with downhill acceleration grade', () => {
  for(let at=0;at<620;at+=7) {
    const derivative=(TRACK.height(at+.01,0)-TRACK.height(at-.01,0))/.02;
    assert.ok(Math.abs(derivative+TRACK.grade(at))<1e-5);
  }
});
check('Height and distance affect props through the same perspective', () => {
  const snap=new Sim().snapshot();
  const far=projectGround(35,4,snap),near=projectGround(12,4,snap);
  assert.ok(near.px>far.px);assert.ok(near.y>far.y);
  assert.ok(Math.abs((near.x-near.cc)/near.px-4)<1e-10);
});
check('Holding jump produces one takeoff and one landing, no automatic pogo', () => {
  const s=new Sim();s.start();s.decor.obstacles=[];
  let max=0;for(let i=0;i<360;i++){s.step(1/120,{jump:true});max=Math.max(max,s.height);}
  assert.equal(s.jumpCount,1);assert.equal(s.height,0);assert.ok(max>1.5&&max<3);
  assert.equal(s.events.filter(e=>e.type==='land').length,1);
  ticks(s,1,{});ticks(s,1,{jump:true});assert.equal(s.jumpCount,2);
});
check('Airborne braking does not apply a snow-contact braking force', () => {
  const a=new Sim(),b=new Sim();
  for(const s of [a,b]){s.start();s.decor.obstacles=[];s.v=15;s.height=1;s.vy=2;}
  ticks(a,10,{brake:true});ticks(b,10,{});assert.ok(Math.abs(a.v-b.v)<1e-10);
});
function cross(type, input, height=0, lateral=0) {
  const s=new Sim();s.start();s.s=9.8;s.v=22;
  s.absX=TRACK.center(s.s)+lateral;s.xRel=lateral;
  s.height=height;s.vy=height?1:0;s.crouch=input.tuck?1:0;
  s.decor.obstacles=[{id:'test',s:10,lat:0,type,radius:1,clearance:type==='low_banner'?1.5:.9,top:1.98}];
  ticks(s,4,input);return s;
}
check('Rock collision slows once and reports a hit', () => {
  const s=cross('rock',{});assert.equal(s.hitCount,1);assert.ok(s.v<15);
  ticks(s,40,{});assert.equal(s.hitCount,1);
});
check('Jumping over a rock and steering around it both avoid a collision', () => {
  assert.equal(cross('rock',{},1.8).hitCount,0);
  assert.equal(cross('rock',{},0,3).hitCount,0);
});
check('Banner collision tests the actual vertical body interval', () => {
  assert.equal(cross('low_banner',{}).hitCount,1);
  assert.equal(cross('low_banner',{tuck:true}).hitCount,0);
  assert.equal(cross('low_banner',{},1).hitCount,1);
  assert.equal(cross('low_banner',{},2.5).hitCount,0);
});
check('Fixed-step interpolation removes stair-step position while preserving input', () => {
  const s=new Sim();s.start();const a=s.snapshot();ticks(s,1,{right:true});const b=s.snapshot();
  const mid=interpolate(a,b,.5);assert.ok(mid.s>a.s&&mid.s<b.s);
  assert.equal(mid.input.right,true);assert.equal(mid.height,0);
});
check('Landing contact flag matches interpolated height, including takeoff and final landing', () => {
  const s=new Sim();s.start();s.decor.obstacles=[];let landingSeen=false;
  for(let i=0;i<240;i++) {
    const a=s.snapshot();s.step(1/120,{jump:i===0});const b=s.snapshot();
    if(a.height>0&&b.height===0)landingSeen=true;
    for(const t of [0,.05,.25,.5,.95,1]) {
      const visible=interpolate(a,b,t);
      assert.equal(visible.grounded,visible.height<=.00001);
    }
  }
  assert.ok(landingSeen);
});
check('Obstacle layouts leave at least a 4m-wide bypass throughout the course', () => {
  const s=new Sim();assert.ok(s.decor.obstacles.length>=8);
  for(const o of s.decor.obstacles) {
    const freeLeft=o.lat-o.radius+TRACK.half(o.s),freeRight=TRACK.half(o.s)-o.lat-o.radius;
    assert.ok(Math.max(freeLeft,freeRight)>4);
  }
});
check('Reset clears height, collision history, jump latch and recovery', () => {
  const s=cross('rock',{});s.height=2;s.jumpHeld=true;s.reset();
  assert.equal(s.height,0);assert.equal(s.hitCount,0);assert.equal(s.jumpHeld,false);assert.equal(s.obstaclesPassed.size,0);
});
check('Crossing the finish while airborne still lands instead of freezing midair', () => {
  const s=new Sim();s.start();s.s=619.95;s.v=20;s.height=1;s.vy=1;
  ticks(s,240,{});assert.equal(s.mode,'finished');assert.equal(s.height,0);
});
check('All registered poses contain a board underside contact line rather than tip-only anchor', () => {
  const data=JSON.parse(fs.readFileSync('art/2d/apres-runtime/manifest.json','utf8'));
  for(const [name,p] of Object.entries(data.characters)) {
    assert.ok(p.contact,name);assert.ok(p.contact.boardSpan>150,name);
    assert.ok(p.contact.center[1]<p.h,name);
    assert.ok(p.contact.left[0]<p.contact.center[0]&&p.contact.center[0]<p.contact.right[0],name);
  }
});
console.log(`\nPASS ${passed} / FAIL 0`);
