/**
 * Multiplayer client (Phase 1: private-room lobby; Phase 2 adds movement sync via remoteSync.js).
 * - Fully optional: if the Socket.IO server is unreachable (e.g. page opened as a
 *   static file) the panel shows "offline" and the single-player game is untouched.
 * - Does not touch the game's scene, characters or controls.
 * Public API for later phases: window.VillaMP
 */
import { startRemoteSync } from './remoteSync.js';

const TIMEOUT_MS = 4000;
let rejoinCode = null, lastName = '';   // after a dropped connection we try to get back into the same room
const state = { socket: null, connected: false, room: null, you: null, isHost: false, lastError: null };
const listeners = new Map();   // event -> Set<fn>

function emitLocal(ev, data) {
  (listeners.get(ev) || []).forEach(fn => { try { fn(data); } catch (e) { console.error('[VillaMP]', e); } });
}
const VillaMP = {
  state,
  on(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, new Set()); listeners.get(ev).add(fn); return () => listeners.get(ev).delete(fn); },
  createRoom(name) { lastName = name || ''; return send('createRoom', { name }); },
  joinRoom(code, name) { lastName = name || ''; return send('joinRoom', { code, name }); },
  leaveRoom() { rejoinCode = null; return send('leaveRoom'); },
  /** Movement updates: volatile = dropped (not queued) if the connection is slow, so old positions never pile up. */
  /** A door was opened/closed by this player (reliable, low frequency). */
  sendDoor(i, open) { if (!state.socket || !state.connected || !state.room) return false; state.socket.emit('doorToggle', { i, open }); return true; },
  /** Ask another player (id) for a hug / accept their request. */
  sendPot(pot, act) { if (!state.socket || !state.connected || !state.room) return false; state.socket.emit('potAction', { pot, act }); return true; },
  sendBanana(d) { if (!state.socket || !state.connected || !state.room) return false; state.socket.emit('banana', d); return true; },
  sendCart(d) { if (!state.socket || !state.connected || !state.room) return false; state.socket.emit('cart', d); return true; },
  sendLoad(d) { if (!state.socket || !state.connected || !state.room) return false; state.socket.emit('load', d); return true; },
  sendVehBuy(v) { if (!state.socket || !state.connected || !state.room) return false; state.socket.emit('vehBuy', v); return true; },
  sendFridge(open) { if (!state.socket || !state.connected || !state.room) return false; state.socket.emit('fridge', { open: !!open }); return true; },
  sendTable(a) { if (!state.socket || !state.connected || !state.room) return false; state.socket.emit('tableAction', a); return true; },
  sendWallet(kind, v) { if (!state.socket || !state.connected || !state.room) return false; state.socket.emit(kind === 'init' ? 'walletInit' : 'walletDelta', kind === 'init' ? { total: v } : { d: v }); return true; },
  sendShop(s) { if (!state.socket || !state.connected || !state.room) return false; state.socket.emit('shopState', s); return true; },
  sendAct(k, on) { if (!state.socket || !state.connected || !state.room) return false; state.socket.emit('babyAct', { k, on: !!on }); return true; },
  sendItem(item, act) { if (!state.socket || !state.connected || !state.room) return false; state.socket.emit('itemAction', { item, act }); return true; },
  sendNeed(k, on) { if (!state.socket || !state.connected || !state.room) return false; state.socket.emit('babyNeed', { k, on: !!on }); return true; },
  sendBaby(a) { if (!state.socket || !state.connected || !state.room) return false; state.socket.emit('babyAction', a); return true; },
  sendDog(d) { if (!state.socket || !state.connected || !state.room || !state.isHost) return false; state.socket.emit('dogState', d); return true; },
  sendHugRequest(to) { if (!state.socket || !state.connected || !state.room) return false; state.socket.emit('hugRequest', { to }); return true; },
  sendHugAccept(to) { if (!state.socket || !state.connected || !state.room) return false; state.socket.emit('hugAccept', { to }); return true; },
  sendState(s) { if (!state.socket || !state.connected || !state.room) return false; state.socket.volatile.emit('playerState', s); return true; },
};
window.VillaMP = VillaMP;

