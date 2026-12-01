'use strict';
// Phase 3 (doors): server-side door synchronisation with the real handlers and a fake Socket.IO transport.
const assert = require('assert');
const { FakeIO } = require('./helpers/fakeIO');
const { RoomManager } = require('../multiplayer/roomManager');
const { attachSocketHandlers } = require('../multiplayer/socketHandlers');
const { validateDoor, MAX_DOORS } = require('../multiplayer/stateValidator');

const quiet = { error() {} };
let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('  ok -', name); };
const setup = () => { const io = new FakeIO(), manager = new RoomManager(), sync = attachSocketHandlers(io, manager, quiet, { tickMs: 0 }); return { io, manager, sync }; };
function room(env, n, prefix = 'p') {
  const socks = []; let code;
  for (let i = 0; i < n; i++) { const s = env.io.connect(prefix + i); socks.push(s); if (!i) { s.send('createRoom', {}); code = s.last('roomCreated').room.code; } else s.send('joinRoom', { code }); }
  return { socks, code };
}

t('opening a door reaches the other players only, with the opener\'s id', () => {
  const env = setup(); const { socks: [a, b, c] } = room(env, 3); [a, b, c].forEach(s => s.clear());
  a.send('doorToggle', { i: 4, open: true });
  assert.deepStrictEqual(b.last('doorState'), { i: 4, open: true, by: a.id });
  assert.deepStrictEqual(c.last('doorState'), { i: 4, open: true, by: a.id });
  assert.strictEqual(a.all('doorState').length, 0);               // not echoed to the sender
  a.send('doorToggle', { i: 4, open: false });
  assert.strictEqual(b.last('doorState').open, false);
});
t('doors are per room (other rooms never see them)', () => {
  const env = setup(); const r1 = room(env, 2, 'x'), r2 = room(env, 2, 'y'); [...r1.socks, ...r2.socks].forEach(s => s.clear());
  r1.socks[0].send('doorToggle', { i: 1, open: true });
  assert.strictEqual(r1.socks[1].all('doorState').length, 1);
  r2.socks.forEach(s => assert.strictEqual(s.all('doorState').length, 0));
  const late = env.io.connect('late'); late.send('joinRoom', { code: r2.code });
  assert.strictEqual(late.all('doorStates').length, 0);           // room 2 has no open doors
});
t('players joining later receive the doors that are already open', () => {
  const env = setup(); const { socks: [a, b], code } = room(env, 2);
  a.send('doorToggle', { i: 7, open: true }); b.send('doorToggle', { i: 2, open: true }); a.send('doorToggle', { i: 7, open: false }); b.send('doorToggle', { i: 9, open: true });
  const c = env.io.connect('c'); c.send('joinRoom', { code });
  assert.deepStrictEqual(c.last('doorStates'), { code, open: [2, 9] });
});
t('invalid door data is ignored and never relayed', () => {
  const env = setup(); const { socks: [a, b] } = room(env, 2); b.clear();
  const bad = [null, undefined, 'x', 5, [], {}, { i: -1, open: true }, { i: MAX_DOORS, open: true }, { i: 1.5, open: true }, { i: '3', open: true }, { i: NaN, open: true }, { i: 1e9, open: true },
    { i: 3, open: 'yes' }, { i: 3, open: 1 }, { i: 3 }, { open: true }, { i: [1], open: true }];
  bad.forEach(p => a.send('doorToggle', p));
  assert.strictEqual(b.all('doorState').length, 0);
  assert.strictEqual(env.manager.getOpenDoors(env.manager.getRoomCodeOf(a.id)).length, 0);
  a.send('doorToggle', { i: 3, open: true, evil: 1, by: 'someone-else' });   // extra fields are dropped, "by" cannot be spoofed
  assert.deepStrictEqual(b.last('doorState'), { i: 3, open: true, by: a.id });
});
t('a player outside any room, or after leaving, cannot toggle doors', () => {
  const env = setup(); const { socks: [a, b] } = room(env, 2); const loner = env.io.connect('loner'); b.clear();
  loner.send('doorToggle', { i: 1, open: true }); assert.strictEqual(b.all('doorState').length, 0);
  a.send('leaveRoom'); a.send('doorToggle', { i: 2, open: true }); assert.strictEqual(b.all('doorState').length, 0);
});
t('door spam is rate-limited', () => {
  const env = setup(); const { socks: [a, b] } = room(env, 2); b.clear();
  for (let n = 0; n < 500; n++) a.send('doorToggle', { i: n % 50, open: n % 2 === 0 });
  assert(b.all('doorState').length <= 30, `relayed ${b.all('doorState').length}`);
});
t('door memory is freed when the room is deleted; validator bounds the set', () => {
  const env = setup(); const { socks: [a], code } = room(env, 1);
  for (let i = 0; i < 2000; i++) a.send('doorToggle', { i: i % 600, open: true });
  assert(env.manager.getOpenDoors(code).length <= MAX_DOORS);
  a.disconnect(); assert.strictEqual(env.manager.getOpenDoors(code).length, 0); assert.strictEqual(env.manager.roomCount, 0);
  assert.strictEqual(validateDoor({ i: 0, open: false }).ok, true);
});
console.log(`doorSync: ${passed} tests passed`);
