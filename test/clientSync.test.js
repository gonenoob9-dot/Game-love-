'use strict';
// Client-side logic (interpolation, remote character lifecycle) tested with a fake 3D bridge — NO browser/Three.js involved.
// This does NOT prove anything about how the characters look; see the notes in README-MULTIPLAYER.md.
const assert = require('assert');
const { FakeIO } = require('./helpers/fakeIO');
const { RoomManager } = require('../multiplayer/roomManager');
const { attachSocketHandlers } = require('../multiplayer/socketHandlers');

let passed = 0;
const tests = [];
const t = (name, fn) => tests.push([name, fn]);

function fakeBridge() {
  const b = { created: [], disposed: [], live: new Set(), failNext: false };
  b.createAvatar = (kind, outfit, name) => {
    if (b.failNext) { b.failNext = false; throw new Error('model missing'); }
    const av = { kind, outfit, name, group: { visible: true }, calls: [], drive(dt, d) { this.calls.push({ dt, ...d }); } };
    b.created.push(av); b.live.add(av); return av;
  };
  b.disposeAvatar = av => { b.disposed.push(av); b.live.delete(av); };
  return b;
}
const S = (id, x, z, extra = {}) => ({ id, x, y: 0, z, yaw: 0, anim: 'walk', char: 'boy', outfit: 0, ...extra });

