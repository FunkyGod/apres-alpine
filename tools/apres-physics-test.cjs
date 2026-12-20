const assert=require('node:assert/strict');
const {Sim,TRACK,CONST,interpolate}=require('../src/apres/sim.js');
let passed=0;
function test(name,fn){fn();passed++;console.log('PASS '+name);}
function fresh(speed=15){const s=new Sim();s.start();s.s=120;s.absX=TRACK.center(120);s.xRel=0;s.v=speed;s.decor.obstacles=[];return s;}
function step(s,n,input={}){for(let i=0;i<n;i++)s.step(1/120,input);}
function flight(){const s=fresh(18);s.vx=2.2;s.height=3;s.vy=0;s.worldY=TRACK.height(s.s,0)+3;s.verticalVelocity=0;s.flightActive=true;return s;}
test('Low-speed steering is slower than high-speed steering, not a sideways dash',()=>{
 const slow=fresh(2.4),fast=fresh(20);step(slow,60,{right:true});step(fast,60,{right:true});
 assert.ok(slow.vx<fast.vx*.8);assert.ok(slow.vx<2);
});
test('Ground lateral acceleration and jerk are bounded before any bank/collision impulse',()=>{
 const s=fresh(22);let previousAx=0;
 for(let i=0;i<480;i++){
  // Isolate edge forces from track-edge collisions.
  s.absX=TRACK.center(s.s);s.xRel=0;
  s.step(1/120,{right:i%180<90,left:i%180>=90});
  assert.ok(Math.abs(s.ax)<=CONST.MAX_LATERAL_ACCEL+1e-9);
  assert.ok(Math.abs(s.ax-previousAx)<=CONST.MAX_LATERAL_JERK/120+1e-9);previousAx=s.ax;
 }
});
test('Reversing the button does not instantly reverse lateral momentum or the board',()=>{
 const s=fresh(20);step(s,60,{right:true});const vx=s.vx;
 s.step(1/120,{left:true});assert.ok(s.vx>0);assert.ok(s.snapshot().boardHeading>0);assert.ok(Math.abs(s.vx-vx)<.06);
});
test('Airborne left/right/brake input cannot accelerate the center of mass sideways',()=>{
 const a=flight(),b=flight();const initialX=a.absX;
 step(a,48,{left:true,brake:true});step(b,48,{right:true,tuck:true});
 assert.ok(a.height>0&&b.height>0);assert.equal(a.vx,2.2);assert.equal(a.v,b.v);
 assert.ok(Math.abs(a.absX-b.absX)<1e-10);assert.ok(Math.abs(a.absX-initialX-2.2*.4)<1e-9);
});
test('Airborne world height follows an analytic constant-gravity trajectory',()=>{
 const s=flight(),y=s.worldY;step(s,48,{});
 assert.ok(Math.abs(s.worldY-(y-.5*CONST.GRAVITY*.4*.4))<1e-9);
 assert.ok(Math.abs(s.verticalVelocity+CONST.GRAVITY*.4)<1e-9);
});
test('Crouching changes wind drag, not gravity or airborne trajectory',()=>{
 const a=fresh(3.2),b=fresh(3.2);b.crouch=1;
 a.step(1/120,{});b.step(1/120,{tuck:true});
 assert.ok((b.v-a.v)*120<.02);
 const c=flight(),d=flight();step(c,48,{tuck:true});step(d,48,{});
 assert.ok(Math.abs(c.worldY-d.worldY)<1e-10);
});
test('Takeoff carries downhill surface velocity into the world-space jump',()=>{
 const s=fresh(20),surface=s.surfaceVelocity();s.step(1/120,{jump:true});
 assert.ok(Math.abs(s.verticalVelocity-(surface+5.6-CONST.GRAVITY/120))<1e-9);
});
test('Landing clamps feet to terrain and records a finite impact without bounce',()=>{
 const s=fresh(16);s.step(1/120,{jump:true});let airborne=false,landed=false;
 for(let i=0;i<400;i++){
  s.step(1/120,{});if(s.height>0)airborne=true;
  assert.ok(s.height>=0);
  if(airborne&&s.height===0){landed=true;assert.ok(s.landingImpact>0);assert.ok(Math.abs(s.worldY-TRACK.height(s.s,s.xRel))<1e-9);break;}
 }
 assert.ok(landed);step(s,30,{});assert.equal(s.height,0);
});
test('Interpolated board heading is derived from the interpolated velocity',()=>{
 const s=fresh(20);step(s,40,{right:true});const a=s.snapshot();s.step(1/120,{left:true});
 const p=interpolate(a,s.snapshot(),.5);assert.ok(Math.abs(p.boardHeading-Math.atan2(p.vx,p.v))<1e-10);
});
test('Airborne crossing of a snow bank does not magnetically pull the rider inward',()=>{
 const s=flight();s.xRel=12;s.absX=TRACK.center(s.s)+12;s.vx=1.5;
 const x=s.absX;s.step(1/120,{});assert.ok(Math.abs(s.absX-x-1.5/120)<1e-10);
});
test('Changing render frame rate does not change fixed-step motion',()=>{
 function run(fps){const s=fresh(16);let acc=0;for(let f=0;f<fps*2;f++){acc+=1/fps;while(acc>=1/120-1e-12){s.step(1/120,{right:true,tuck:true});acc-=1/120;}}return s;}
 const a=run(30),b=run(60),c=run(144);
 for(const s of [b,c])for(const k of ['s','absX','vx','v','height'])assert.ok(Math.abs(a[k]-s[k])<1e-9,k);
});
test('Braking can stop completely, then gravity restarts motion on release',()=>{
 const s=fresh(8);step(s,360,{brake:true});assert.equal(s.v,0);assert.ok(Math.abs(s.vx)<.01);
 step(s,120,{});assert.ok(s.v>1);
});
console.log(`\nPASS ${passed} / FAIL 0`);