function send(ev, payload) {
  if (!state.socket || !state.connected) { setError('Not connected to the server.'); return false; }
  state.socket.emit(ev, payload);
  return true;
}
function setError(msg) { state.lastError = msg; emitLocal('error', msg); render(); }

/* ---------- load the Socket.IO client served by our own server ---------- */
function loadSocketIo() {
  return new Promise((resolve, reject) => {
    if (window.io) return resolve(window.io);
    if (location.protocol === 'file:') return reject(new Error('file protocol'));
    const s = document.createElement('script');
    const timer = setTimeout(() => { s.remove(); reject(new Error('timeout')); }, TIMEOUT_MS);
    s.src = '/socket.io/socket.io.js';
    s.onload = () => { clearTimeout(timer); window.io ? resolve(window.io) : reject(new Error('no io')); };
    s.onerror = () => { clearTimeout(timer); reject(new Error('unavailable')); };
    document.head.appendChild(s);
  });
}

function resetRoom() { state.room = null; state.you = null; state.isHost = false; }

function wire(socket) {
  socket.on('connect', () => {
    state.connected = true; state.lastError = null; render(); emitLocal('connected');
    if (rejoinCode) { const c = rejoinCode; rejoinCode = null; socket.emit('joinRoom', { code: c, name: lastName }); }   // reconnected: back into the same room
  });
  socket.on('disconnect', reason => {
    if (state.room && reason !== 'io client disconnect') rejoinCode = state.room.code;
    state.connected = false; resetRoom(); render(); emitLocal('disconnected');
  });
  socket.on('connect_error', () => { state.connected = false; render(); });
  socket.on('roomCreated', d => { state.room = d.room; state.you = d.you; state.isHost = !!d.isHost; state.lastError = null; render(); emitLocal('roomCreated', d); });
  socket.on('roomJoined', d => { state.room = d.room; state.you = d.you; state.isHost = !!d.isHost; state.lastError = null; render(); emitLocal('roomJoined', d); });
  socket.on('playerJoined', d => { if (state.room) state.room = d.room; render(); emitLocal('playerJoined', d); });
  socket.on('playerLeft', d => { if (state.room) { state.room = d.room; state.isHost = d.room.hostId === socket.id; } render(); emitLocal('playerLeft', d); });
  socket.on('playerStates', d => emitLocal('playerStates', d));
  socket.on('doorState', d => emitLocal('doorState', d));
  socket.on('hugRequest', d => emitLocal('hugRequest', d));
  socket.on('dogState', d => emitLocal('dogState', d));
  socket.on('babyState', d => emitLocal('babyState', d));
  socket.on('babyNeed', d => emitLocal('babyNeed', d));
  socket.on('itemState', d => emitLocal('itemState', d));
  socket.on('babyAct', d => emitLocal('babyAct', d));
  socket.on('shopState', d => emitLocal('shopState', d));
  socket.on('wallet', d => emitLocal('wallet', d));
  socket.on('tableItem', d => emitLocal('tableItem', d));
  socket.on('potState', d => emitLocal('potState', d));
  socket.on('potStates', d => emitLocal('potStates', d));
  socket.on('fridge', d => emitLocal('fridge', d));
  socket.on('banana', d => emitLocal('banana', d));
  socket.on('cart', d => emitLocal('cart', d));
  socket.on('loadState', d => emitLocal('loadState', d));
  socket.on('vehBought', d => emitLocal('vehBought', d));
  socket.on('vehList', d => emitLocal('vehList', d));
  socket.on('tableState', d => emitLocal('tableState', d));
  socket.on('babyNeeds', d => emitLocal('babyNeeds', d));
  socket.on('hugAccepted', d => emitLocal('hugAccepted', d));
  socket.on('doorStates', d => emitLocal('doorStates', d));   // high frequency: no re-render
  socket.on('roomLeft', () => { resetRoom(); render(); emitLocal('roomLeft'); });
  socket.on('roomError', d => { state.lastError = d.message; render(); emitLocal('roomError', d); });
}

