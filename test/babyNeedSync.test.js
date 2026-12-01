'use strict';
// Phase 3h: baby hunger / wish to play shared across the room. Server rules only (no browser).
const assert = require('assert');
const { FakeIO } = require('./helpers/fakeIO');
const { RoomManager } = require('../multiplayer/roomManager');
const { attachSocketHandlers } = require('../multiplayer/socketHandlers');
const { validateNeed } = require('../multiplayer/stateValidator');

const quiet = { error() {} };
let passed = 0;
const t = (n, f) => { f(); passed++; console.log('  ok -', n); };
const env = () => { const io = new FakeIO(), m = new RoomManager(); attachSocketHandlers(io, m, quiet, { tickMs: 0 }); return { io, m }; };
const room = (e, n, pf = 'p') => { const s = []; let code; for (let i = 0; i < n; i++) { const k = e.io.connect(pf + i); s.push(k); if (!i) { k.send('createRoom', {}); code = k.last('roomCreated').room.code; } else k.send('joinRoom', { code }); } return { s, code }; };

t('validator', () => {
  assert.deepStrictEqual(validateNeed({ k: 'h', on: true }), { ok: true, k: 'h', on: true });
  for (const bad of [null, 'x', {}, { k: 'x', on: true }, { k: 'h' }, { k: 'h', on: 1 }, { k: 'p', on: 'true' }]) assert.strictEqual(validateNeed(bad).ok, false);
});
t('only the host can make the baby hungry; everybody else is told', () => {
  const e = env(), { s: [a, b, c] } = room(e, 3); [a, b, c].forEach(x => x.clear());
  b.send('babyNeed', { k: 'h', on: true }); assert.strictEqual(a.all('babyNeed').length, 0);
  a.send('babyNeed', { k: 'h', on: true }); assert.deepStrictEqual(b.last('babyNeed'), { k: 'h', on: true }); assert.deepStrictEqual(c.last('babyNeed'), { k: 'h', on: true }); assert.strictEqual(a.all('babyNeed').length, 0);
});
t('anybody can satisfy it, once; repeats are ignored', () => {
  const e = env(), { s: [a, b, c] } = room(e, 3); a.send('babyNeed', { k: 'p', on: true }); [a, b, c].forEach(x => x.clear());
  b.send('babyNeed', { k: 'p', on: false }); assert.strictEqual(a.last('babyNeed').on, false); assert.strictEqual(c.last('babyNeed').on, false);
  c.send('babyNeed', { k: 'p', on: false }); assert.strictEqual(a.all('babyNeed').length, 1);
});
t('late joiners receive the current needs; new host can continue', () => {
  const e = env(), { s: [a, b], code } = room(e, 2); a.send('babyNeed', { k: 'h', on: true });
  const late = e.io.connect('late'); late.send('joinRoom', { code }); assert.deepStrictEqual(late.last('babyNeeds'), { h: 1, p: 0 });
  a.disconnect(); late.clear(); b.send('babyNeed', { k: 'p', on: true }); assert.strictEqual(late.last('babyNeed').k, 'p');
});
t('rooms are separate; flooding limited', () => {
  const e = env(), r1 = room(e, 2), r2 = room(e, 2, 'q'); [...r1.s, ...r2.s].forEach(x => x.clear());
  r1.s[0].send('babyNeed', { k: 'h', on: true }); r2.s.forEach(x => assert.strictEqual(x.all('babyNeed').length, 0));
  r1.s[1].clear(); for (let i = 0; i < 60; i++) { r1.s[0].send('babyNeed', { k: 'h', on: i % 2 === 0 }); } assert.ok(r1.s[1].all('babyNeed').length <= 10);
});
console.log(`babyNeedSync: ${passed} tests passed`);
