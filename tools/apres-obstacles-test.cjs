// Obstacle coverage: 29 mixed obstacles (rock / low_banner / fence / ice_patch).
const assert = require('node:assert/strict');
const { Sim, TRACK, CONST } = require('../src/apres/sim.js');
let passed = 0;
function check(name, fn) { fn(); passed++; console.log('PASS ' + name); }
function ticks(sim, count, input = {}) { for (let i = 0; i < count; i++) sim.step(1 / 120, input); }
const sim0 = new Sim();
const obstacles = sim0.decor.obstacles;
const byType = (type, nth = 0) => obstacles.filter((o) => o.type === type)[nth];
function cross(ob, lateralOffset, opts = {}) {
  const s = new Sim(); s.start(); s.decor.obstacles = [ob];
  s.s = ob.s - 0.35; s.v = 15; s.vx = 0;
  const x = ob.lat + lateralOffset;
  s.absX = TRACK.center(s.s) + x; s.xRel = x;
  s.height = opts.height || 0; s.vy = 0;
  if (s.height > 0) { s.flightActive = true; s.verticalVelocity = 0; }
  if (opts.crouch) s.crouch = opts.crouch;
  if (opts.prone) s.prone = opts.prone;
  ticks(s, 8, opts.input || {});
  return s;
}
check('Course has 29 mixed obstacles (rock / low_banner / fence / ice_patch)', () => {
  assert.equal(obstacles.length, 29);
  for (const t of ['rock', 'low_banner', 'fence', 'ice_patch']) assert.ok(obstacles.some((o) => o.type === t), 'missing ' + t);
  assert.ok(obstacles.filter((o) => o.type === 'ice_patch').length >= 5);
  assert.ok(obstacles.filter((o) => o.type === 'fence').length >= 5);
});
check('Obstacles are spaced >=16 m apart, start after warm-up and end before finish', () => {
  let prev = -Infinity;
  for (const o of obstacles) { assert.ok(o.s - prev >= 16, 'gap at ' + o.s + ' = ' + (o.s - prev)); prev = o.s; }
  assert.ok(obstacles[0].s >= 40 && obstacles[0].s <= 50, 'first obstacle ' + obstacles[0].s);
  assert.ok(obstacles[obstacles.length - 1].s <= CONST.COURSE_LEN - 25, 'last obstacle ' + obstacles[obstacles.length - 1].s);
});
check('Every obstacle leaves a lateral bypass wider than 4 m at its own track half-width', () => {
  for (const o of obstacles) {
    const half = TRACK.half(o.s);
    const freeLeft = (o.lat - o.radius) + half;
    const freeRight = half - (o.lat + o.radius);
    assert.ok(Math.max(freeLeft, freeRight) > 4, 'obstacle ' + o.id + ' blocks route');
    assert.ok(o.lat + o.radius <= half + 0.01 && o.lat - o.radius >= -half - 0.01, 'obstacle outside piste: ' + o.id);
  }
});
check('Rock: ground crossing hits once; jumping over or steering around avoids', () => {
  const rock = byType('rock', 0);
  const hit = cross(rock, 0);
  assert.equal(hit.hitCount, 1); assert.ok(hit.v < 12);
  ticks(hit, 20, {}); assert.equal(hit.hitCount, 1);
  assert.equal(cross(rock, 0, { height: 1.8 }).hitCount, 0);
  assert.equal(cross(rock, rock.radius + 1.2).hitCount, 0);
});
check('Large late rock can still be jumped or bypassed', () => {
  const big = obstacles.filter((o) => o.type === 'rock' && o.scale >= 1.2)[0];
  assert.ok(big, 'missing large rock');
  assert.equal(cross(big, 0).hitCount, 1);
  assert.equal(cross(big, 0, { height: 2.2 }).hitCount, 0);
  assert.equal(cross(big, -(big.radius + 1.2)).hitCount, 0);
});
check('Low banner: flat hits; crouch/prone clears; lateral bypass avoids', () => {
  const banner = byType('low_banner', 0);
  assert.equal(cross(banner, 0).hitCount, 1);
  assert.equal(cross(banner, 0, { crouch: 1, input: { tuck: true } }).hitCount, 0);
  assert.equal(cross(banner, 0, { prone: 1, crouch: 1, input: { prone: true } }).hitCount, 0);
  assert.equal(cross(banner, banner.radius + 1.2).hitCount, 0);
});
check('Fence: ground hit; jump clears; lateral bypass avoids', () => {
  const fence = byType('fence', 0);
  const hit = cross(fence, 0);
  assert.equal(hit.hitCount, 1); assert.ok(hit.v < 12);
  assert.equal(cross(fence, 0, { height: 1.4 }).hitCount, 0);
  assert.equal(cross(fence, fence.radius + 1.2).hitCount, 0);
});
check('Ice patch: ground crossing slips once (no hit), jump or bypass avoids', () => {
  const ice = byType('ice_patch', 0);
  const slip = cross(ice, 0);
  assert.equal(slip.slipCount, 1); assert.equal(slip.hitCount, 0);
  assert.ok(Math.abs(slip.vx) > 0.8, 'lateral slip impulse ' + slip.vx);
  assert.ok(slip.v > 10 && slip.v < 15 * 0.99, 'slight speed scrub ' + slip.v);
  assert.ok(slip.events.some((e) => e.type === 'slip') || slip.slipCount === 1);
  ticks(slip, 20, {}); assert.equal(slip.slipCount, 1);
  assert.equal(cross(ice, 0, { height: 1.2 }).slipCount, 0);
  assert.equal(cross(ice, ice.radius + 1.2).slipCount, 0);
});
check('Slip timer decays and reset clears obstacle/slip history', () => {
  const ice = byType('ice_patch', 1);
  const s = cross(ice, 0);
  ticks(s, 100, {});
  assert.equal(s.slipTimer, 0);
  s.reset();
  assert.equal(s.slipCount, 0); assert.equal(s.slipTimer, 0); assert.equal(s.hitCount, 0); assert.equal(s.obstaclesPassed.size, 0);
});
check('Clear event fires when crossing a banner low and an obstacle can only hit once', () => {
  const banner = byType('low_banner', 1);
  const pass = cross(banner, 0, { prone: 1, crouch: 1, input: { prone: true } });
  assert.ok(pass.events.some((e) => e.type === 'clear'), 'no clear event');
  assert.equal(pass.obstaclesPassed.size, 1);
});
console.log('\nPASS ' + passed + ' / FAIL 0');
