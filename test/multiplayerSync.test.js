'use strict';
// Server-side movement sync: real RoomManager + real socket handlers + fake Socket.IO transport.
const assert = require('assert');
const { FakeIO } = require('./helpers/fakeIO');
const { RoomManager } = require('../multiplayer/roomManager');
const { attachSocketHandlers } = require('../multiplayer/socketHandlers');
const { validateState } = require('../multiplayer/stateValidator');

const quiet = { error() {} };
let passed = 0;
function t(name, fn) { fn(); passed++; console.log('  ok -', name); }
function setup(opts) {
  const io = new FakeIO(), manager = new RoomManager(opts), sync = attachSocketHandlers(io, manager, quiet, { tickMs: 0 });
  return { io, manager, sync };
}
const st = (x, z, extra = {}) => ({ x, y: 0, z, yaw: 0.5, anim: 'walk', char: 'boy', outfit: 0, ...extra });
function makeRoom(env, n, prefix = 'p') {
  const socks = []; let code;
  for (let i = 0; i < n; i++) {
    const s = env.io.connect(`${prefix}${i}`); socks.push(s);
    if (i === 0) { s.send('createRoom', { name: `Player${i}` }); code = s.last('roomCreated').room.code; }
    else s.send('joinRoom', { code, name: `Player${i}` });
  }
  return { socks, code };
}
const statesOf = s => s.all('playerStates').flatMap(b => b.states);

t('2 players join the same room and see each other (unique ids)', () => {
  const env = setup(); const { socks: [a, b] } = makeRoom(env, 2);
  assert.notStrictEqual(a.id, b.id);
  assert.strictEqual(b.last('roomJoined').room.players.length, 2);
  assert.strictEqual(a.last('playerJoined').player.id, b.id);
});

t('2 players moving simultaneously: every update arrives, in order, in per-tick batches', () => {
  const env = setup(); const { socks: [a, b] } = makeRoom(env, 2);
  for (let i = 1; i <= 20; i++) {
    a.send('playerState', st(i, 0)); b.send('playerState', st(0, -i, { anim: 'run' }));
    env.sync.flush();
  }
  const seenByA = statesOf(a).filter(s => s.id === b.id), seenByB = statesOf(b).filter(s => s.id === a.id);
  assert.deepStrictEqual(seenByA.map(s => s.z), Array.from({ length: 20 }, (_, i) => -(i + 1)));
  assert.deepStrictEqual(seenByB.map(s => s.x), Array.from({ length: 20 }, (_, i) => i + 1));
  assert(seenByA.every(s => s.anim === 'run') && seenByB.every(s => s.anim === 'walk'));
  assert.strictEqual(a.all('playerStates').length, 20);   // ONE message per tick, not one per player
});

t('several updates between two ticks are coalesced into the latest one', () => {
  const env = setup(); const { socks: [a, b] } = makeRoom(env, 2);
  for (let i = 1; i <= 5; i++) a.send('playerState', st(i, 0));
  env.sync.flush();
  const got = statesOf(b).filter(s => s.id === a.id);
  assert.strictEqual(got.length, 1); assert.strictEqual(got[0].x, 5);
  env.sync.flush();   // nothing new -> nothing sent
  assert.strictEqual(statesOf(b).filter(s => s.id === a.id).length, 1);
});

t('8 players in one room: all sync; the 9th is rejected', () => {
  const env = setup(); const { socks, code } = makeRoom(env, 8);
  socks.forEach((s, i) => s.send('playerState', st(i * 3, i * 2, { anim: i % 2 ? 'run' : 'idle' })));
  env.sync.flush();
  for (const s of socks) {
    const latest = new Map(statesOf(s).map(x => [x.id, x]));
    assert.strictEqual(latest.size, 8);
    socks.forEach((o, i) => { assert.strictEqual(latest.get(o.id).x, i * 3); assert.strictEqual(latest.get(o.id).z, i * 2); });
  }
  const ninth = env.io.connect('p8'); ninth.send('joinRoom', { code });
  assert.strictEqual(ninth.last('roomError').code, 'ROOM_FULL');
  ninth.send('playerState', st(1, 1)); env.sync.flush();
  assert.strictEqual(statesOf(ninth).length, 0);   // a rejected player receives nothing
  assert.strictEqual(env.manager.getRoom(code).players.length, 8);
});

