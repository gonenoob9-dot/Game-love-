'use strict';
// Phase 3r: banana trees, the held bunch, the shared hand cart and the bunches on the cart / family trucks. No browser involved.
const assert = require('assert');
const { FakeIO } = require('./helpers/fakeIO');
const { RoomManager } = require('../multiplayer/roomManager');
const { attachSocketHandlers } = require('../multiplayer/socketHandlers');
const { validateBanana, validateCart, validateLoad, validateState } = require('../multiplayer/stateValidator');

const quiet = { error() {} };
const tests = []; const t = (n, f) => tests.push([n, f]);
const setup = () => {
  const io = new FakeIO(), m = new RoomManager(); attachSocketHandlers(io, m, quiet, { tickMs: 0 });
  const a = io.connect('a'); a.send('createRoom', {}); const code = a.last('roomCreated').room.code;
  const b = io.connect('b'); b.send('joinRoom', { code }); a.clear(); b.clear();
  return { io, a, b, code };
};
const SEED = 'rgnrgnrgnrg';

t('validators', () => {
  assert.ok(validateBanana({ act: 'seed', s: SEED }).ok); assert.ok(validateBanana({ act: 'chop', i: 10 }).ok); assert.ok(validateBanana({ act: 'grow', i: 0, st: 'r' }).ok);
  for (const bad of [null, {}, { act: 'seed', s: 'rgn' }, { act: 'seed', s: 'xxxxxxxxxxx' }, { act: 'chop', i: 11 }, { act: 'chop', i: -1 }, { act: 'chop', i: 1.5 }, { act: 'grow', i: 0, st: 'n' }, { act: 'grow', i: 0, st: 'z' }]) assert.strictEqual(validateBanana(bad).ok, false, JSON.stringify(bad));
  assert.deepStrictEqual(validateCart({ act: 'pose', x: 1.234, z: 2, r: 7, evil: 1 }), { ok: true, act: 'pose', x: 1.23, z: 2, r: 0.717 });
  for (const bad of [{ act: 'x', x: 1, z: 1, r: 0 }, { act: 'take', x: 'a', z: 1, r: 0 }, { act: 'take', x: 9999, z: 1, r: 0 }, null]) assert.strictEqual(validateCart(bad).ok, false);
  assert.ok(validateLoad({ tgt: 'cart', act: 'add' }).ok); assert.ok(validateLoad({ tgt: 'veh00001', act: 'clear' }).ok);
  for (const bad of [{ tgt: 'x', act: 'add' }, { tgt: 'cart', act: 'del' }, {}, null]) assert.strictEqual(validateLoad(bad).ok, false);
  assert.strictEqual(validateState({ x: 1, y: 0, z: 1, yaw: 0, anim: 'walk', char: 'boy', hold: 'bunch' }).state.hold, 'bunch');
});
t('banana: only the host seeds, once; late joiners get the real state', () => {
  const { io, a, b, code } = setup();
  b.send('banana', { act: 'seed', s: 'nnnnnnnnnnn' }); a.send('banana', { act: 'seed', s: SEED }); a.send('banana', { act: 'seed', s: 'nnnnnnnnnnn' });
  const l = io.connect('l'); l.send('joinRoom', { code }); assert.strictEqual(l.last('banana').s, SEED);
});
t('banana: a chop is relayed; a second chop of the same tree is refused with the real state', () => {
  const { a, b } = setup(); a.send('banana', { act: 'seed', s: SEED });
  b.send('banana', { act: 'chop', i: 0 }); assert.deepStrictEqual(a.last('banana'), { act: 'chop', i: 0, by: 'b' });
  a.clear(); b.clear(); a.send('banana', { act: 'chop', i: 0 });
  assert.strictEqual(b.all('banana').length, 0); assert.deepStrictEqual(a.last('banana'), { act: 'reset', s: 'ngnrgnrgnrg' });
  a.clear(); a.send('banana', { act: 'chop', i: 1 }); assert.strictEqual(a.last('banana').act, 'reset');   // tree 1 is only green
});
t('banana: only the host grows trees, and only forward', () => {
  const { a, b } = setup(); a.send('banana', { act: 'seed', s: SEED });
  b.send('banana', { act: 'grow', i: 2, st: 'g' }); assert.strictEqual(a.all('banana').length, 0);
  a.send('banana', { act: 'grow', i: 2, st: 'g' }); assert.deepStrictEqual(b.last('banana'), { act: 'grow', i: 2, st: 'g' });
  b.clear(); a.send('banana', { act: 'grow', i: 0, st: 'g' }); assert.strictEqual(b.all('banana').length, 0);   // tree 0 is ripe: no going back
});
t('cart: take / pose / park by one player, the other is refused while it is pulled', () => {
  const { a, b } = setup();
  a.send('cart', { act: 'take', x: 1, z: 2, r: 0.5 }); assert.deepStrictEqual(b.last('cart'), { mode: 'pull', by: 'a', x: 1, z: 2, r: 0.5 });
  b.send('cart', { act: 'take', x: 5, z: 5, r: 0 }); assert.strictEqual(b.last('cart').reject, true); assert.strictEqual(b.last('cart').by, 'a');
  b.send('cart', { act: 'pose', x: 9, z: 9, r: 0 }); b.send('cart', { act: 'park', x: 9, z: 9, r: 0 }); assert.strictEqual(a.all('cart').length, 0);
  b.clear(); a.send('cart', { act: 'pose', x: 3, z: 4, r: 1 }); assert.strictEqual(b.last('cart').x, 3);
  a.send('cart', { act: 'hitch', x: 3, z: 4, r: 1 }); assert.strictEqual(b.last('cart').mode, 'hitch');
  a.send('cart', { act: 'park', x: 6, z: 7, r: 2 }); assert.deepStrictEqual(b.last('cart'), { mode: 'park', by: null, x: 6, z: 7, r: 2 });
  b.send('cart', { act: 'take', x: 6, z: 7, r: 2 }); assert.strictEqual(a.last('cart').by, 'b');
});
t('cart: late joiners see it; the puller leaving parks it where it is', () => {
  const { io, a, b, code } = setup(); a.send('cart', { act: 'take', x: 1, z: 2, r: 0 }); a.send('cart', { act: 'pose', x: 8, z: 9, r: 0 }); b.clear();
  const l = io.connect('l'); l.send('joinRoom', { code }); assert.deepStrictEqual(l.last('cart'), { mode: 'pull', by: 'a', x: 8, z: 9, r: 0 });
  a.disconnect(); assert.deepStrictEqual(b.last('cart'), { mode: 'park', by: null, x: 8, z: 9, r: 0 });
});
t('loads: add up to the cap, the rest is refused; clear empties; late joiners get the counts', () => {
  const { io, a, b, code } = setup();
  for (let i = 0; i < 8; i++) { if (i === 3) a.send('cart', { act: 'pose', x: 0, z: 0, r: 0 }); b.send('load', { tgt: 'cart', act: 'add' }); }
  assert.strictEqual(a.all('loadState').length, 6); assert.strictEqual(a.last('loadState').n, 6);
  assert.deepStrictEqual(b.last('loadState'), { tgt: 'cart', n: 6, reject: true });
  a.send('load', { tgt: 'veh00001', act: 'add' }); a.send('load', { tgt: 'veh00001', act: 'add' });
  const l = io.connect('l'); l.send('joinRoom', { code }); assert.deepStrictEqual(l.all('loadState').map(x => [x.tgt, x.n]).sort(), [['cart', 6], ['veh00001', 2]]);
  b.clear(); a.send('load', { tgt: 'cart', act: 'clear' }); assert.deepStrictEqual(b.last('loadState'), { tgt: 'cart', n: 0 });
});
t('flood of banana / cart / load messages is rate limited, not crashing', () => {
  const { a, b } = setup(); for (let i = 0; i < 200; i++) { a.send('cart', { act: 'take', x: 1, z: 1, r: 0 }); a.send('load', { tgt: 'cart', act: 'clear' }); a.send('banana', { act: 'chop', i: 0 }); }
  assert.ok(b.all('cart').length <= 31 && b.all('loadState').length <= 13);
});

(async () => {
  const net = await import('../multiplayer/netState.mjs');
  t('netState carries the bunch in the hands', () => assert.strictEqual(net.buildNetState({ x: 0, y: 0, z: 0, yaw: 0, onGround: true, char: 'boy', hold: 'bunch' }).hold, 'bunch'));
  for (const [name, fn] of tests) { try { fn(); console.log('  ok -', name); } catch (e) { console.error('  FAIL -', name, '\n', e.stack); process.exitCode = 1; } }
  console.log(`bananaCartSync: ${tests.length}/${tests.length} tests run`);
})();
