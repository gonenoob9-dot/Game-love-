'use strict';
// Phase 3c (hug between players): server relay rules + validator, with a fake Socket.IO transport.
const assert = require('assert');
const { FakeIO } = require('./helpers/fakeIO');
const { RoomManager } = require('../multiplayer/roomManager');
const { attachSocketHandlers } = require('../multiplayer/socketHandlers');
const { validateState } = require('../multiplayer/stateValidator');

const quiet = { error() {} };
let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('  ok -', name); };
const setup = () => { const io = new FakeIO(), manager = new RoomManager(); attachSocketHandlers(io, manager, quiet, { tickMs: 0 }); return { io, manager }; };
function room(env, n, prefix = 'p') {
  const socks = []; let code;
  for (let i = 0; i < n; i++) { const s = env.io.connect(prefix + i); socks.push(s); if (!i) { s.send('createRoom', {}); code = s.last('roomCreated').room.code; } else s.send('joinRoom', { code }); }
  return { socks, code };
}

t('request reaches only the target, with the sender id', () => {
  const env = setup(); const { socks: [a, b, c] } = room(env, 3); [a, b, c].forEach(s => s.clear());
  a.send('hugRequest', { to: b.id });
  assert.deepStrictEqual(b.last('hugRequest'), { from: a.id });
  assert.strictEqual(c.all('hugRequest').length, 0);
  assert.strictEqual(a.all('hugRequest').length, 0);
});
t('accept is relayed back to the asker', () => {
  const env = setup(); const { socks: [a, b] } = room(env, 2); [a, b].forEach(s => s.clear());
  a.send('hugRequest', { to: b.id }); b.send('hugAccept', { to: a.id });
  assert.deepStrictEqual(a.last('hugAccepted'), { from: b.id });
});
t('accept without a request is ignored (no forced hugs)', () => {
  const env = setup(); const { socks: [a, b] } = room(env, 2); [a, b].forEach(s => s.clear());
  b.send('hugAccept', { to: a.id });
  assert.strictEqual(a.all('hugAccepted').length, 0);
});
t('a request can only be accepted once', () => {
  const env = setup(); const { socks: [a, b] } = room(env, 2); [a, b].forEach(s => s.clear());
  a.send('hugRequest', { to: b.id }); b.send('hugAccept', { to: a.id }); b.send('hugAccept', { to: a.id });
  assert.strictEqual(a.all('hugAccepted').length, 1);
});
t('players in another room, yourself, and junk targets are ignored', () => {
  const env = setup(); const r1 = room(env, 2, 'x'), r2 = room(env, 2, 'y'); const [a] = r1.socks; [...r1.socks, ...r2.socks].forEach(s => s.clear());
  a.send('hugRequest', { to: r2.socks[0].id }); a.send('hugRequest', { to: a.id });
  a.send('hugRequest', { to: 42 }); a.send('hugRequest', null); a.send('hugRequest', 'x'); a.send('hugRequest', { to: 'nobody' });
  [...r1.socks, ...r2.socks].forEach(s => assert.strictEqual(s.all('hugRequest').length, 0));
});
t('request is rate limited', () => {
  const env = setup(); const { socks: [a, b] } = room(env, 2); b.clear();
  for (let i = 0; i < 30; i++) a.send('hugRequest', { to: b.id });
  assert.ok(b.all('hugRequest').length <= 6);
});
t('a request dies when either player disconnects', () => {
  const env = setup(); const { socks: [a, b] } = room(env, 2);
  a.send('hugRequest', { to: b.id }); a.disconnect(); a.clear();
  b.send('hugAccept', { to: a.id });
  assert.strictEqual(a.all('hugAccepted').length, 0);
});
t('validator accepts hug state with angle, rejects bad angle', () => {
  const base = { x: 0, y: 0, z: 0, yaw: 0, anim: 'hug', char: 'girl', outfit: 0 };
  const ok = validateState({ ...base, hugAng: 1.5 }); assert.ok(ok.ok); assert.strictEqual(ok.state.hugAng, 1.5);
  assert.ok(validateState({ ...base }).ok);
  assert.strictEqual(validateState({ ...base, hugAng: 'x' }).ok, false);
  assert.strictEqual(validateState({ ...base, anim: 'idle', hugAng: 1 }).state.hugAng, undefined);
});
console.log(`hugSync: ${passed} tests passed`);
