'use strict';
// Phase 3p: vehicles bought by one family member belong to everybody in the room. No browser involved.
const assert = require('assert');
const { FakeIO } = require('./helpers/fakeIO');
const { RoomManager } = require('../multiplayer/roomManager');
const { attachSocketHandlers } = require('../multiplayer/socketHandlers');
const { validateVehBuy, validateState } = require('../multiplayer/stateValidator');

const quiet = { error() {} };
const tests = []; const t = (n, f) => tests.push([n, f]);
const setup = () => {
  const io = new FakeIO(), m = new RoomManager(), sync = attachSocketHandlers(io, m, quiet, { tickMs: 0 });
  const a = io.connect('a'); a.send('createRoom', {}); const code = a.last('roomCreated').room.code;
  const b = io.connect('b'); b.send('joinRoom', { code }); a.clear(); b.clear();
  return { io, m, sync, a, b, code };
};

t('validator: good purchase passes, bad ones fail, extra fields dropped', () => {
  const ok = validateVehBuy({ uid: 'abc123xyz', kind: 'car', col: 0x1d6fb8, model: 'raptor', evil: 1 }); assert.ok(ok.ok); assert.deepStrictEqual(ok.veh, { uid: 'abc123xyz', kind: 'car', col: 0x1d6fb8, model: 'raptor' });
  assert.strictEqual(validateVehBuy({ uid: 'abc123', kind: 'bike', col: 5 }).veh.model, undefined);
  for (const bad of [null, {}, { uid: 'x', kind: 'car', col: 1 }, { uid: 'abc123', kind: 'boat', col: 1 }, { uid: 'abc123', kind: 'car', col: -1 }, { uid: 'abc123', kind: 'car', col: 1, model: 'ufo' }, { uid: 'ab c123', kind: 'car', col: 1 }, { uid: 'abc123', kind: 'car', col: 1.5 }]) assert.strictEqual(validateVehBuy(bad).ok, false, JSON.stringify(bad));
});
t('purchase is relayed to the others only (not back to the buyer)', () => {
  const { a, b } = setup(); a.send('vehBuy', { uid: 'veh00001', kind: 'bike', col: 0x15161a, model: 'bmw' });
  assert.deepStrictEqual(b.all('vehBought').pop(), { uid: 'veh00001', kind: 'bike', col: 0x15161a, model: 'bmw' }); assert.strictEqual(a.all('vehBought').length, 0);
});
t('invalid purchases and duplicates are ignored', () => {
  const { a, b } = setup(); a.send('vehBuy', { uid: 'x', kind: 'car', col: 1 }); a.send('vehBuy', 'junk'); assert.strictEqual(b.all('vehBought').length, 0);
  a.send('vehBuy', { uid: 'veh00002', kind: 'car', col: 1 }); a.send('vehBuy', { uid: 'veh00002', kind: 'car', col: 1 }); assert.strictEqual(b.all('vehBought').length, 1);
});
t('late joiners get the list of family vehicles; leaving does not lose them while the room lives', () => {
  const { io, a, code } = setup(); a.send('vehBuy', { uid: 'veh00003', kind: 'car', col: 2 }); a.send('vehBuy', { uid: 'veh00004', kind: 'bike', col: 3 });
  const l = io.connect('l'); l.send('joinRoom', { code }); assert.deepStrictEqual(l.all('vehList').pop().list.map(v => v.uid), ['veh00003', 'veh00004']);
});
t('purchases are rate limited', () => {
  const { a, b } = setup(); for (let i = 0; i < 20; i++) a.send('vehBuy', { uid: 'veh1000' + i, kind: 'car', col: 1 });
  assert.ok(b.all('vehBought').length <= 7);
});
t('driving a family vehicle carries its uid; a bad uid is dropped', () => {
  const base = { x: 18, y: 0, z: 10, yaw: 0, anim: 'drive', char: 'girl', outfit: 0, veh: 2, vh: 0, vv: 1, vs: 0, vk: 'car', vc: 1 };
  assert.strictEqual(validateState({ ...base, vu: 'veh00005' }).state.vu, 'veh00005');
  assert.strictEqual(validateState({ ...base, vu: 'bad id!' }).state.vu, undefined);
  const { a, b, sync } = setup(); a.send('playerState', { ...base, vu: 'veh00005' }); sync.flush();
  assert.strictEqual(b.all('playerStates').pop().states.find(x => x.id === 'a').vu, 'veh00005');
});

  t('passenger on a bought vehicle: validator, relay, netState', () => {
    const base = { x: 18, y: 0, z: 10, yaw: 0, anim: 'ride', char: 'girl', outfit: 0, veh: 2 };
    assert.strictEqual(validateState({ ...base, rd: 'DrvId-1_x' }).state.rd, 'DrvId-1_x');
    for (const bad of [{}, { rd: '' }, { rd: 'a b' }, { rd: 5 }, { rd: 'x'.repeat(41) }]) assert.strictEqual(validateState({ ...base, ...bad }).ok, false, JSON.stringify(bad));
    assert.strictEqual(validateState({ ...base, veh: 3, rd: 'abc' }).ok, false);
    const { a, b, sync } = setup(); a.send('playerState', { ...base, rd: 'zzz' }); sync.flush();
    const st = b.all('playerStates').pop().states.find(x => x.id === 'a'); assert.deepStrictEqual([st.anim, st.veh, st.rd], ['ride', 2, 'zzz']);
  });
