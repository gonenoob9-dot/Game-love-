'use strict';
// Phase 3i: the milk bottle and the teddy bear are single shared objects. Server rules only (no browser).
const assert = require('assert');
const { FakeIO } = require('./helpers/fakeIO');
const { RoomManager } = require('../multiplayer/roomManager');
const { attachSocketHandlers } = require('../multiplayer/socketHandlers');
const { validateItem } = require('../multiplayer/stateValidator');

const quiet = { error() {} };
let passed = 0;
const t = (n, f) => { f(); passed++; console.log('  ok -', n); };
const env = () => { const io = new FakeIO(), m = new RoomManager(); attachSocketHandlers(io, m, quiet, { tickMs: 0 }); return { io, m }; };
const room = (e, n, pf = 'p') => { const s = []; let code; for (let i = 0; i < n; i++) { const k = e.io.connect(pf + i); s.push(k); if (!i) { k.send('createRoom', {}); code = k.last('roomCreated').room.code; } else k.send('joinRoom', { code }); } return { s, code }; };

t('validator', () => {
  assert.ok(validateItem({ item: 'bottle', act: 'pick' }).ok); assert.ok(validateItem({ item: 'bear', act: 'home' }).ok);
  for (const bad of [null, 'x', {}, { item: 'sword', act: 'pick' }, { item: 'bear', act: 'drop' }, { item: 'bear' }]) assert.strictEqual(validateItem(bad).ok, false);
});
t('pick is relayed; a second player cannot take what somebody carries', () => {
  const e = env(), { s: [a, b, c] } = room(e, 3); [a, b, c].forEach(x => x.clear());
  a.send('itemAction', { item: 'bottle', act: 'pick' }); assert.deepStrictEqual(b.last('itemState'), { item: 'bottle', by: a.id }); assert.strictEqual(a.all('itemState').length, 0);
  b.send('itemAction', { item: 'bottle', act: 'pick' }); const r = b.last('itemState'); assert.strictEqual(r.reject, true); assert.strictEqual(r.by, a.id); assert.strictEqual(c.all('itemState').length, 1);
  b.send('itemAction', { item: 'bear', act: 'pick' }); assert.strictEqual(a.last('itemState').item, 'bear');   // the bear is a different object
});
t('only the carrier can put it back', () => {
  const e = env(), { s: [a, b] } = room(e, 2); a.send('itemAction', { item: 'bear', act: 'pick' }); [a, b].forEach(x => x.clear());
  b.send('itemAction', { item: 'bear', act: 'home' }); assert.strictEqual(b.last('itemState').reject, true); assert.strictEqual(a.all('itemState').length, 0);
  a.send('itemAction', { item: 'bear', act: 'home' }); assert.deepStrictEqual(b.last('itemState'), { item: 'bear', by: null });
  a.send('itemAction', { item: 'bear', act: 'home' }); assert.strictEqual(b.all('itemState').length, 2);   // (his own refusal + the put-back); the repeat said nothing
});
t('late joiners see who carries what; a leaving carrier sends it home', () => {
  const e = env(), { s: [a, b], code } = room(e, 2); a.send('itemAction', { item: 'bottle', act: 'pick' });
  const late = e.io.connect('late'); late.send('joinRoom', { code }); assert.deepStrictEqual(late.last('itemState'), { item: 'bottle', by: a.id });
  b.clear(); a.disconnect(); assert.deepStrictEqual(b.last('itemState'), { item: 'bottle', by: null });
});
t('rooms are separate; flooding is limited', () => {
  const e = env(), r1 = room(e, 2), r2 = room(e, 2, 'q'); [...r1.s, ...r2.s].forEach(x => x.clear());
  r1.s[0].send('itemAction', { item: 'bottle', act: 'pick' }); r2.s.forEach(x => assert.strictEqual(x.all('itemState').length, 0));
  r1.s[1].clear(); for (let i = 0; i < 60; i++) r1.s[0].send('itemAction', { item: 'bear', act: i % 2 ? 'home' : 'pick' }); assert.ok(r1.s[1].all('itemState').length <= 12);
});
console.log(`itemSync: ${passed} tests passed`);
