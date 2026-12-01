'use strict';
// Phase 3k: the coffee shop of the player who opened it (open sign + customers) is shown to the others. Server rules only (no browser).
const assert = require('assert');
const { FakeIO } = require('./helpers/fakeIO');
const { RoomManager } = require('../multiplayer/roomManager');
const { attachSocketHandlers } = require('../multiplayer/socketHandlers');
const { validateShop } = require('../multiplayer/stateValidator');

const quiet = { error() {} };
let passed = 0;
const t = (n, f) => { f(); passed++; console.log('  ok -', n); };
const env = () => { const io = new FakeIO(), m = new RoomManager(); attachSocketHandlers(io, m, quiet, { tickMs: 0 }); return { io, m }; };
const room = (e, n, pf = 'p') => { const s = []; let code; for (let i = 0; i < n; i++) { const k = e.io.connect(pf + i); s.push(k); if (!i) { k.send('createRoom', {}); code = k.last('roomCreated').room.code; } else k.send('joinRoom', { code }); } return { s, code }; };
const cust = (i, extra = {}) => ({ i, x: 3, z: 100, yaw: 0, k: 'girl', s: -1, cup: false, ...extra });

t('validator', () => {
  const v = validateShop({ open: true, c: [cust(1, { cup: true, s: 4 })] }); assert.ok(v.ok); assert.deepStrictEqual(v.shop.c[0], { i: 1, x: 3, z: 100, yaw: 0, k: 'girl', s: 4, cup: 1 });
  assert.ok(validateShop({ open: false, c: [] }).ok);
  for (const bad of [null, 'x', {}, { open: 1, c: [] }, { open: true, c: 'x' }, { open: true, c: Array.from({ length: 7 }, (_, i) => cust(i)) },
    { open: true, c: [cust(1, { x: NaN })] }, { open: true, c: [cust(1, { x: 1e6 })] }, { open: true, c: [cust(1, { k: 'dog' })] }, { open: true, c: [cust(-1)] }, { open: true, c: [cust(1, { s: 99999 })] }, { open: true, c: [null] }])
    assert.strictEqual(validateShop(bad).ok, false);
});
t('the owner’s shop reaches the others, not the sender', () => {
  const e = env(), { s: [a, b, c] } = room(e, 3); [a, b, c].forEach(x => x.clear());
  a.send('shopState', { open: true, c: [cust(1)] });
  const r = b.last('shopState'); assert.strictEqual(r.by, a.id); assert.strictEqual(r.open, true); assert.strictEqual(r.c.length, 1); assert.strictEqual(c.all('shopState').length, 1); assert.strictEqual(a.all('shopState').length, 0);
});
t('only one player runs the shop at a time; others are ignored until it closes', () => {
  const e = env(), { s: [a, b, c] } = room(e, 3); a.send('shopState', { open: true, c: [] }); [a, b, c].forEach(x => x.clear());
  b.send('shopState', { open: true, c: [] }); assert.strictEqual(a.all('shopState').length, 0); assert.strictEqual(c.all('shopState').length, 0);
  a.send('shopState', { open: false, c: [] }); assert.deepStrictEqual(c.last('shopState'), { by: null, open: false, c: [] });
  b.send('shopState', { open: true, c: [] }); assert.strictEqual(c.last('shopState').by, b.id);
});
t('late joiners see the open shop; if the owner leaves, the shop closes for everybody', () => {
  const e = env(), { s: [a, b], code } = room(e, 2); a.send('shopState', { open: true, c: [cust(5)] });
  const late = e.io.connect('late'); late.send('joinRoom', { code }); assert.strictEqual(late.last('shopState').c[0].i, 5);
  b.clear(); a.disconnect(); assert.deepStrictEqual(b.last('shopState'), { by: null, open: false, c: [] });
});
t('rooms are separate; flooding is limited', () => {
  const e = env(), r1 = room(e, 2), r2 = room(e, 2, 'q'); [...r1.s, ...r2.s].forEach(x => x.clear());
  r1.s[0].send('shopState', { open: true, c: [] }); r2.s.forEach(x => assert.strictEqual(x.all('shopState').length, 0));
  r1.s[1].clear(); for (let i = 0; i < 100; i++) r1.s[0].send('shopState', { open: true, c: [cust(1, { x: i })] }); assert.ok(r1.s[1].all('shopState').length <= 30);
});
console.log(`shopSync: ${passed} tests passed`);
