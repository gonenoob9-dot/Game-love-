'use strict';
// Phase 3b: sitting / sleeping synchronisation (seat ids). Server logic + client logic with a fake 3D bridge. No browser involved.
const assert = require('assert');
const { FakeIO } = require('./helpers/fakeIO');
const { RoomManager } = require('../multiplayer/roomManager');
const { attachSocketHandlers } = require('../multiplayer/socketHandlers');
const { validateState, MAX_SEATS } = require('../multiplayer/stateValidator');

const quiet = { error() {} };
const base = { x: 1, y: 0, z: 2, yaw: 0, anim: 'sit', char: 'girl', outfit: 0 };
const tests = []; const t = (n, f) => tests.push([n, f]);

t('validator: seat accepted only with sit, rejected when invalid', () => {
  assert.strictEqual(validateState({ ...base, seat: 12 }).state.seat, 12);
  assert.strictEqual(validateState({ ...base, anim: 'idle', seat: 12 }).state.seat, undefined);   // ignored unless sitting
  for (const bad of [-5, 1.5, '3', NaN, Infinity, MAX_SEATS, 1e9, {}, [1], true]) assert.strictEqual(validateState({ ...base, seat: bad }).ok, false, String(bad));
  for (const good of [undefined, null, -1]) assert.strictEqual(validateState({ ...base, seat: good }).ok, true);
});
t('server relays the seat to the room only, and drops it when the player stands up', () => {
  const io = new FakeIO(), m = new RoomManager(), sync = attachSocketHandlers(io, m, quiet, { tickMs: 0 });
  const mk = (id, code) => { const s = io.connect(id); if (!code) { s.send('createRoom', {}); } else s.send('joinRoom', { code }); return s; };
  const a = mk('a'); const code = a.last('roomCreated').room.code; const b = mk('b', code); const other = mk('o'); b.clear(); other.clear();
  a.send('playerState', { ...base, seat: 7 }); sync.flush();
  assert.strictEqual(b.all('playerStates').pop().states.find(s => s.id === 'a').seat, 7);
  assert.strictEqual(other.all('playerStates').length, 0);
  a.send('playerState', { ...base, anim: 'idle', x: 3 }); sync.flush();
  assert.strictEqual('seat' in b.all('playerStates').pop().states.find(s => s.id === 'a'), false);
  a.send('playerState', { ...base, seat: 9 });
  const late = mk('late', code);                       // somebody joining later sees who is sitting where
  assert.strictEqual(late.all('playerStates').pop().states.find(s => s.id === 'a').seat, 9);
  a.send('playerState', { ...base, seat: 99999 });    // invalid -> ignored, last good state kept
  assert.strictEqual(m.getPlayerState('a').seat, 9);
});

