'use strict';
// Tests the event layer with a fake Socket.IO (real socket.io isn't needed for the logic).
const assert = require('assert');
const { EventEmitter } = require('events');
const { RoomManager } = require('../multiplayer/roomManager');
const { attachSocketHandlers } = require('../multiplayer/socketHandlers');

class FakeIO extends EventEmitter {
  constructor() { super(); this.channels = new Map(); this.sockets = new Map(); }
  members(ch) { return this.channels.get(ch) || new Set(); }
  to(ch) { return { emit: (ev, d) => this.members(ch).forEach(s => s.inbox.push([ev, d])) }; }
  connect(id) {
    const io = this, s = new EventEmitter(); s.id = id; s.inbox = [];
    s.emit_ = s.emit; // server->client recorded in inbox
    s.emit = (ev, d) => { s.inbox.push([ev, d]); return true; };
    s.join = ch => { if (!io.channels.has(ch)) io.channels.set(ch, new Set()); io.channels.get(ch).add(s); };
    s.leave = ch => { const c = io.channels.get(ch); if (c) { c.delete(s); if (!c.size) io.channels.delete(ch); } };
    s.to = ch => ({ emit: (ev, d) => io.members(ch).forEach(o => { if (o !== s) o.inbox.push([ev, d]); }) });
    // client->server
    s.send = (ev, d) => EventEmitter.prototype.emit.call(s, ev, d);
    s.last = ev => { for (let i = s.inbox.length - 1; i >= 0; i--) if (s.inbox[i][0] === ev) return s.inbox[i][1]; };
    s.count = ev => s.inbox.filter(x => x[0] === ev).length;
    io.sockets.set(id, s); this.emit('connection', s); return s;
  }
}
const quiet = { error() {} };
let n = 0; const t = (name, fn) => { fn(); n++; console.log('  ok -', name); };
const fresh = (opts) => { const io = new FakeIO(), m = new RoomManager(opts); attachSocketHandlers(io, m, quiet); return { io, m }; };

t('create -> roomCreated; join -> roomJoined + playerJoined to others only', () => {
  const { io } = fresh(); const a = io.connect('A'), b = io.connect('B');
  a.send('createRoom', { name: 'Ann' });
  const code = a.last('roomCreated').room.code; assert.strictEqual(a.last('roomCreated').isHost, true);
  b.send('joinRoom', { code, name: 'Bob' });
  assert.strictEqual(b.last('roomJoined').room.players.length, 2);
  assert.strictEqual(a.last('playerJoined').player.name, 'Bob');
  assert.strictEqual(b.count('playerJoined'), 0);
});
t('leaveRoom -> playerLeft to others, roomLeft to leaver; disconnect also notifies', () => {
  const { io, m } = fresh(); const a = io.connect('A'), b = io.connect('B'), c = io.connect('C');
  a.send('createRoom', {}); const code = a.last('roomCreated').room.code;
  b.send('joinRoom', { code }); c.send('joinRoom', { code });
  b.send('leaveRoom'); assert.strictEqual(a.last('playerLeft').player.id, 'B'); assert.strictEqual(b.count('roomLeft'), 1);
  c.emit_ ? null : null; EventEmitter.prototype.emit.call(c, 'disconnect');
  assert.strictEqual(a.last('playerLeft').player.id, 'C');
  EventEmitter.prototype.emit.call(a, 'disconnect'); assert.strictEqual(m.roomCount, 0); assert.strictEqual(io.channels.size, 0);
});
t('rooms are isolated (no cross-room events)', () => {
  const { io } = fresh(); const a = io.connect('A'), b = io.connect('B'), c = io.connect('C');
  a.send('createRoom', {}); b.send('createRoom', {}); const cb = b.last('roomCreated').room.code;
  c.send('joinRoom', { code: cb });
  assert.strictEqual(a.count('playerJoined'), 0); assert.strictEqual(b.count('playerJoined'), 1);
});
t('errors: invalid code, unknown, full, duplicate, not in room, bad payloads', () => {
  const { io } = fresh({ maxPlayers: 2 }); const a = io.connect('A'), b = io.connect('B'), c = io.connect('C');
  a.send('createRoom', null); const code = a.last('roomCreated').room.code;
  b.send('joinRoom', { code: 'zz' }); assert.strictEqual(b.last('roomError').code, 'INVALID_CODE');
  b.send('joinRoom', { code: 'ABCDEF' }); assert.strictEqual(b.last('roomError').code, 'ROOM_NOT_FOUND');
  b.send('joinRoom', 'string'); assert.strictEqual(b.last('roomError').code, 'INVALID_PAYLOAD');
  b.send('joinRoom', [1]); assert.strictEqual(b.last('roomError').code, 'INVALID_PAYLOAD');
  b.send('joinRoom', { code }); b.send('joinRoom', { code });
  assert.strictEqual(b.last('roomError').code, 'ALREADY_IN_ROOM');
  c.send('joinRoom', { code }); assert.strictEqual(c.last('roomError').code, 'ROOM_FULL');
  c.send('leaveRoom'); assert.strictEqual(c.last('roomError').code, 'NOT_IN_ROOM');
  a.send('createRoom', {}); assert.strictEqual(a.last('roomError').code, 'ALREADY_IN_ROOM');
});
t('rate limiting blocks event floods and code guessing', () => {
  const { io } = fresh(); const a = io.connect('A');
  for (let i = 0; i < 40; i++) a.send('joinRoom', { code: 'ABCDEF' });
  assert.strictEqual(a.last('roomError').code, 'RATE_LIMITED');
});
t('server survives handler exceptions (hostile payload getters)', () => {
  const { io } = fresh(); const a = io.connect('A');
  const evil = { get name() { throw new Error('boom'); } };
  a.send('createRoom', evil); assert.strictEqual(a.last('roomError').code, 'INTERNAL_ERROR');
});
console.log(`socketHandlers: ${n} tests passed`);
