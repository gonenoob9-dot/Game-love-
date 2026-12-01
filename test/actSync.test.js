'use strict';
// Phase 3j: feeding / playing with the baby is visible to the others (relay only). Server rules, no browser.
const assert = require('assert');
const { FakeIO } = require('./helpers/fakeIO');
const { RoomManager } = require('../multiplayer/roomManager');
const { attachSocketHandlers } = require('../multiplayer/socketHandlers');
const { validateAct } = require('../multiplayer/stateValidator');

const quiet = { error() {} };
let passed = 0;
const t = (n, f) => { f(); passed++; console.log('  ok -', n); };
const env = () => { const io = new FakeIO(), m = new RoomManager(); attachSocketHandlers(io, m, quiet, { tickMs: 0 }); return { io, m }; };
const room = (e, n, pf = 'p') => { const s = []; let code; for (let i = 0; i < n; i++) { const k = e.io.connect(pf + i); s.push(k); if (!i) { k.send('createRoom', {}); code = k.last('roomCreated').room.code; } else k.send('joinRoom', { code }); } return { s, code }; };

t('validator', () => {
  assert.ok(validateAct({ k: 'feed', on: true }).ok);
  for (const bad of [null, 'x', {}, { k: 'dance', on: true }, { k: 'feed' }, { k: 'play', on: 1 }]) assert.strictEqual(validateAct(bad).ok, false);
});
t('start / stop reach everybody else in the room, with the sender id', () => {
  const e = env(), { s: [a, b, c] } = room(e, 3); [a, b, c].forEach(x => x.clear());
  a.send('babyAct', { k: 'feed', on: true }); assert.deepStrictEqual(b.last('babyAct'), { k: 'feed', on: true, by: a.id }); assert.strictEqual(c.all('babyAct').length, 1); assert.strictEqual(a.all('babyAct').length, 0);
  a.send('babyAct', { k: 'feed', on: false }); assert.strictEqual(b.last('babyAct').on, false);
});
t('players outside a room, other rooms and junk are ignored; flooding is limited', () => {
  const e = env(), r1 = room(e, 2), r2 = room(e, 2, 'q'), lone = e.io.connect('lone'); [...r1.s, ...r2.s].forEach(x => x.clear());
  lone.send('babyAct', { k: 'play', on: true }); r1.s[0].send('babyAct', { k: 'x', on: true }); r1.s[0].send('babyAct', null);
  [...r1.s, ...r2.s].forEach(x => assert.strictEqual(x.all('babyAct').length, 0));
  for (let i = 0; i < 60; i++) r1.s[0].send('babyAct', { k: 'play', on: i % 2 === 0 }); assert.ok(r1.s[1].all('babyAct').length <= 12); assert.strictEqual(r2.s[0].all('babyAct').length, 0);
});
console.log(`actSync: ${passed} tests passed`);