t('players in separate rooms never see each other', () => {
  const env = setup(); const r1 = makeRoom(env, 3, 'r1_'), r2 = makeRoom(env, 3, 'r2_');
  assert.notStrictEqual(r1.code, r2.code);
  r1.socks.forEach((s, i) => s.send('playerState', st(10 + i, 1)));
  r2.socks.forEach((s, i) => s.send('playerState', st(-10 - i, -1)));
  env.sync.flush();
  const ids1 = new Set(r1.socks.map(s => s.id)), ids2 = new Set(r2.socks.map(s => s.id));
  for (const s of r1.socks) assert(statesOf(s).length && statesOf(s).every(x => ids1.has(x.id) && x.x > 0));
  for (const s of r2.socks) assert(statesOf(s).length && statesOf(s).every(x => ids2.has(x.id) && x.x < 0));
  // a player outside any room is ignored too
  const loner = env.io.connect('loner'); loner.send('playerState', st(5, 5)); env.sync.flush();
  assert.strictEqual(env.manager.getPlayerState('loner'), null);
});

t('a player can only move their OWN character (spoofed ids are ignored)', () => {
  const env = setup(); const { socks: [a, b, c] } = makeRoom(env, 3);
  b.send('playerState', st(7, 7)); env.sync.flush();
  a.send('playerState', { ...st(99, 99), id: b.id, playerId: b.id, hostId: b.id });
  env.sync.flush();
  assert.strictEqual(env.manager.getPlayerState(b.id).x, 7);       // B untouched
  assert.strictEqual(env.manager.getPlayerState(a.id).x, 99);      // the update was applied to A only
  const fromA = statesOf(c).filter(s => s.id === a.id).pop();
  assert.strictEqual(fromA.x, 99); assert.strictEqual(Object.keys(fromA).sort().join(), 'anim,char,id,outfit,x,y,yaw,z');
});

t('invalid movement data is rejected and never relayed', () => {
  const env = setup(); const { socks: [a, b] } = makeRoom(env, 2);
  a.send('playerState', st(1, 1)); env.sync.flush(); b.clear();
  const good = st(2, 2);
  const bad = [
    null, undefined, 'str', 42, [], [1, 2, 3], {},
    { ...good, x: NaN }, { ...good, y: Infinity }, { ...good, z: -Infinity }, { ...good, yaw: 'a' }, { ...good, x: '5' },
    { ...good, x: 1e9 }, { ...good, z: -1e9 }, { ...good, y: 1e6 }, { ...good, y: -500 },
    { ...good, anim: 'fly' }, { ...good, anim: 5 }, { ...good, anim: undefined },
    { ...good, char: 'dog' }, { ...good, char: {} }, { ...good, outfit: 3 }, { ...good, outfit: -1 }, { ...good, outfit: 1.5 }, { ...good, outfit: '1' },
    { x: {}, y: 0, z: 0, yaw: 0, anim: 'idle', char: 'boy' },
    JSON.parse('{"__proto__":{"admin":true},"x":"1","y":0,"z":1,"yaw":0,"anim":"idle","char":"boy"}'),
  ];
  for (const p of bad) a.send('playerState', p);
  env.sync.flush();
  assert.strictEqual(b.all('playerStates').length, 0, 'nothing invalid may reach other players');
  assert.strictEqual(env.manager.getPlayerState(a.id).x, 1);       // last good state kept
  a.send('playerState', good); env.sync.flush();                    // and the server still works
  assert.strictEqual(statesOf(b).pop().x, 2);
  assert.strictEqual(({}).admin, undefined);                        // no prototype pollution
});

t('validator normalises yaw, rounds numbers, strips unknown fields', () => {
  const r = validateState({ x: 1.23456, y: 0, z: 2, yaw: 7, anim: 'idle', char: 'girl', evil: 1, outfit: 2 });
  assert(r.ok); assert.strictEqual(r.state.x, 1.23); assert(r.state.yaw > -Math.PI && r.state.yaw <= Math.PI);
  assert.strictEqual(r.state.evil, undefined);
  assert.strictEqual(validateState({ x: 1, y: 0, z: 2, yaw: 0, anim: 'idle', char: 'girl' }).state.outfit, 0);
});