(async () => {
  const net = await import('../multiplayer/netState.mjs');
  const { RemotePlayers } = await import('../multiplayer/remotePlayers.mjs');
  const mkBridge = (seats = {}) => {
    const b = { live: new Set(), taken: {}, calls: [] };
    b.createAvatar = (k, o, name) => { const av = { name, group: { visible: true }, drive(dt, d) { b.calls.push(d); } }; b.live.add(av); return av; };
    b.disposeAvatar = av => b.live.delete(av);
    b.getSeat = i => seats[i] || null;
    b.markSeat = (i, id) => { if (!b.taken[i]) b.taken[i] = id; };
    b.freeSeat = (i, id) => { if (b.taken[i] === id) delete b.taken[i]; };
    return b;
  };
  const mk = (seats) => { const clock = { t: 0 }, bridge = mkBridge(seats), rp = new RemotePlayers({ bridge, now: () => clock.t, interpDelayMs: 0, log: quiet }); rp.setRoom([{ id: 'me', name: 'Me' }, { id: 'b', name: 'Bee' }, { id: 'c', name: 'Cee' }], 'me'); return { clock, bridge, rp }; };
  const S = (id, extra = {}) => ({ id, x: 0, y: 0, z: 0, yaw: 0, anim: 'idle', char: 'boy', outfit: 0, ...extra });
  const feed = (c, s) => { c.clock.t += 100; c.rp.onStates([s]); c.rp.update(0.1); return c.bridge.calls.at(-1); };

  t('buildNetState sends the seat only while sitting; shouldSend reacts to seat changes', () => {
    const loc = { x: 1, y: 0, z: 1, yaw: 0, vx: 0, vz: 0, onGround: true, swim: false, seated: true, seatIndex: 14, driving: false, char: 'boy', outfit: 0 };
    assert.strictEqual(net.buildNetState(loc).seat, 14); assert.strictEqual(net.buildNetState(loc).anim, 'sit');
    assert.strictEqual('seat' in net.buildNetState({ ...loc, seated: false }), false);
    assert.strictEqual('seat' in net.buildNetState({ ...loc, seatIndex: -1 }), false);
    const a = net.buildNetState(loc); assert.strictEqual(net.shouldSend(a, { ...a }, 10), false); assert.strictEqual(net.shouldSend(a, { ...a, seat: 15 }, 10), true);
  });
  t('a remote player who sits is drawn on that chair, and the chair is marked taken', () => {
    const chair = { type: 'sit', x: 5, z: 6, by: 0 }, c = mk({ 3: chair });
    assert.strictEqual(feed(c, S('b')).seat, null);
    assert.strictEqual(feed(c, S('b', { anim: 'sit', seat: 3 })).seat, chair); assert.strictEqual(c.bridge.taken[3], 'b');
    assert.strictEqual(feed(c, S('b', { anim: 'idle' })).seat, null); assert.strictEqual(c.bridge.taken[3], undefined);   // stood up -> chair free again
  });
  t('moving from one chair to another frees the first; two players never share a chair mark', () => {
    const c = mk({ 1: { type: 'sit' }, 2: { type: 'sleep' } });
    feed(c, S('b', { anim: 'sit', seat: 1 })); feed(c, S('c', { anim: 'sit', seat: 1 }));
    assert.strictEqual(c.bridge.taken[1], 'b');
    feed(c, S('b', { anim: 'sit', seat: 2 })); assert.strictEqual(c.bridge.taken[2], 'b'); assert.strictEqual(c.bridge.taken[1], undefined);
  });
  t('leaving the room, disconnecting or being removed frees the chair', () => {
    const c = mk({ 1: { type: 'sit' }, 2: { type: 'sit' } });
    feed(c, S('b', { anim: 'sit', seat: 1 })); feed(c, S('c', { anim: 'sit', seat: 2 }));
    c.rp.removePlayer('b'); assert.strictEqual(c.bridge.taken[1], undefined); assert.strictEqual(c.bridge.taken[2], 'c');
    c.rp.clear(); assert.deepStrictEqual(c.bridge.taken, {});
  });
  t('unknown seat id or sitting without a seat id: the player just stands (no crash)', () => {
    const c = mk({});
    assert.strictEqual(feed(c, S('b', { anim: 'sit', seat: 42 })).seat, null);
    assert.strictEqual(feed(c, S('b', { anim: 'sit' })).seat, null);
    assert.strictEqual(feed(c, S('b', { anim: 'sit', seat: 'x' })).seat, null);
  });
  t('a bridge without seat support (older game build) still works', () => {
    const c = mk({}); delete c.bridge.getSeat; delete c.bridge.markSeat; delete c.bridge.freeSeat;
    assert.strictEqual(feed(c, S('b', { anim: 'sit', seat: 1 })).seat, null); c.rp.clear();
  });

  for (const [name, fn] of tests) { try { fn(); console.log('  ok -', name); } catch (e) { console.error('  FAIL -', name, '\n', e.stack); process.exitCode = 1; } }
  console.log(`seatSync: ${tests.length - (process.exitCode ? 1 : 0)}/${tests.length} tests passed`);
})();
