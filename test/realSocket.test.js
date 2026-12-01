'use strict';
// End-to-end test against the REAL server.js (Express + Socket.IO) with real socket.io-client connections.
// Skipped automatically until `npm install` has been run.
let ioClient;
try { require('express'); require('socket.io'); ioClient = require('socket.io-client').io; }
catch (e) { console.log('realSocket: SKIPPED (dependencies not installed — run `npm install` first)'); process.exit(0); }

const assert = require('assert');
const path = require('path');
const { spawn } = require('child_process');
const port = 39000 + Math.floor(Math.random() * 900);
const url = `http://localhost:${port}`;
const server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] });
const sockets = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
const once = (s, ev, pred = () => true, ms = 3000) => new Promise((res, rej) => {
  const to = setTimeout(() => { s.off(ev, h); rej(new Error(`timeout waiting for ${ev}`)); }, ms);
  const h = d => { if (pred(d)) { clearTimeout(to); s.off(ev, h); res(d); } };
  s.on(ev, h);
});
const client = () => new Promise((res, rej) => { const s = ioClient(url, { transports: ['websocket'], forceNew: true }); sockets.push(s); s.on('connect', () => res(s)); s.on('connect_error', rej); });
const st = x => ({ x, y: 0, z: 1, yaw: 0.2, anim: 'walk', char: 'girl', outfit: 1 });
let n = 0; const ok = m => { n++; console.log('  ok -', m); };

(async () => {
  await new Promise((res, rej) => { const to = setTimeout(() => rej(new Error('server did not start')), 8000); server.stdout.on('data', d => { if (String(d).includes('running')) { clearTimeout(to); res(); } }); server.on('exit', c => rej(new Error('server exited ' + c))); });
  assert.strictEqual((await fetch(url + '/index.html')).status, 200); ok('serves the game');
  assert.strictEqual((await fetch(url + '/server.js')).status, 404); assert.strictEqual((await fetch(url + '/package.json')).status, 404); ok('server source is not exposed');
  assert.strictEqual((await fetch(url + '/multiplayer/remotePlayers.mjs')).status, 200); ok('client modules are served');

  const [a, b, c] = [await client(), await client(), await client()];
  a.emit('createRoom', { name: 'A' }); const created = await once(a, 'roomCreated');
  const joinedA = once(a, 'playerJoined');
  b.emit('joinRoom', { code: created.room.code, name: 'B' }); const joined = await once(b, 'roomJoined'); await joinedA;
  assert.strictEqual(joined.room.players.length, 2); ok('2 players join one room');

  c.emit('createRoom', { name: 'C' }); const cRoom = await once(c, 'roomCreated');
  let leaked = false; c.on('playerStates', () => { leaked = true; });
  const seen = once(b, 'playerStates', d => d.states.some(s => s.id === a.id && s.x === 3.5));
  a.emit('playerState', st(3.5)); const batch = await seen;
  assert.strictEqual(batch.states.find(s => s.id === a.id).anim, 'walk'); ok('movement reaches the other player in the room');
  c.emit('playerState', st(8)); await wait(300);
  assert.strictEqual(leaked, false); ok('other rooms receive nothing');

  a.emit('playerState', { x: 1e9, y: 0, z: 0, yaw: 0, anim: 'walk', char: 'girl' }); let bad = false; b.on('playerStates', d => { if (d.states.some(s => s.x === 1e9)) bad = true; });
  await wait(300); assert.strictEqual(bad, false); ok('invalid data is not relayed');

  const left = once(a, 'playerLeft'); b.disconnect(); assert.strictEqual((await left).player.id, b.id); ok('disconnect -> playerLeft');
  const b2 = await client(); const snap = once(b2, 'playerStates'); b2.emit('joinRoom', { code: created.room.code, name: 'B' });
  assert(await once(b2, 'roomJoined')); assert((await snap).states.some(s => s.id === a.id)); ok('reconnect: rejoin and receive current positions');
  console.log(`realSocket: ${n} checks passed`);
})().catch(e => { console.error('realSocket FAILED:', e); process.exitCode = 1; }).finally(() => { sockets.forEach(s => s.close()); server.kill(); setTimeout(() => process.exit(process.exitCode || 0), 200); });