/* ---------- small UI inside the start menu ---------- */
let ui = null;
function buildUI() {
  const menu = document.getElementById('menu'), play = document.getElementById('play');
  if (!menu) return;
  const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = 'multiplayer/mp.css'; document.head.appendChild(link);
  const p = document.createElement('div'); p.id = 'mpPanel';
  p.innerHTML = `
    <h3><span id="mpDot"></span>🌐 Online — Private Room <span id="mpStatus">connecting…</span></h3>
    <div id="mpLobby">
      <div class="mprow"><input id="mpName" maxlength="16" placeholder="Your name" autocomplete="off"></div>
      <div class="mprow"><button id="mpCreate">Create Room</button></div>
      <div class="mprow"><input id="mpCode" maxlength="6" placeholder="CODE" autocomplete="off" autocapitalize="characters"><button id="mpJoin" class="sec">Join</button></div>
    </div>
    <div id="mpRoom" hidden>
      <div>Room code: <span id="mpRoomCode"></span></div>
      <ul id="mpPlayers"></ul>
      <div class="mprow"><button id="mpLeave" class="sec">Leave Room</button></div>
    </div>
    <div id="mpError"></div>`;
  menu.insertBefore(p, play || null);
  const $ = id => p.querySelector('#' + id);
  ui = { p, dot: $('mpDot'), status: $('mpStatus'), lobby: $('mpLobby'), room: $('mpRoom'), code: $('mpRoomCode'),
         players: $('mpPlayers'), err: $('mpError'), name: $('mpName'), codeIn: $('mpCode'), create: $('mpCreate'), join: $('mpJoin') };
  try { ui.name.value = localStorage.getItem('villaName') || ''; } catch (e) { /* storage may be blocked */ }
  const saveName = () => { try { localStorage.setItem('villaName', ui.name.value.trim()); } catch (e) {} };
  ui.create.onclick = () => { saveName(); VillaMP.createRoom(ui.name.value); };
  ui.join.onclick = () => { saveName(); VillaMP.joinRoom(ui.codeIn.value, ui.name.value); };
  ui.codeIn.addEventListener('input', () => { ui.codeIn.value = ui.codeIn.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
  $('mpLeave').onclick = () => VillaMP.leaveRoom();
  render();
}
function render() {
  if (!ui) return;
  ui.dot.className = state.connected ? 'on' : 'off';
  ui.status.textContent = state.connected ? 'connected' : (state.socket ? 'reconnecting…' : 'offline — single-player only');
  const inRoom = !!state.room;
  ui.lobby.hidden = inRoom; ui.room.hidden = !inRoom;
  ui.create.disabled = ui.join.disabled = !state.connected;
  ui.err.textContent = state.lastError || '';
  if (inRoom) {
    ui.code.textContent = state.room.code;
    ui.players.replaceChildren(...state.room.players.map(pl => {
      const li = document.createElement('li');
      li.textContent = `${pl.isHost ? '👑 ' : '👤 '}${pl.name}${state.you && pl.id === state.you.id ? ' (you)' : ''}`;
      return li;
    }));
  }
}

/* ---------- boot (never throws into the game) ---------- */
(async function init() {
  try { buildUI(); } catch (e) { console.warn('[VillaMP] UI failed', e); }
  try {
    const io = await loadSocketIo();
    const socket = io({ reconnectionAttempts: 5, timeout: 5000 });
    state.socket = socket;
    wire(socket);
    startRemoteSync(VillaMP);
    render();
  } catch (e) {
    state.socket = null; state.connected = false;
    render();
    console.info('[VillaMP] multiplayer server not available — playing single-player.');
  }
})();
