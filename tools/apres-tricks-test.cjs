const assert=require('node:assert/strict');
const {Sim,TRACK,interpolate}=require('../src/apres/sim.js');
let passed=0;
function test(n,f){f();console.log('PASS '+n);passed++;}
function fresh(speed=16,at=80){const s=new Sim();s.start();s.s=at;s.v=speed;s.absX=TRACK.center(at);s.xRel=0;s.decor.obstacles=[];return s;}
function ticks(s,n,input={}){for(let i=0;i<n;i++)s.step(1/120,input);}
test('Prone lowers the body gradually while the board stays grounded',()=>{
 const s=fresh();s.step(1/120,{prone:true});assert.ok(s.prone>0&&s.prone<.1);
 ticks(s,50,{prone:true});assert.equal(s.prone,1);assert.equal(s.height,0);assert.ok(s.crouch>.9);
 const x=s.absX;s.step(1/120,{prone:false});assert.ok(s.prone>.9);assert.ok(Math.abs(s.absX-x)<.1);
});
test('Prone is distinct from tuck and reduces turn authority',()=>{
 const a=fresh(),b=fresh();a.prone=1;a.crouch=1;b.crouch=1;
 ticks(a,50,{prone:true,right:true});ticks(b,50,{tuck:true,right:true});assert.ok(a.vx<b.vx*.6);
});
test('Jump and roll are blocked until a prone rider gets up',()=>{
 const s=fresh();s.prone=1;s.crouch=1;ticks(s,5,{prone:true,jump:true,roll:true});
 assert.equal(s.jumpCount,0);assert.equal(s.rollAttempts,0);ticks(s,60,{});s.step(1/120,{jump:true});assert.equal(s.jumpCount,1);
});
test('Prone has a lower physical collision height than the racing tuck',()=>{
 function pass(prone){const s=fresh(10,9.8);s.crouch=1;s.prone=prone?1:0;s.decor.obstacles=[{id:'low',s:10,lat:0,type:'low_banner',radius:1,clearance:1.05,top:1.98}];ticks(s,5,prone?{prone:true}:{tuck:true});return s.hitCount;}
 assert.equal(pass(true),0);assert.equal(pass(false),1);
});
test('Releasing prone beneath a banner keeps the rider low and blocks jumping',()=>{
 const s=fresh(0,10);s.prone=1;s.crouch=1;s.decor.obstacles=[{s:10,lat:0,type:'low_banner',radius:2,clearance:1.5,top:1.98,id:'roof'}];
 ticks(s,12,{jump:true});assert.ok(s.standBlocked);assert.ok(s.crouch>.9);assert.equal(s.jumpCount,0);
});
test('Roll has a grounded preparation phase before takeoff and never auto-repeats while held',()=>{
 const s=fresh();s.step(1/120,{roll:true});assert.equal(s.rollState,'preparing');assert.equal(s.height,0);
 ticks(s,600,{roll:true});assert.equal(s.rollAttempts,1);assert.equal(s.rollCount,1);assert.equal(s.rollFails,0);assert.equal(s.rollState,'idle');
});
test('Airborne roll button cannot create new angular momentum',()=>{
 const s=fresh();s.step(1/120,{jump:true});const before=s.rollMomentum;s.step(1/120,{roll:true});
 assert.equal(s.rollMomentum,before);assert.equal(s.rollAttempts,0);assert.ok(s.events.some(e=>e.type==='action_denied'));
});
test('Compact/open changes inertia and angular velocity while airborne momentum stays conserved',()=>{
 const s=fresh();s.step(1/120,{roll:true});while(s.rollState==='preparing')s.step(1/120,{});
 const L=s.rollMomentum;let maxI=0,minI=100;
 for(let i=0;i<240&&s.rollState==='spinning';i++){
  assert.ok(Math.abs(s.rollMomentum-L)<1e-12);assert.ok(Math.abs(s.rollOmega*s.rollInertia-L)<1e-9);
  minI=Math.min(minI,s.rollInertia);maxI=Math.max(maxI,s.rollInertia);s.step(1/120,{});
 }
 assert.ok(maxI>minI*1.5);assert.equal(s.rollCount,1);
});
test('Roll rotation never propels the center of mass sideways',()=>{
 const s=fresh();s.vx=1.2;s.step(1/120,{roll:true});while(s.rollState==='preparing')s.step(1/120,{});
 const v=s.v,vx=s.vx,at=s.s,x=s.absX;ticks(s,36,{left:true});
 assert.ok(s.flightActive);assert.equal(s.v,v);assert.equal(s.vx,vx);assert.ok(Math.abs(s.s-at-v*.3)<1e-9);assert.ok(Math.abs(s.absX-x-vx*.3)<1e-9);
});
test('Holding tight tuck through landing can over-rotate and triggers a recovery penalty',()=>{
 const s=fresh();s.step(1/120,{roll:true});ticks(s,600,{tuck:true});assert.equal(s.rollAttempts,1);assert.equal(s.rollFails,1);assert.equal(s.rollCount,0);assert.equal(s.rollState,'idle');
});
test('A badly oriented impact keeps angular recovery continuous instead of snapping upright',()=>{
 const s=fresh();s.rollState='spinning';s.rollAngle=Math.PI;s.rollOmega=4;s.rollMomentum=24;s.rollInertia=6;
 s.height=.01;s.vy=-6;s.flightActive=true;s.worldY=TRACK.height(s.s,0)+.01;s.verticalVelocity=s.surfaceVelocity()-6;
 s.step(1/120,{});assert.equal(s.rollState,'recovering');assert.equal(s.rollFails,1);assert.ok(Math.abs(s.rollAngle)>2);assert.ok(s.events.some(e=>e.type==='land'&&e.rollResult==='failed'));
 for(let i=0;i<600&&s.rollState==='recovering';i++){const a=s.rollAngle;s.step(1/120,{});assert.ok(Math.abs(Math.atan2(Math.sin(s.rollAngle-a),Math.cos(s.rollAngle-a)))<.25);assert.ok(s.height>=0);}
 assert.equal(s.rollState,'idle');
});
test('Roll angle interpolation takes the short path at the end of recovery',()=>{
 const s=fresh();const a=s.snapshot(),b=s.snapshot();a.rollState='recovering';a.rollAngle=2*Math.PI-.01;b.rollState='idle';b.rollAngle=0;
 const mid=interpolate(a,b,.5);assert.ok(Math.cos(mid.rollAngle)>.999);
});
test('Pause freezes roll and reset clears prone, spin, latches and trick history',()=>{
 const s=fresh();s.step(1/120,{roll:true});ticks(s,40,{});s.mode='paused';const angle=s.rollAngle;ticks(s,40,{});assert.equal(s.rollAngle,angle);
 s.reset();for(const key of ['prone','rollAngle','rollOmega','rollMomentum','rollAttempts','rollCount','rollFails'])assert.equal(s[key],0);assert.equal(s.rollState,'idle');assert.equal(s.rollHeld,false);
});
test('Low-speed roll is rejected without a teleport or free jump',()=>{
 const s=fresh(2);s.step(1/120,{roll:true});assert.equal(s.height,0);assert.equal(s.rollAttempts,0);assert.equal(s.rollState,'idle');
});
test('A sideways rotating board/body collides by its lowest extent, not its unrotated feet',()=>{
 const s=fresh(22,9.8);s.rollState='spinning';s.rollAngle=Math.PI/2;s.rollTuck=1;s.rollMomentum=6;s.rollInertia=6;s.rollOmega=1;
 s.height=1.2;s.flightActive=true;s.worldY=TRACK.height(s.s,0)+1.2;s.verticalVelocity=s.surfaceVelocity();
 s.decor.obstacles=[{id:'edge',s:10,lat:0,type:'rock',radius:1,clearance:1.15}];ticks(s,3,{});
 assert.equal(s.hitCount,1);assert.ok(s.rollHit);assert.ok(Math.abs(s.rollOmega*s.rollInertia-s.rollMomentum)<1e-9);
});
test('Crossing the finish completes an active roll, while an unlaunched preparation cancels',()=>{
 const s=fresh(16,610);s.step(1/120,{roll:true});ticks(s,500,{});
 assert.equal(s.mode,'finished');assert.equal(s.rollAttempts,1);assert.equal(s.rollState,'idle');assert.equal(s.height,0);
 const p=fresh(16,619.99);p.step(1/120,{roll:true});ticks(p,5,{});assert.equal(p.mode,'finished');assert.equal(p.rollState,'idle');assert.equal(p.rollAttempts,0);
});
console.log(`\nPASS ${passed} / FAIL 0`);
