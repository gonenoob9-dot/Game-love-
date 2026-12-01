'use strict';
// Phase 3n: the stove pots and the fridge door are shared. Server rules only (no browser).
const assert = require('assert');
const { FakeIO } = require('./helpers/fakeIO');
const { RoomManager } = require('../multiplayer/roomManager');
const { attachSocketHandlers } = require('../multiplayer/socketHandlers');
const { validatePot, validateFridge } = require('../multiplayer/stateValidator');

const quiet = { error() {} };
let passed = 0;
const t = (n, f) => { f(); passed++; console.log('  ok -', n); };
const env = () => { const io = new FakeIO(), m = new RoomManager(); attachSocketHandlers(io, m, quiet, { tickMs: 0 }); return { io, m }; };
const room = (e, n, pf = 'p') => { const s = []; let code; for (let i = 0; i < n; i++) { const k = e.io.connect(pf + i); s.push(k); if (!i) { k.send('createRoom', {}); code = k.last('roomCreated').room.code; } else k.send('joinRoom', { code }); } return { s, code }; };

t('validators', () => {
  assert.ok(validatePot({ pot: 1, act: 'serve' }).ok); assert.ok(validateFridge({ open: true }).ok);
  for (const bad of [null, {}, { pot: 2, act: 'start' }, { pot: 0, act: 'cook' }, { pot: 0.5, act: 'start' }, { pot: -1, act: 'start' }]) assert.strictEqual(validatePot(bad).ok, false);
  for (const bad of [null, {}, { open: 1 }, { open: 'yes' }]) assert.strictEqual(validateFridge(bad).ok, false);
});
t('starting a pot is relayed with the remaining time; a second start is refused and corrected', () => {
  const e = env(), { s: [a, b, c] } = room(e, 3); [a, b, c].forEach(x => x.clear());
  a.send('potAction', { pot: 0, act: 'start' }); const r = b.last('potState'); assert.strictEqual(r.state, 'cooking'); assert.ok(r.t > 19 && r.t <= 20); assert.strictEqual(a.all('potState').length, 0);
  b.send('potAction', { pot: 0, act: 'start' }); assert.strictEqual(b.last('potStates').pots[0].state, 'cooking'); assert.strictEqual(c.all('potState').length, 1);
});
t('the server keeps the clock: done after the cooking time; servings are shared (2 bowls, then idle)', () => {
  const m = new RoomManager(); const a = m.createRoom('a', 'A').room.code; m.joinRoom(a, 'b', 'B');
  const t0 = 1000000; assert.ok(m.potAction('a', 1, 'start', t0).ok);
  assert.strictEqual(m.getPots(a, t0 + 29000)[1].state, 'cooking'); assert.strictEqual(m.getPots(a, t0 + 30000)[1].state, 'done');
  assert.strictEqual(m.potAction('b', 1, 'serve', t0 + 31000).view.left, 1); assert.strictEqual(m.potAction('a', 1, 'serve', t0 + 32000).view.state, 'idle');
  assert.strictEqual(m.potAction('b', 1, 'serve', t0 + 33000).ok, false);   // nothing left
  assert.strictEqual(m.potAction('b', 0, 'serve', t0).ok, false);           // other pot was never cooked
});
t('late joiners get the pots and an open fridge; the fridge door is relayed', () => {
  const e = env(), { s: [a, b], code } = room(e, 2); a.send('potAction', { pot: 0, act: 'start' }); a.send('fridge', { open: true }); b.clear();
  a.send('fridge', { open: false }); assert.deepStrictEqual(b.last('fridge'), { open: false }); a.send('fridge', { open: true });
  const late = e.io.connect('late'); late.send('joinRoom', { code }); assert.strictEqual(late.last('potStates').pots[0].state, 'cooking'); assert.deepStrictEqual(late.last('fridge'), { open: true });
});
t('rooms are separate; flooding is limited', () => {
  const e = env(), r1 = room(e, 2), r2 = room(e, 2, 'q'); [...r1.s, ...r2.s].forEach(x => x.clear());
  r1.s[0].send('potAction', { pot: 0, act: 'start' }); r1.s[0].send('fridge', { open: true }); r2.s.forEach(x => { assert.strictEqual(x.all('potState').length, 0); assert.strictEqual(x.all('fridge').length, 0); });
  r1.s[1].clear(); for (let i = 0; i < 80; i++) r1.s[0].send('fridge', { open: i % 2 === 0 }); assert.ok(r1.s[1].all('fridge').length <= 18);
});
console.log(`kitchenSync: ${passed} tests passed`);
