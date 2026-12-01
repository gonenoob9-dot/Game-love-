'use strict';
// Phase 3l: one shared wallet per room. Server rules only (no browser).
const assert = require('assert');
const { FakeIO } = require('./helpers/fakeIO');
const { RoomManager } = require('../multiplayer/roomManager');
const { attachSocketHandlers } = require('../multiplayer/socketHandlers');
const { validateWallet } = require('../multiplayer/stateValidator');

const quiet = { error() {} };
let passed = 0;
const t = (n, f) => { f(); passed++; console.log('  ok -', n); };
const env = () => { const io = new FakeIO(), m = new RoomManager(); attachSocketHandlers(io, m, quiet, { tickMs: 0 }); return { io, m }; };
const room = (e, n, pf = 'p') => { const s = []; let code; for (let i = 0; i < n; i++) { const k = e.io.connect(pf + i); s.push(k); if (!i) { k.send('createRoom', {}); code = k.last('roomCreated').room.code; } else k.send('joinRoom', { code }); } return { s, code }; };

t('validator: whole cents only', () => {
  assert.strictEqual(validateWallet({ total: 500 }, 'init').v, 500); assert.strictEqual(validateWallet({ d: -250 }, 'delta').v, -250);
  for (const [bad, k] of [[null, 'init'], [{ total: -1 }, 'init'], [{ total: 1.5 }, 'init'], [{ total: '5' }, 'init'], [{ d: NaN }, 'delta'], [{ d: 1e12 }, 'delta'], [{}, 'delta']]) assert.strictEqual(validateWallet(bad, k).ok, false);
});
t('the host seeds the wallet once; everybody (including the sender) hears the total', () => {
  const e = env(), { s: [a, b] } = room(e, 2); [a, b].forEach(x => x.clear());
  b.send('walletInit', { total: 999 }); assert.strictEqual(a.all('wallet').length, 0);               // not the host
  a.send('walletInit', { total: 1200 }); assert.deepStrictEqual(a.last('wallet'), { total: 1200 }); assert.deepStrictEqual(b.last('wallet'), { total: 1200 });
  a.send('walletInit', { total: 5 }); assert.strictEqual(a.last('wallet').total, 1200);               // cannot be re-seeded
});
t('earnings and spending from different players add up; it never goes below zero', () => {
  const e = env(), { s: [a, b] } = room(e, 2); a.send('walletInit', { total: 1000 });
  a.send('walletDelta', { d: 300 }); b.send('walletDelta', { d: 250 }); assert.strictEqual(a.last('wallet').total, 1550); assert.strictEqual(b.last('wallet').total, 1550);
  b.send('walletDelta', { d: -5000 }); assert.strictEqual(a.last('wallet').total, 0);
});
t('late joiners get the current total; rooms are separate', () => {
  const e = env(), r1 = room(e, 2), r2 = room(e, 2, 'q'); r1.s[0].send('walletInit', { total: 700 }); r2.s.forEach(x => x.clear());
  r1.s[1].send('walletDelta', { d: 50 }); r2.s.forEach(x => assert.strictEqual(x.all('wallet').length, 0));
  const late = e.io.connect('late'); late.send('joinRoom', { code: r1.code }); assert.deepStrictEqual(late.last('wallet'), { total: 750 });
});
t('flooding is limited; junk is ignored', () => {
  const e = env(), { s: [a, b] } = room(e, 2); a.send('walletInit', { total: 0 }); b.clear();
  for (let i = 0; i < 100; i++) a.send('walletDelta', { d: 1 }); assert.ok(b.all('wallet').length <= 20);
  b.clear(); a.send('walletDelta', { d: 'x' }); a.send('walletDelta', null); assert.strictEqual(b.all('wallet').length, 0);
});
console.log(`walletSync: ${passed} tests passed`);