(async () => {
  const net = await import('../multiplayer/netState.mjs');
  const { RemotePlayers } = await import('../multiplayer/remotePlayers.mjs');
  t('netState sends the uid; remote driver passes it to the bridge', () => {
    const s = net.buildNetState({ x: 1, y: 0, z: 1, yaw: 0, vx: 0, vz: 0, onGround: true, driving: true, veh: 2, vh: 0, vv: 1, vs: 0, vd: { k: 'car', c: 1, m: '', u: 'veh00006' }, char: 'boy', outfit: 0 });
    assert.strictEqual(s.vu, 'veh00006');
    assert.strictEqual('vu' in net.buildNetState({ x: 1, y: 0, z: 1, yaw: 0, vx: 0, vz: 0, onGround: true, driving: true, veh: 2, vh: 0, vv: 1, vs: 0, vd: { k: 'car', c: 1, m: '', u: '' }, char: 'boy', outfit: 0 }), false);
    let got = null, t0 = 0; const b = { createAvatar: () => ({ group: { visible: true }, drive() {} }), disposeAvatar() {}, driveVehicle: (id, k, p) => { got = { k, ...p }; return {}; }, releaseVehicle() {} };
    const rp = new RemotePlayers({ bridge: b, now: () => t0, interpDelayMs: 0, log: quiet }); rp.setRoom([{ id: 'me', name: 'Me' }, { id: 'b', name: 'B' }], 'me');
    t0 += 100; rp.onStates([{ id: 'b', x: 0, y: 0, z: 0, yaw: 0, anim: 'drive', char: 'boy', outfit: 0, veh: 2, vh: 0, vv: 1, vs: 0, vk: 'car', vc: 1, vu: 'veh00006' }]); rp.update(0.1);
    assert.strictEqual(got.uid, 'veh00006');
  });

  t('passenger on a bought vehicle: netState sends rd; remote avatar passes the driver id and frees the seat', () => {
    const loc = { x: 1, y: 0, z: 1, yaw: 0, vx: 0, vz: 0, onGround: true, driving: false, ride: 2, rd: 'drv1', char: 'boy', outfit: 0 };
    const s = net.buildNetState(loc); assert.deepStrictEqual([s.anim, s.veh, s.rd], ['ride', 2, 'drv1']);
    assert.strictEqual(net.buildNetState({ ...loc, rd: null }).anim, 'idle');
    const calls = []; let t0 = 0; const b = { createAvatar: () => ({ group: { visible: true }, drive() {} }), disposeAvatar() {}, rideVehicle: (id, k, rd, me) => { calls.push(['ride', id, k, rd, me]); return {}; }, unrideVehicle: (id, k, rd) => calls.push(['unride', id, k, rd]) };
    const rp = new RemotePlayers({ bridge: b, now: () => t0, interpDelayMs: 0, log: quiet }); rp.setRoom([{ id: 'me', name: 'Me' }, { id: 'b', name: 'B' }], 'me');
    const st = { id: 'b', x: 0, y: 0, z: 0, yaw: 0, anim: 'ride', char: 'boy', outfit: 0, veh: 2, rd: 'drv1' };
    t0 += 100; rp.onStates([st]); rp.update(0.1); assert.deepStrictEqual(calls[0], ['ride', 'b', 2, 'drv1', 'me']);
    t0 += 100; rp.onStates([{ ...st, anim: 'idle', veh: undefined, rd: undefined }]); rp.update(0.1); assert.deepStrictEqual(calls.at(-1), ['unride', 'b', 2, 'drv1']);
  });
  for (const [name, fn] of tests) { try { fn(); console.log('  ok -', name); } catch (e) { console.error('  FAIL -', name, '\n', e.stack); process.exitCode = 1; } }
  console.log(`vehicleShare: ${tests.length}/${tests.length} tests run`);
})();
