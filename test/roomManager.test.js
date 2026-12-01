'use strict';
const assert = require('assert');
const { RoomManager, CODE_ALPHABET } = require('../multiplayer/roomManager');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('  ok -', name); };
const code = e => e.code;

t('creates a 6-char code from the safe alphabet', () => {
  const m = new RoomManager(); const { room } = m.createRoom('a', 'Ann');
  assert.strictEqual(room.code.length, 6);
  assert([...room.code].every(c => CODE_ALPHABET.includes(c)));
  assert.strictEqual(room.hostId, 'a');
});
t('1000 generated codes are unique', () => {
  const m = new RoomManager({ maxRooms: 5000 }); const s = new Set();
  for (let i = 0; i < 1000; i++) s.add(m.createRoom('p' + i, '').room.code);
  assert.strictEqual(s.size, 1000);
});
t('join works, lowercase/whitespace code accepted', () => {
  const m = new RoomManager(); const c = m.createRoom('a', 'A').room.code;
  const r = m.joinRoom(' ' + c.toLowerCase() + ' ', 'b', 'B');
  assert.strictEqual(r.room.players.length, 2);
});
t('invalid / unknown codes rejected', () => {
  const m = new RoomManager();
  for (const bad of ['', 'abc', 'ABCDEFG', 'AB CDE', 'OOOOOO', null, undefined, 123, {}, ['ABCDEF']])
    assert.throws(() => m.joinRoom(bad, 'x', ''), e => code(e) === 'INVALID_CODE');
  assert.throws(() => m.joinRoom('ABCDEF', 'x', ''), e => code(e) === 'ROOM_NOT_FOUND');
});
t('full room rejected at configurable max (8 default)', () => {
  const m = new RoomManager(); const c = m.createRoom('p0', '').room.code;
  for (let i = 1; i < 8; i++) m.joinRoom(c, 'p' + i, '');
  assert.throws(() => m.joinRoom(c, 'p8', ''), e => code(e) === 'ROOM_FULL');
  const m2 = new RoomManager({ maxPlayers: 2 }); const c2 = m2.createRoom('a', '').room.code; m2.joinRoom(c2, 'b', '');
  assert.throws(() => m2.joinRoom(c2, 'c', ''), e => code(e) === 'ROOM_FULL');
});
t('duplicate join / create while in a room rejected', () => {
  const m = new RoomManager(); const c = m.createRoom('a', '').room.code;
  assert.throws(() => m.joinRoom(c, 'a', ''), e => code(e) === 'ALREADY_IN_ROOM');
  assert.throws(() => m.createRoom('a', ''), e => code(e) === 'ALREADY_IN_ROOM');
  const c2 = new RoomManager();
  assert.strictEqual(m.getRoom(c).players.length, 1);
});
t('empty rooms are deleted; maps do not leak', () => {
  const m = new RoomManager(); const c = m.createRoom('a', '').room.code; m.joinRoom(c, 'b', '');
  assert.strictEqual(m.leaveRoom('a').roomDeleted, false);
  assert.strictEqual(m.leaveRoom('b').roomDeleted, true);
  assert.strictEqual(m.roomCount, 0); assert.strictEqual(m.playerCount, 0);
  assert.strictEqual(m.leaveRoom('b'), null);
  assert.throws(() => m.joinRoom(c, 'z', ''), e => code(e) === 'ROOM_NOT_FOUND');
});
t('host migrates when host leaves', () => {
  const m = new RoomManager(); const c = m.createRoom('a', '').room.code; m.joinRoom(c, 'b', ''); m.joinRoom(c, 'c', '');
  const r = m.leaveRoom('a'); assert.strictEqual(r.newHostId, 'b'); assert.strictEqual(m.getRoom(c).hostId, 'b');
});
t('rooms are isolated and a player can rejoin after leaving', () => {
  const m = new RoomManager(); const c1 = m.createRoom('a', '').room.code, c2 = m.createRoom('b', '').room.code;
  assert.notStrictEqual(c1, c2); assert.strictEqual(m.getRoom(c1).players.length, 1);
  m.leaveRoom('a'); assert.strictEqual(m.joinRoom(c2, 'a', '').room.players.length, 2);
});
t('names are sanitised', () => {
  assert.strictEqual(RoMn('  hi\u0000\n  there '), 'hi there');
  assert.strictEqual(RoMn('x'.repeat(100)).length, 16);
  assert.match(RoMn('   ', 'abcd1234'), /^Player-ABCD$/);
  assert.match(RoMn({ a: 1 }, 'zz'), /^Player-ZZ$/);
  assert.strictEqual(RoMn('សួស្តី'), 'សួស្តី');
  function RoMn(...a) { return RoomManager.sanitizeName(...a); }
});
t('maxRooms cap enforced', () => {
  const m = new RoomManager({ maxRooms: 2 }); m.createRoom('a', ''); m.createRoom('b', '');
  assert.throws(() => m.createRoom('c', ''), e => code(e) === 'SERVER_BUSY');
});
console.log(`roomManager: ${n} tests passed`);
