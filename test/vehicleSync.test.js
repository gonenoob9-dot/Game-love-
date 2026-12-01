'use strict';
// Phase 3d: car / motorbike synchronisation. Validator, server relay, client logic with a fake 3D bridge. No browser involved.
const assert = require('assert');
const { FakeIO } = require('./helpers/fakeIO');
const { RoomManager } = require('../multiplayer/roomManager');
const { attachSocketHandlers } = require('../multiplayer/socketHandlers');
const { validateState } = require('../multiplayer/stateValidator');

const quiet = { error() {} };
const base = { x: 18, y: 0, z: 10, yaw: 0, anim: 'drive', char: 'girl', outfit: 0 };
const tests = []; const t = (n, f) => tests.push([n, f]);

t('validator: vehicle fields kept only while driving, bad ones rejected, values clamped', () => {
  const ok = validateState({ ...base, veh: 1, vh: 0.5, vv: 12, vs: 0.2 }); assert.ok(ok.ok); assert.deepStrictEqual([ok.state.veh, ok.state.vh, ok.state.vv, ok.state.vs], [1, 0.5, 12, 0.2]);
  assert.strictEqual(validateState({ ...base, anim: 'walk', veh: 1, vh: 0, vv: 0, vs: 0 }).state.veh, undefined);
  assert.strictEqual(validateState({ ...base }).ok, true);   // driving a bought vehicle: no veh id
  for (const bad of [-1, 2, 1.5, '0', NaN]) assert.strictEqual(validateState({ ...base, veh: bad, vh: 0, vv: 0, vs: 0 }).ok, false, String(bad));
  assert.strictEqual(validateState({ ...base, veh: 0, vh: 'x', vv: 0, vs: 0 }).ok, false);
  assert.strictEqual(validateState({ ...base, veh: 0, vh: 0, vv: 9999, vs: 0 }).state.vv, 40);
});
t('server relays the vehicle to the room, and late joiners see it', () => {
  const io = new FakeIO(), m = new RoomManager(), sync = attachSocketHandlers(io, m, quiet, { tickMs: 0 });
  const a = io.connect('a'); a.send('createRoom', {}); const code = a.last('roomCreated').room.code;
  const b = io.connect('b'); b.send('joinRoom', { code }); b.clear();
  a.send('playerState', { ...base, veh: 0, vh: 1, vv: 5, vs: 0.1 }); sync.flush();
  const s = b.all('playerStates').pop().states.find(x => x.id === 'a'); assert.deepStrictEqual([s.veh, s.vh, s.vv, s.vs], [0, 1, 5, 0.1]);
  const late = io.connect('l'); late.send('joinRoom', { code });
  assert.strictEqual(late.all('playerStates').pop().states.find(x => x.id === 'a').veh, 0);
});