(async () => {
  const net = await import('../multiplayer/netState.mjs');
  const { RemotePlayers } = await import('../multiplayer/remotePlayers.mjs');
  const quiet = { error() {} };
  const mk = (opts = {}) => { const clock = { t: 0 }; const bridge = fakeBridge(); const rp = new RemotePlayers({ bridge, now: () => clock.t, interpDelayMs: 100, log: quiet, ...opts }); return { clock, bridge, rp }; };

  t('interpolation: midpoint, clamping, never extrapolates', () => {
    const b = new net.SnapshotBuffer();
    b.push(0, { x: 0, y: 0, z: 0, yaw: 0, anim: 'walk' }); b.push(100, { x: 10, y: 2, z: -4, yaw: 1, anim: 'run' });
    const m = b.sample(50); assert.strictEqual(m.x, 5); assert.strictEqual(m.y, 1); assert.strictEqual(m.z, -2); assert.strictEqual(m.yaw, 0.5); assert.strictEqual(m.anim, 'walk');
    assert.strictEqual(b.sample(-50).x, 0); assert.strictEqual(b.sample(500).x, 10);
    assert.strictEqual(new net.SnapshotBuffer().sample(1), null);
  });
  t('interpolation: yaw takes the short way round ±π', () => {
    const b = new net.SnapshotBuffer();
    b.push(0, { x: 0, y: 0, z: 0, yaw: 3.0, anim: 'idle' }); b.push(100, { x: 0, y: 0, z: 0, yaw: -3.0, anim: 'idle' });
    const y = b.sample(50).yaw; assert(Math.abs(Math.abs(y) - Math.PI) < 0.01, `yaw=${y}`);
  });
  t('snapshot buffer is bounded and teleports clear history', () => {
    const b = new net.SnapshotBuffer(10);
    for (let i = 0; i < 100; i++) b.push(i * 10, { x: i, y: 0, z: 0, yaw: 0, anim: 'walk' });
    assert.strictEqual(b.length, 10);
    b.push(2000, { x: 500, y: 0, z: 0, yaw: 0, anim: 'idle', tp: true }); assert.strictEqual(b.length, 1);
  });
  t('buildNetState maps game state to animation states', () => {
    const base = { x: 1, y: 0, z: 2, yaw: 0.3, vx: 0, vz: 0, onGround: true, swim: false, seated: false, driving: false, char: 'girl', outfit: 1 };
    const a = o => net.buildNetState({ ...base, ...o }).anim;
    assert.strictEqual(a({}), 'idle'); assert.strictEqual(a({ vx: 3 }), 'walk'); assert.strictEqual(a({ vx: 4, vz: 4 }), 'run');
    assert.strictEqual(a({ onGround: false, vx: 6 }), 'jump'); assert.strictEqual(a({ swim: true, onGround: false }), 'swim');
    assert.strictEqual(a({ seated: true }), 'sit'); assert.strictEqual(a({ driving: true, vx: 20 }), 'drive');
    assert.deepStrictEqual(Object.keys(net.buildNetState(base)).sort(), ['anim', 'char', 'outfit', 'x', 'y', 'yaw', 'z']);
  });
  t('shouldSend: idle players send almost nothing, movers send, keep-alive every 2 s', () => {
    const p = { x: 0, y: 0, z: 0, yaw: 0, anim: 'idle', char: 'boy', outfit: 0 };
    assert.strictEqual(net.shouldSend(null, p, 0), true);
    assert.strictEqual(net.shouldSend(p, { ...p }, 66), false);
    assert.strictEqual(net.shouldSend(p, { ...p, x: 0.5 }, 66), true);
    assert.strictEqual(net.shouldSend(p, { ...p, yaw: 0.5 }, 66), true);
    assert.strictEqual(net.shouldSend(p, { ...p, anim: 'jump' }, 66), true);
    assert.strictEqual(net.shouldSend(p, { ...p, char: 'girl' }, 66), true);
    assert.strictEqual(net.shouldSend(p, { ...p }, 2000), true);
    // update-rate budget: a 60 fps client walking for 10 s sends at most ~15/s
    let sent = 0, prev = null, last = 0;
    for (let f = 0, ms = 0; f < 600; f++, ms += 1000 / 60) {
      if (ms - last < net.SEND_INTERVAL_MS && f) continue;
      const cur = { ...p, x: ms / 250, anim: 'walk' };
      if (net.shouldSend(prev, cur, ms - last)) { sent++; prev = cur; last = ms; }
    }
    assert(sent <= 10 * 16 && sent >= 10 * 12, `sent ${sent} in 10 s`);
  });

  t('remote characters: created once per player, only for room members, never for ourselves', () => {
    const { rp, bridge } = mk();
    rp.setRoom([{ id: 'me', name: 'Me' }, { id: 'b', name: 'Bee' }], 'me');
    rp.onStates([S('b', 1, 1)]); rp.onStates([S('b', 2, 1)]); rp.onStates([S('b', 3, 1), S('b', 4, 1)]);
    assert.strictEqual(bridge.created.length, 1); assert.strictEqual(rp.avatarCount, 1);
    assert.strictEqual(bridge.created[0].name, 'Bee');
    rp.onStates([S('me', 9, 9), S('stranger', 5, 5)]);   // ourselves / somebody from another room
    assert.strictEqual(bridge.created.length, 1); assert.strictEqual(rp.count, 1);
  });
  t('remote characters: no character before the first state; hidden players join later via addPlayer', () => {
    const { rp, bridge } = mk();
    rp.setRoom([{ id: 'me', name: 'Me' }], 'me');
    rp.addPlayer({ id: 'c', name: 'Cee' }); assert.strictEqual(bridge.created.length, 0);
    rp.onStates([S('c', 0, 0)]); assert.strictEqual(bridge.created.length, 1);
  });
  t('remote characters: removed when a player leaves (disposed exactly once), late states ignored', () => {
    const { rp, bridge } = mk();
    rp.setRoom([{ id: 'me', name: 'Me' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }], 'me');
    rp.onStates([S('b', 0, 0), S('c', 1, 1)]);
    rp.removePlayer('b'); rp.removePlayer('b');
    assert.strictEqual(bridge.disposed.length, 1); assert.strictEqual(bridge.live.size, 1); assert.strictEqual(rp.count, 1);
    rp.onStates([S('b', 5, 5)]);                      // straggler packet after leaving
    assert.strictEqual(bridge.created.length, 2); assert.strictEqual(rp.count, 1);
  });
  t('leaving the room / disconnecting removes everything (no leaked characters)', () => {
    const { rp, bridge } = mk();
    rp.setRoom([{ id: 'me', name: 'Me' }, ...['a', 'b', 'c', 'd'].map(id => ({ id, name: id }))], 'me');
    rp.onStates(['a', 'b', 'c', 'd'].map((id, i) => S(id, i, i)));
    assert.strictEqual(bridge.live.size, 4);
    rp.clear(); assert.strictEqual(bridge.live.size, 0); assert.strictEqual(rp.count, 0);
    rp.onStates([S('a', 1, 1)]); assert.strictEqual(bridge.created.length, 4);   // roster is empty: ignored
    rp.setRoom([{ id: 'me2', name: 'Me' }, { id: 'a', name: 'a' }], 'me2');      // rejoin (reconnection): fresh start
    rp.onStates([S('a', 1, 1)]); assert.strictEqual(bridge.live.size, 1);
  });
  t('switching character / outfit replaces the body (old one disposed, never two)', () => {
    const { rp, bridge } = mk();
    rp.setRoom([{ id: 'me', name: 'Me' }, { id: 'b', name: 'B' }], 'me');
    rp.onStates([S('b', 0, 0, { char: 'boy' })]); rp.onStates([S('b', 150, 90, { char: 'girl', tp: true })]); rp.onStates([S('b', 150, 90, { char: 'girl', outfit: 2 })]);
    assert.strictEqual(bridge.created.length, 3); assert.strictEqual(bridge.disposed.length, 2); assert.strictEqual(bridge.live.size, 1);
    assert.deepStrictEqual([...bridge.live][0].kind, 'girl'); assert.strictEqual([...bridge.live][0].outfit, 2);
  });
  t('max 7 remote characters (8 players per room)', () => {
    const { rp, bridge } = mk();
    const ids = Array.from({ length: 12 }, (_, i) => 'p' + i);
    rp.setRoom([{ id: 'me', name: 'Me' }, ...ids.map(id => ({ id, name: id }))], 'me');
    rp.onStates(ids.map((id, i) => S(id, i, i)));
    assert.strictEqual(rp.count, 7); assert.strictEqual(bridge.live.size, 7);
  });
  t('bad data from the network cannot crash the client or create characters', () => {
    const { rp, bridge } = mk();
    rp.setRoom([{ id: 'me', name: 'Me' }, { id: 'b', name: 'B' }], 'me');
    rp.onStates(null); rp.onStates('x'); rp.onStates([null, 5, {}, S('b', NaN, 0), S('b', 0, Infinity), { ...S('b', 0, 0), id: 7 }]);
    assert.strictEqual(bridge.created.length, 0);
    rp.update(0.016);
  });
  t('a model that fails to build does not break the others', () => {
    const { rp, bridge } = mk();
    rp.setRoom([{ id: 'me', name: 'Me' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }], 'me');
    bridge.failNext = true; rp.onStates([S('b', 0, 0)]); rp.onStates([S('c', 1, 1)]);
    rp.update(0.016); assert.strictEqual(bridge.live.size, 1);
  });

  t('smooth movement: 60 fps rendering of a 15 Hz, jittery stream has no jumps', () => {
    const { rp, bridge, clock } = mk({ interpDelayMs: 120 });
    rp.setRoom([{ id: 'me', name: 'Me' }, { id: 'b', name: 'B' }], 'me');
    const speed = 4.2, dtF = 1000 / 60;
    let nextSend = 0, sendN = 0, prevX = null, maxStep = 0, avatar = null;
    const queue = [];   // simulated network: each packet gets 20-80 ms latency
    for (let ms = 0; ms <= 4000; ms += dtF) {
      clock.t = ms;
      while (ms >= nextSend) { const x = (nextSend / 1000) * speed; queue.push({ at: nextSend + 20 + ((sendN * 37) % 60), s: S('b', x, 0, { anim: 'walk' }) }); nextSend += 66; sendN++; }
      queue.sort((a, b) => a.at - b.at);
      while (queue.length && queue[0].at <= ms) rp.onStates([queue.shift().s]);
      rp.update(dtF / 1000);
      avatar = bridge.created[0];
      if (avatar && ms > 600) { const x = avatar.calls[avatar.calls.length - 1].x; if (prevX !== null) maxStep = Math.max(maxStep, Math.abs(x - prevX)); prevX = x; }
    }
    const perFrame = speed * dtF / 1000;
    assert(maxStep < perFrame * 3, `max step ${maxStep.toFixed(3)} vs ${perFrame.toFixed(3)} per frame`);
    const last = avatar.calls[avatar.calls.length - 1];
    assert(last.x > 12 && last.x < speed * 4, `x=${last.x}`);
    assert(Math.hypot(last.vx, last.vz) > 3 && Math.hypot(last.vx, last.vz) < 5.5, `v=${last.vx}`);   // walking animation gets the real speed
  });
  t('animation state: idle stops the legs, drive hides the body, swim passes swim flag, teleport snaps', () => {
    const { rp, bridge, clock } = mk({ interpDelayMs: 0 });
    rp.setRoom([{ id: 'me', name: 'Me' }, { id: 'b', name: 'B' }], 'me');
    const feed = (ms, s) => { clock.t = ms; rp.onStates([s]); rp.update(0.1); return bridge.created[0].calls.at(-1); };
    feed(0, S('b', 0, 0)); let c = feed(100, S('b', 0.4, 0)); c = feed(200, S('b', 0.8, 0, { anim: 'run' }));
    assert(c.vx > 0);
    c = feed(300, S('b', 0.8, 0, { anim: 'idle' })); assert.strictEqual(c.vx, 0); assert.strictEqual(c.vz, 0);
    c = feed(400, S('b', 0.8, 0, { anim: 'swim' })); assert.strictEqual(c.swim, true); assert.strictEqual(c.swimY, 1.25);
    feed(500, S('b', 0.8, 0, { anim: 'drive' })); assert.strictEqual(bridge.created[0].group.visible, false);
    feed(600, S('b', 0.8, 0, { anim: 'walk' })); assert.strictEqual(bridge.created[0].group.visible, true);
    c = feed(700, S('b', 150, 90, { anim: 'walk', tp: true })); assert.strictEqual(c.x, 150); assert.strictEqual(Math.hypot(c.vx, c.vz) < 1, true);
    assert.strictEqual(typeof c.yaw, 'number');
  });

  t('FULL PIPELINE: 8 players through the real server logic -> 8 clients each showing 7 remote characters', () => {
    const io = new FakeIO(), manager = new RoomManager(), sync = attachSocketHandlers(io, manager, quiet, { tickMs: 0 });
    const clients = []; let code;
    for (let i = 0; i < 8; i++) {
      const sock = io.connect('c' + i); const clock = { t: 0 }, bridge = fakeBridge();
      const rp = new RemotePlayers({ bridge, now: () => clock.t, interpDelayMs: 50, log: quiet });
      const c = { sock, clock, bridge, rp, id: sock.id, pump() { for (const [ev, d] of sock.inbox.splice(0)) { if (ev === 'roomCreated' || ev === 'roomJoined') rp.setRoom(d.room.players, sock.id); else if (ev === 'playerJoined') rp.addPlayer(d.player); else if (ev === 'playerLeft') rp.removePlayer(d.player.id); else if (ev === 'playerStates') rp.onStates(d.states); } } };
      if (i === 0) { sock.send('createRoom', { name: 'P0' }); code = sock.last('roomCreated').room.code; } else sock.send('joinRoom', { code, name: 'P' + i });
      clients.push(c);
    }
    for (let step = 1; step <= 10; step++) {
      clients.forEach((c, i) => c.sock.send('playerState', S('ignored', i * 10 + step, i, { anim: 'walk', char: i % 2 ? 'girl' : 'boy' })));
      sync.flush();
      clients.forEach(c => { c.clock.t = step * 70; c.pump(); c.rp.update(0.016); });
    }
    clients.forEach(c => { c.clock.t = 2000; c.rp.update(0.016); });
    for (const c of clients) {
      assert.strictEqual(c.bridge.live.size, 7, 'every client sees the 7 others');
      const names = new Set([...c.bridge.live].map(a => a.name)); assert(!names.has('P' + clients.indexOf(c)), 'never a copy of yourself');
      for (const av of c.bridge.live) { const i = Number(av.name.slice(1)); const last = av.calls.at(-1); assert.strictEqual(last.x, i * 10 + 10); assert.strictEqual(last.z, i); assert.strictEqual(av.kind, i % 2 ? 'girl' : 'boy'); }
    }
    // two players drop out: everyone else removes exactly those two bodies
    clients[3].sock.disconnect(); clients[5].sock.disconnect(); sync.flush();
    clients.forEach((c, i) => { if (i !== 3 && i !== 5) { c.pump(); assert.strictEqual(c.bridge.live.size, 5); assert.strictEqual(c.bridge.disposed.length, 2); } });
    sync.stop();
  });

  for (const [name, fn] of tests) {
    try { fn(); passed++; console.log('  ok -', name); } catch (e) { console.error('  FAIL -', name, '\n', e.stack); process.exitCode = 1; }
  }
  console.log(`clientSync: ${passed}/${tests.length} tests passed`);
})();
