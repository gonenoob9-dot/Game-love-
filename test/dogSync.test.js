'use strict';
// Phase 3f: the dog is simulated by the room host and copied by everybody else. Server rules only (no browser).
const assert = require('assert');
const { FakeIO } = require('./helpers/fakeIO');
const { RoomManager } = require('../multiplayer/roomManager');
const { attachSocketHandlers } = require('../multiplayer/socketHandlers');
const { validateDog } = require('../multiplayer/stateValidator');

const quiet = { error() {} };
let passed = 0;
const t = (n, f) => { f(); passed++; console.log('  ok -', n); };
const dog = { x: 3, z: -4, yaw: 1, sp: 1.2, sl: 0, sn: 1 };
const env = () => { const io = new FakeIO(), m = new RoomManager(); attachSocketHandlers(io, m, quiet, { tickMs: 0 }); return { io, m }; };
const room = (e, n, pf = 'p') => { const s = []; let code; for (let i = 0; i < n; i++) { const k = e.io.connect(pf + i); s.push(k); if (!i) { k.send('createRoom', {}); code = k.last('roomCreated').room.code; } else k.send('joinRoom', { code }); } return { s, code }; };

t('validator accepts a sane dog and normalises it, rejects junk', () => {
  const v = validateDog({ ...dog, sp: 99, sl: true }); assert.ok(v.ok); assert.strictEqual(v.dog.sp, 3); assert.strictEqual(v.dog.sl, 1);
  for (const bad of [null, 'x', [], { ...dog, x: NaN }, { ...dog, z: 1e9 }, { ...dog, yaw: 'a' }, { x: 1 }]) assert.strictEqual(validateDog(bad).ok, false);
});
t('host dog reaches the others, not the sender', () => {
  const e = env(), { s: [a, b, c] } = room(e, 3); [a, b, c].forEach(x => x.clear());
  a.send('dogState', dog);
  assert.deepStrictEqual(b.last('dogState'), { ...dog }); assert.deepStrictEqual(c.last('dogState'), { ...dog }); assert.strictEqual(a.all('dogState').length, 0);
});
t('only the host may move the dog', () => {
  const e = env(), { s: [a, b] } = room(e, 2); [a, b].forEach(x => x.clear());
  b.send('dogState', dog); assert.strictEqual(a.all('dogState').length, 0);
});
t('late joiners get the latest dog; host migration hands control over', () => {
  const e = env(), { s: [a, b], code } = room(e, 2); a.send('dogState', dog);
  const late = e.io.connect('late'); late.send('joinRoom', { code }); assert.deepStrictEqual(late.last('dogState'), { ...dog });
  a.disconnect(); b.clear(); late.clear(); b.send('dogState', { ...dog, x: 9 });   // b is the oldest remaining -> new host
  assert.strictEqual(late.last('dogState').x, 9);
});
t('rooms are separate and flooding is rate limited', () => {
  const e = env(), r1 = room(e, 2), r2 = room(e, 2, 'q'); [...r1.s, ...r2.s].forEach(x => x.clear());
  r1.s[0].send('dogState', dog); r2.s.forEach(x => assert.strictEqual(x.all('dogState').length, 0));
  r1.s[1].clear(); for (let i = 0; i < 100; i++) r1.s[0].send('dogState', dog); assert.ok(r1.s[1].all('dogState').length <= 12);
});
console.log(`dogSync: ${passed} tests passed`);