(async () => {
  const net = await import('../multiplayer/netState.mjs');
  const { RemotePlayers } = await import('../multiplayer/remotePlayers.mjs');
  const mk = () => {
    const clock = { t: 0 }, b = { calls: [], veh: {}, riders: {}, live: new Set() };
    b.createAvatar = () => { const av = { group: { visible: true }, drive(dt, d) { b.calls.push({ d, vis: av.group.visible }); } }; return av; };
    b.disposeAvatar = () => {};
    b.driveVehicle = (id, k, p) => { b.veh[k] = { id, ...p }; return k === 1 ? { seat: { bike: true } } : {}; };
    b.rideVehicle = (id, k) => { b.riders[k] = id; return k === 1 ? { seat: { bike: true, back: true } } : {}; };
    b.unrideVehicle = (id, k) => { if (b.riders[k] === id) delete b.riders[k]; };
    b.releaseVehicle = (id, k) => { if (b.veh[k] && b.veh[k].id === id) delete b.veh[k]; };
    const rp = new RemotePlayers({ bridge: b, now: () => clock.t, interpDelayMs: 0, log: quiet }); rp.setRoom([{ id: 'me', name: 'Me' }, { id: 'b', name: 'B' }], 'me');
    return { clock, b, rp };
  };
  const S = (extra = {}) => ({ id: 'b', x: 0, y: 0, z: 0, yaw: 0, anim: 'idle', char: 'boy', outfit: 0, ...extra });
  const feed = (c, s) => { c.clock.t += 100; c.rp.onStates([s]); c.rp.update(0.1); return c.b.calls.at(-1); };

  t('buildNetState sends vehicle info only while driving a synced vehicle', () => {
    const loc = { x: 1, y: 0, z: 1, yaw: 0, vx: 0, vz: 0, onGround: true, driving: true, veh: 1, vh: 2, vv: 7, vs: 0.3, char: 'boy', outfit: 0 };
    const s = net.buildNetState(loc); assert.deepStrictEqual([s.anim, s.veh, s.vh, s.vv, s.vs], ['drive', 1, 2, 7, 0.3]);
    assert.strictEqual('veh' in net.buildNetState({ ...loc, veh: -1 }), false);
    assert.strictEqual('veh' in net.buildNetState({ ...loc, driving: false }), false);
  });
  t('a remote car driver moves the car and the body is hidden; releasing frees the car', () => {
    const c = mk(); const r = feed(c, S({ anim: 'drive', veh: 0, vh: 1, vv: 4, vs: 0.1, x: 5, z: 6 }));
    assert.strictEqual(r.vis, false); assert.strictEqual(c.b.veh[0].x, 5); assert.strictEqual(c.b.veh[0].h, 1);
    feed(c, S({ anim: 'idle', x: 6, z: 6 })); assert.strictEqual(c.b.veh[0], undefined);
  });
  t('a remote bike rider stays visible, seated on the bike', () => {
    const c = mk(); const r = feed(c, S({ anim: 'drive', veh: 1, vh: 0, vv: 3, vs: 0 }));
    assert.strictEqual(r.vis, true); assert.strictEqual(r.d.seat.bike, true);
  });
  t('removing or clearing a driver releases the vehicle', () => {
    const c = mk(); feed(c, S({ anim: 'drive', veh: 0, vh: 0, vv: 0, vs: 0 })); c.rp.removePlayer('b'); assert.deepStrictEqual(c.b.veh, {});
    const d = mk(); feed(d, S({ anim: 'drive', veh: 1, vh: 0, vv: 0, vs: 0 })); d.rp.clear(); assert.deepStrictEqual(d.b.veh, {});
  });
  t('driving a bought vehicle (no id) just hides the body; bridge refusing a vehicle is tolerated', () => {
    const c = mk(); assert.strictEqual(feed(c, S({ anim: 'drive' })).vis, false); assert.deepStrictEqual(c.b.veh, {});
    c.b.driveVehicle = () => false; assert.doesNotThrow(() => feed(c, S({ anim: 'drive', veh: 0, vh: 0, vv: 0, vs: 0 })));
  });

  t('passenger: validator + buildNetState + server keep only the vehicle id', () => {
    const v = validateState({ ...base, anim: 'ride', veh: 1 }); assert.ok(v.ok); assert.strictEqual(v.state.veh, 1); assert.strictEqual(v.state.vh, undefined);
    assert.strictEqual(validateState({ ...base, anim: 'ride', veh: 5 }).ok, false);
    const s = net.buildNetState({ x: 1, y: 0, z: 1, yaw: 0, vx: 0, vz: 0, onGround: true, driving: false, ride: 0, char: 'boy', outfit: 0 });
    assert.deepStrictEqual([s.anim, s.veh], ['ride', 0]); assert.strictEqual(net.buildNetState({ x: 1, y: 0, z: 1, yaw: 0, ride: -1, onGround: true, char: 'boy' }).anim, 'idle');
  });
  t('remote passenger: bike passenger drawn on the back seat, car passenger hidden, leaving frees the seat', () => {
    const c = mk(); let r = feed(c, S({ anim: 'ride', veh: 1 })); assert.strictEqual(r.vis, true); assert.strictEqual(r.d.seat.back, true); assert.strictEqual(c.b.riders[1], 'b');
    r = feed(c, S({ anim: 'ride', veh: 0 })); assert.strictEqual(r.vis, false); assert.strictEqual(c.b.riders[1], undefined); assert.strictEqual(c.b.riders[0], 'b');
    feed(c, S({ anim: 'idle' })); assert.deepStrictEqual(c.b.riders, {});
    feed(c, S({ anim: 'ride', veh: 0 })); c.rp.removePlayer('b'); assert.deepStrictEqual(c.b.riders, {});
  });

  // ---- bought vehicles (veh 2 + kind / colour / model) ----
  t('bought vehicle: validator accepts a good description and rejects bad ones', () => {
    const d = { ...base, veh: 2, vh: 0.5, vv: 6, vs: 0.1 };
    const ok = validateState({ ...d, vk: 'car', vc: 0x1d6fb8, vm: 'raptor' }); assert.ok(ok.ok); assert.deepStrictEqual([ok.state.veh, ok.state.vk, ok.state.vc, ok.state.vm], [2, 'car', 0x1d6fb8, 'raptor']);
    const nm = validateState({ ...d, vk: 'bike', vc: 0xc0392b }); assert.ok(nm.ok); assert.strictEqual(nm.state.vm, undefined);
    for (const bad of [{}, { vk: 'plane', vc: 1 }, { vk: 'car' }, { vk: 'car', vc: -1 }, { vk: 'car', vc: 0x1000000 }, { vk: 'car', vc: 1.5 }, { vk: 'car', vc: 1, vm: 'ufo' }, { vk: 'car', vc: '5' }]) assert.strictEqual(validateState({ ...d, ...bad }).ok, false, JSON.stringify(bad));
    assert.strictEqual(validateState({ ...d, veh: 3, vk: 'car', vc: 1 }).ok, false);
    assert.strictEqual(validateState({ ...base, anim: 'walk', veh: 2, vh: 0, vv: 0, vs: 0, vk: 'car', vc: 1 }).state.vk, undefined);   // only while driving
    assert.strictEqual(validateState({ ...base, anim: 'ride', veh: 2 }).ok, false);   // passengers on bought vehicles are not synchronised yet
  });
  t('bought vehicle: server relays the description, late joiners get it', () => {
    const io = new FakeIO(), m = new RoomManager(), sync = attachSocketHandlers(io, m, quiet, { tickMs: 0 });
    const a = io.connect('a'); a.send('createRoom', {}); const code = a.last('roomCreated').room.code;
    const b = io.connect('b'); b.send('joinRoom', { code }); b.clear();
    a.send('playerState', { ...base, veh: 2, vh: 1, vv: 5, vs: 0.1, vk: 'bike', vc: 0x15161a, vm: 'bmw' }); sync.flush();
    const s = b.all('playerStates').pop().states.find(x => x.id === 'a'); assert.deepStrictEqual([s.veh, s.vk, s.vc, s.vm, s.vh], [2, 'bike', 0x15161a, 'bmw', 1]);
    const late = io.connect('l'); late.send('joinRoom', { code });
    const ls = late.all('playerStates').pop().states.find(x => x.id === 'a'); assert.deepStrictEqual([ls.veh, ls.vk, ls.vc, ls.vm], [2, 'bike', 0x15161a, 'bmw']);
  });
  t('bought vehicle: buildNetState describes it only when complete', () => {
    const loc = { x: 1, y: 0, z: 1, yaw: 0, vx: 0, vz: 0, onGround: true, driving: true, veh: 2, vh: 2, vv: 7, vs: 0.3, vd: { k: 'car', c: 0xe9c46a, m: '' }, char: 'boy', outfit: 0 };
    const s = net.buildNetState(loc); assert.deepStrictEqual([s.veh, s.vk, s.vc, s.vh, s.vv], [2, 'car', 0xe9c46a, 2, 7]); assert.strictEqual('vm' in s, false);
    assert.strictEqual(net.buildNetState({ ...loc, vd: { k: 'car', c: 5, m: 'raptor' } }).vm, 'raptor');
    assert.strictEqual('veh' in net.buildNetState({ ...loc, vd: null }), false);
    assert.strictEqual('veh' in net.buildNetState({ ...loc, vd: { k: 'boat', c: 1 } }), false);
    assert.strictEqual('veh' in net.buildNetState({ ...loc, driving: false }), false);
  });
  t('bought vehicle: remote driver gets a ghost built from the description and it is dropped afterwards', () => {
    const c = mk(); c.b.driveVehicle = (id, k, p) => { c.b.veh[k] = { id, ...p }; return k === 2 && p.kind === 'bike' ? { seat: { bike: true } } : {}; };
    let r = feed(c, S({ anim: 'drive', veh: 2, vh: 1, vv: 4, vs: 0.1, x: 5, z: 6, vk: 'car', vc: 0x1d6fb8, vm: 'raptor' }));
    assert.strictEqual(r.vis, false); assert.deepStrictEqual([c.b.veh[2].kind, c.b.veh[2].col, c.b.veh[2].model, c.b.veh[2].x, c.b.veh[2].h], ['car', 0x1d6fb8, 'raptor', 5, 1]);
    feed(c, S({ anim: 'idle' })); assert.strictEqual(c.b.veh[2], undefined);
    r = feed(c, S({ anim: 'drive', veh: 2, vh: 0, vv: 3, vs: 0, vk: 'bike', vc: 0xc0392b })); assert.strictEqual(r.vis, true); assert.strictEqual(r.d.seat.bike, true); assert.strictEqual(c.b.veh[2].model, '');
    c.rp.removePlayer('b'); assert.deepStrictEqual(c.b.veh, {});
    const d = mk(); feed(d, S({ anim: 'drive', veh: 2, vh: 0, vv: 0, vs: 0, vk: 'car', vc: 1 })); d.rp.clear(); assert.deepStrictEqual(d.b.veh, {});
  });
  t('bought vehicle: two drivers each get their own ghost, interpolation keeps the description', () => {
    const c = mk(); c.rp.setRoom([{ id: 'me', name: 'Me' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }], 'me');
    const per = {}; c.b.driveVehicle = (id, k, p) => { per[id] = p; return {}; };
    c.clock.t += 100; c.rp.onStates([S({ anim: 'drive', veh: 2, vh: 0, vv: 1, vs: 0, vk: 'car', vc: 1 }), S({ id: 'c', anim: 'drive', veh: 2, vh: 0, vv: 1, vs: 0, vk: 'bike', vc: 2, vm: 'dream' })]); c.rp.update(0.1);
    assert.deepStrictEqual([per.b.kind, per.b.col, per.c.kind, per.c.col, per.c.model], ['car', 1, 'bike', 2, 'dream']);
  });

  for (const [name, fn] of tests) { try { fn(); console.log('  ok -', name); } catch (e) { console.error('  FAIL -', name, '\n', e.stack); process.exitCode = 1; } }
  console.log(`vehicleSync: ${tests.length}/${tests.length} tests run`);
})();