t('flooding is rate-limited (message spam cannot saturate a room)', () => {
  const env = setup(); const { socks: [a, b] } = makeRoom(env, 2);
  for (let i = 0; i < 500; i++) a.send('playerState', st(i % 100, 0));
  const lastApplied = env.manager.getPlayerState(a.id);
  assert(lastApplied, 'some updates are accepted');
  // 500 sent instantly: only the burst allowance (~40) may pass, so the last accepted one has a small index
  assert(lastApplied.x < 60, `accepted too many: x=${lastApplied.x}`);
  env.sync.flush(); assert.strictEqual(statesOf(b).length, 1);
});

t('teleports (character switch) are flagged so clients snap instead of gliding', () => {
  const env = setup(); const { socks: [a, b] } = makeRoom(env, 2);
  a.send('playerState', st(0, 0)); env.sync.flush();
  a.send('playerState', st(150, 100)); env.sync.flush();           // 180 m in ~0 ms
  assert.strictEqual(statesOf(b).filter(s => s.id === a.id).pop().tp, true);
  a.send('playerState', st(150.2, 100)); env.sync.flush();         // normal step afterwards
  assert.strictEqual(statesOf(b).filter(s => s.id === a.id).pop().tp, undefined);
});

t('disconnect: others get playerLeft, state is purged, empty room is deleted, no leaks', () => {
  const env = setup(); const { socks: [a, b, c], code } = makeRoom(env, 3);
  [a, b, c].forEach((s, i) => s.send('playerState', st(i, i)));
  b.disconnect(); env.sync.flush();
  assert.strictEqual(a.last('playerLeft').player.id, b.id); assert.strictEqual(c.last('playerLeft').player.id, b.id);
  assert.strictEqual(a.last('playerLeft').room.players.length, 2);
  a.clear(); b.send('playerState', st(50, 50)); env.sync.flush();    // a dead socket cannot inject updates
  assert.strictEqual(a.all('playerStates').length, 0);
  a.disconnect(); c.disconnect(); env.sync.flush();
  assert.strictEqual(env.manager.roomCount, 0); assert.strictEqual(env.manager.playerCount, 0);
  assert.strictEqual(env.manager.dirtyRooms.size, 0); assert.strictEqual(env.io.channels.size, 0);
  assert.throws(() => env.manager.joinRoom(code, 'x', ''), e => e.code === 'ROOM_NOT_FOUND');
});

t('reconnection: new socket rejoins by code, gets everyone\'s current position; old id is gone', () => {
  const env = setup(); const { socks: [a, b], code } = makeRoom(env, 2);
  a.send('playerState', st(11, 12, { anim: 'idle' })); b.send('playerState', st(20, 21)); env.sync.flush();
  b.disconnect(); a.clear();
  const b2 = env.io.connect('b-new-socket');
  assert.notStrictEqual(b2.id, b.id);
  b2.send('joinRoom', { code, name: 'Player1' });
  assert.strictEqual(b2.last('roomJoined').room.players.length, 2);
  assert(!b2.last('roomJoined').room.players.some(p => p.id === b.id), 'old connection must not linger');
  const snap = b2.last('playerStates').states;                       // late-joiner snapshot
  assert.strictEqual(snap.length, 1); assert.strictEqual(snap[0].id, a.id); assert.strictEqual(snap[0].x, 11); assert.strictEqual(snap[0].tp, true);
  assert.strictEqual(a.last('playerJoined').player.id, b2.id);
  b2.send('playerState', st(30, 31)); env.sync.flush();
  assert.strictEqual(statesOf(a).pop().id, b2.id);
  // if everybody left meanwhile the room is gone and rejoining fails cleanly
  a.disconnect(); b2.disconnect();
  const b3 = env.io.connect('b3'); b3.send('joinRoom', { code });
  assert.strictEqual(b3.last('roomError').code, 'ROOM_NOT_FOUND');
});

t('after leaving a room a player\'s updates stop; rejoining another room works', () => {
  const env = setup(); const { socks: [a, b] } = makeRoom(env, 2);
  b.send('leaveRoom'); a.clear(); b.send('playerState', st(5, 5)); env.sync.flush();
  assert.strictEqual(a.all('playerStates').length, 0);
  b.send('createRoom', {}); b.send('playerState', st(6, 6)); env.sync.flush();
  assert.strictEqual(statesOf(a).length, 0);                          // different room now
  assert.strictEqual(statesOf(b).length, 1);
});

console.log(`multiplayerSync (server): ${passed} tests passed`);
