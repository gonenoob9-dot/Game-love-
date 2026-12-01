'use strict';
// Phase 3m: food — bowls / cans in hands, eating, and the dining table. Server rules + client state helpers (no browser).
const assert = require('assert');
const { FakeIO } = require('./helpers/fakeIO');
const { RoomManager } = require('../multiplayer/roomManager');
const { attachSocketHandlers } = require('../multiplayer/socketHandlers');
const { validateState, validateTable } = require('../multiplayer/stateValidator');

const quiet = { error() {} };
let passed = 0;
const tests = []; const t = (n, f) => tests.push([n, f]);
const env = () => { const io = new FakeIO(), m = new RoomManager(); const sync = attachSocketHandlers(io, m, quiet, { tickMs: 0 }); return { io, m, sync }; };
const room = (e, n, pf = 'p') => { const s = []; let code; for (let i = 0; i < n; i++) { const k = e.io.connect(pf + i); s.push(k); if (!i) { k.send('createRoom', {}); code = k.last('roomCreated').room.code; } else k.send('joinRoom', { code }); } return { s, code }; };
const base = { x: 1, y: 0, z: 2, yaw: 0, anim: 'idle', char: 'girl', outfit: 0 };

t('validator: hold only from the whitelist; eat only while sitting', () => {
  assert.strictEqual(validateState({ ...base, hold: 'rice' }).state.hold, 'rice'); assert.strictEqual(validateState({ ...base, hold: 'can4' }).state.hold, 'can4');
  for (const bad of ['sword', 'can9', 5, {}, null]) assert.strictEqual(validateState({ ...base, hold: bad }).state.hold, undefined);
  assert.strictEqual(validateState({ ...base, anim: 'sit', eat: true }).state.eat, true); assert.strictEqual(validateState({ ...base, eat: true }).state.eat, undefined);
});
t('validator: table actions', () => {
  assert.ok(validateTable({ act: 'place', slot: 5, kind: 'soup' }).ok); assert.ok(validateTable({ act: 'clear', slot: 0 }).ok);
  for (const bad of [null, {}, { act: 'place', slot: 6, kind: 'rice' }, { act: 'place', slot: -1, kind: 'rice' }, { act: 'place', slot: 1, kind: 'pizza' }, { act: 'clear', slot: 1.5 }, { act: 'eat', slot: 1 }]) assert.strictEqual(validateTable(bad).ok, false);
});
t('hold / eat travel with the player state and are dropped when empty', () => {
  const e = env(), { s: [a, b] } = room(e, 2); b.clear();
  a.send('playerState', { ...base, anim: 'sit', hold: 'soup', eat: true }); e.sync.flush();
  const s = b.all('playerStates').pop().states.find(x => x.id === a.id); assert.strictEqual(s.hold, 'soup'); assert.strictEqual(s.eat, true);
  a.send('playerState', { ...base, x: 2 }); e.sync.flush(); const s2 = b.all('playerStates').pop().states.find(x => x.id === a.id); assert.strictEqual('hold' in s2, false); assert.strictEqual('eat' in s2, false);
});
t('table: place / clear are relayed; a taken slot is refused and the sender is told the truth', () => {
  const e = env(), { s: [a, b, c] } = room(e, 3); [a, b, c].forEach(x => x.clear());
  a.send('tableAction', { act: 'place', slot: 2, kind: 'rice' }); assert.deepStrictEqual(b.last('tableItem'), { act: 'place', slot: 2, kind: 'rice' }); assert.strictEqual(a.all('tableItem').length, 0);
  b.send('tableAction', { act: 'place', slot: 2, kind: 'soup' }); assert.deepStrictEqual(b.last('tableState'), { items: [{ slot: 2, kind: 'rice' }] }); assert.strictEqual(c.all('tableItem').length, 1);
  c.send('tableAction', { act: 'clear', slot: 2 }); assert.deepStrictEqual(a.last('tableItem'), { act: 'clear', slot: 2 });
  c.send('tableAction', { act: 'clear', slot: 2 }); assert.strictEqual(c.last('tableState').items.length, 0);   // nothing left to clear
});
t('table: late joiners see the bowls; rooms are separate; flooding is limited', () => {
  const e = env(), r1 = room(e, 2), r2 = room(e, 2, 'q'); r1.s[0].send('tableAction', { act: 'place', slot: 0, kind: 'soup' }); r2.s.forEach(x => x.clear());
  r1.s[1].send('tableAction', { act: 'place', slot: 1, kind: 'rice' }); r2.s.forEach(x => assert.strictEqual(x.all('tableItem').length, 0));
  const late = e.io.connect('late'); late.send('joinRoom', { code: r1.code }); assert.deepStrictEqual(late.last('tableState').items.map(i => i.slot).sort(), [0, 1]);
  r1.s[1].clear(); for (let i = 0; i < 80; i++) r1.s[0].send('tableAction', { act: i % 2 ? 'clear' : 'place', slot: 3, kind: 'rice' }); assert.ok(r1.s[1].all('tableItem').length <= 14);
});

(async () => {
  const net = await import('../multiplayer/netState.mjs');
  const { RemotePlayers } = await import('../multiplayer/remotePlayers.mjs');
  t('buildNetState sends hold / eat; shouldSend reacts', () => {
    const loc = { x: 1, y: 0, z: 1, yaw: 0, vx: 0, vz: 0, onGround: true, seated: true, seatIndex: 3, hold: 'can2', eating: true, char: 'boy', outfit: 0 };
    const s = net.buildNetState(loc); assert.strictEqual(s.hold, 'can2'); assert.strictEqual(s.eat, true);
    assert.strictEqual('eat' in net.buildNetState({ ...loc, seated: false }), false); assert.strictEqual('hold' in net.buildNetState({ ...loc, hold: null }), false);
    assert.strictEqual(net.shouldSend(s, { ...s, hold: 'rice' }, 10), true); assert.strictEqual(net.shouldSend(s, { ...s }, 10), false);
  });
  t('remote avatar: gets the bowl / spoon in its hands and eats', () => {
    const clock = { t: 0 }, calls = [], holds = [];
    const bridge = { createAvatar: () => ({ group: { visible: true }, drive(dt, d) { calls.push(d); }, setHold(o) { holds.push(o); } }), disposeAvatar() {}, makeHold: k => ({ k }) };
    const rp = new RemotePlayers({ bridge, now: () => clock.t, interpDelayMs: 0, log: quiet }); rp.setRoom([{ id: 'me', name: 'Me' }, { id: 'b', name: 'B' }], 'me');
    const feed = extra => { clock.t += 100; rp.onStates([{ id: 'b', x: 0, y: 0, z: 0, yaw: 0, anim: 'idle', char: 'boy', outfit: 0, ...extra }]); rp.update(0.1); return calls.at(-1); };
    feed({ hold: 'rice' }); assert.deepStrictEqual(holds.at(-1), { k: 'rice' });
    const d = feed({ anim: 'sit', eat: true }); assert.deepStrictEqual(holds.at(-1), { k: 'spoon' }); assert.strictEqual(d.eating, true);
    feed({}); assert.strictEqual(holds.at(-1), null);
  });
  for (const [name, fn] of tests) { try { fn(); passed++; console.log('  ok -', name); } catch (e) { console.error('  FAIL -', name, '\n', e.stack); process.exitCode = 1; } }
  console.log(`foodSync: ${passed}/${tests.length} tests passed`);
})();
