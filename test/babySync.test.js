'use strict';
// Phase 3g: one shared baby. Server rules only (no browser).
const assert = require('assert');
const { FakeIO } = require('./helpers/fakeIO');
const { RoomManager } = require('../multiplayer/roomManager');
const { attachSocketHandlers } = require('../multiplayer/socketHandlers');
const { validateBaby } = require('../multiplayer/stateValidator');

const quiet = { error() {} };
let passed = 0;
const t = (n, f) => { f(); passed++; console.log('  ok -', n); };
const env = () => { const io = new FakeIO(), m = new RoomManager(); attachSocketHandlers(io, m, quiet, { tickMs: 0 }); return { io, m }; };
const room = (e, n, pf = 'p') => { const s = []; let code; for (let i = 0; i < n; i++) { const k = e.io.connect(pf + i); s.push(k); if (!i) { k.send('createRoom', {}); code = k.last('roomCreated').room.code; } else k.send('joinRoom', { code }); } return { s, code }; };

t('validator', () => {
  assert.ok(validateBaby({ act: 'pick' }).ok); assert.strictEqual(validateBaby({ act: 'place', bed: 3 }).bed, 3);
  for (const bad of [null, 'x', {}, { act: 'place' }, { act: 'place', bed: -1 }, { act: 'place', bed: 1.5 }, { act: 'place', bed: 1000 }, { act: 'drop' }]) assert.strictEqual(validateBaby(bad).ok, false);
});
t('pick is relayed; only one carrier at a time; the loser is told the truth', () => {
  const e = env(), { s: [a, b, c] } = room(e, 3); [a, b, c].forEach(x => x.clear());
  a.send('babyAction', { act: 'pick' });
  assert.deepStrictEqual(b.last('babyState'), { st: 'held', bed: -1, by: a.id }); assert.strictEqual(a.all('babyState').length, 0);
  b.send('babyAction', { act: 'pick' });
  const r = b.last('babyState'); assert.strictEqual(r.reject, true); assert.strictEqual(r.by, a.id); assert.strictEqual(c.all('babyState').length, 1);   // nobody else is told
});
t('only the carrier can put it down; then anybody can pick it up', () => {
  const e = env(), { s: [a, b] } = room(e, 2); a.send('babyAction', { act: 'pick' }); [a, b].forEach(x => x.clear());
  b.send('babyAction', { act: 'place', bed: 2 }); assert.strictEqual(b.last('babyState').reject, true);
  a.send('babyAction', { act: 'place', bed: 2 }); assert.deepStrictEqual(b.last('babyState'), { st: 'bed', bed: 2, by: null });
  b.send('babyAction', { act: 'pick' }); assert.strictEqual(a.last('babyState').by, b.id);
});
t('late joiners see the baby; a carrier who leaves or disconnects returns it to bed', () => {
  const e = env(), { s: [a, b], code } = room(e, 2); a.send('babyAction', { act: 'place', bed: 1 }); a.send('babyAction', { act: 'pick' });   // refused place first (not carrying), then pick
  const late = e.io.connect('late'); late.send('joinRoom', { code }); assert.strictEqual(late.last('babyState').by, a.id);
  b.clear(); a.disconnect(); assert.deepStrictEqual(b.last('babyState'), { st: 'bed', bed: -1, by: null });
});
t('rooms are separate and flooding is limited', () => {
  const e = env(), r1 = room(e, 2), r2 = room(e, 2, 'q'); [...r1.s, ...r2.s].forEach(x => x.clear());
  r1.s[0].send('babyAction', { act: 'pick' }); r2.s.forEach(x => assert.strictEqual(x.all('babyState').length, 0));
  r1.s[1].clear(); for (let i = 0; i < 60; i++) { r1.s[0].send('babyAction', { act: 'pick' }); r1.s[0].send('babyAction', { act: 'place', bed: 0 }); } assert.ok(r1.s[1].all('babyState').length <= 10);
});
console.log(`babySync: ${passed} tests passed`);
