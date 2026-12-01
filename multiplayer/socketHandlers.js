'use strict';
/**
 * Socket.IO event wiring for private rooms (Phase 1: lobby only).
 * Takes `io` as a parameter so it can be tested with a fake io/socket.
 *
 * Client -> server : createRoom, joinRoom, leaveRoom
 * Server -> client : roomCreated, roomJoined, roomError, playerJoined, playerLeft,
 *                    roomLeft (small extra: confirms to the leaver that they left)
 *
 * Phase 2 (movement sync):
 * Client -> server : playerState {x,y,z,yaw,anim,char,outfit}   (~15/s, volatile)
 * Server -> client : playerStates {code, states:[{id,...}]}      (batched per room, ~15/s, only to that room)
 * Phase 3 (doors): client -> server doorToggle {i, open}; server -> others doorState {i, open, by}; server -> joiner doorStates {open:[i,…]}.
 * The player id is ALWAYS the socket id taken from the connection — a client can only ever move its own character.
 */
const { RoomManager, RoomError } = require('./roomManager');
const { validateState, validateDog, validateBaby, validateNeed, validateItem, validateAct, validateShop, validateWallet, validateTable, validatePot, validateFridge, validateBanana, validateCart, validateLoad, validateVehBuy, validateDoor, MAX_SPEED } = require('./stateValidator');

const RATE_WINDOW_MS = 5000;
const RATE_MAX_EVENTS = 10;       // any room event
const FAIL_MAX = 8;               // bad join attempts per window (anti code-guessing)
const FAIL_BLOCK_MS = 30000;

const roomChannel = code => `room:${code}`;

const STATE_BUCKET_CAP = 40;       // burst allowance for playerState messages
const STATE_REFILL_PER_S = 30;     // sustained limit (clients send ~15/s)
const HUG_TTL_MS = 10000;          // an accept is only valid this long after the request
const DEFAULT_TICK_MS = 66;        // ~15 batches per second

function attachSocketHandlers(io, manager, log = console, options = {}) {
  const tickMs = options.tickMs === undefined ? DEFAULT_TICK_MS : options.tickMs;

  /** Sends every room's pending movement updates as ONE message per room. */
  function flush() {
    for (const { code, states } of manager.drainDirty()) {
      io.to(roomChannel(code)).emit('playerStates', { code, states });
    }
  }
  const timer = tickMs > 0 ? setInterval(() => { try { flush(); } catch (e) { log.error('flush failed:', e); } }, tickMs) : null;
  if (timer && timer.unref) timer.unref();   // never keeps the process alive on its own

  /** Outstanding hug requests: "from>to" -> expiry time. Pruned on every request and on disconnect. */
  const hugReqs = new Map();
  const pruneHugs = now => { for (const [k, exp] of hugReqs) if (exp <= now) hugReqs.delete(k); };

  io.on('connection', socket => {
    const bucket = { start: Date.now(), count: 0, fails: 0, blockedUntil: 0 };

    /** Returns true if the event may proceed. */
    function allow(isJoin) {
      const now = Date.now();
      if (now < bucket.blockedUntil) {
        fail('RATE_LIMITED', 'Too many attempts, wait a moment.');
        return false;
      }
      if (now - bucket.start > RATE_WINDOW_MS) { bucket.start = now; bucket.count = 0; bucket.fails = 0; }
      if (++bucket.count > RATE_MAX_EVENTS) {
        fail('RATE_LIMITED', 'Too many requests, slow down.');
        return false;
      }
      return true;
    }
    function fail(code, message, event) {
      socket.emit('roomError', { code, message, event: event || null });
    }
    function handle(eventName, fn) {
      socket.on(eventName, payload => {
        try {
          if (!allow(eventName === 'joinRoom')) return;
          fn(payload);
        } catch (err) {
          if (err instanceof RoomError) {
            if (eventName === 'joinRoom' && ++bucket.fails > FAIL_MAX) bucket.blockedUntil = Date.now() + FAIL_BLOCK_MS;
            fail(err.code, err.message, eventName);
          } else {
            log.error(`[socket ${socket.id}] ${eventName} failed:`, err);
            fail('INTERNAL_ERROR', 'Something went wrong on the server.', eventName);
          }
        }
      });
    }
    /** Payload must be absent or a plain object. */
    function asObject(payload) {
      if (payload === undefined || payload === null) return {};
      if (typeof payload !== 'object' || Array.isArray(payload)) {
        throw new RoomError('INVALID_PAYLOAD', 'Malformed request.');
      }
      return payload;
    }

    handle('createRoom', payload => {
      const { name } = asObject(payload);
      const { room, player } = manager.createRoom(socket.id, name);
      socket.join(roomChannel(room.code));
      socket.emit('roomCreated', { room, you: player, isHost: true });
    });

    handle('joinRoom', payload => {
      const { code, name } = asObject(payload);
      const { room, player } = manager.joinRoom(code, socket.id, name);
      const channel = roomChannel(room.code);
      socket.join(channel);
      socket.emit('roomJoined', { room, you: player, isHost: room.hostId === socket.id });
      const others = manager.getStatesExcept(room.code, socket.id);   // where everyone already is
      if (others.length) socket.emit('playerStates', { code: room.code, states: others });
      socket.emit('potStates', { pots: manager.getPots(room.code) });
      if (manager.getFridge(room.code)) socket.emit('fridge', { open: true });
      { const vl = manager.getVehicles(room.code); if (vl.length) socket.emit('vehList', { list: vl }); }
      { const bn = manager.getBanana(room.code); if (bn) socket.emit('banana', { act: 'reset', s: bn }); const ct = manager.getCart(room.code); if (ct) socket.emit('cart', ct); for (const l of manager.getLoads(room.code)) socket.emit('loadState', l); }
      socket.emit('tableState', { items: manager.getTable(room.code) });
      const walletNow = manager.getWallet(room.code); if (walletNow !== null) socket.emit('wallet', { total: walletNow });
      const shopNow = manager.getShop(room.code); if (shopNow) socket.emit('shopState', shopNow);
      socket.emit('babyNeeds', manager.getNeeds(room.code));
      for (const [item, by] of Object.entries(manager.getItems(room.code) || {})) if (by) socket.emit('itemState', { item, by });
      const babyNow = manager.getBaby(room.code); if (babyNow) socket.emit('babyState', babyNow);
      const dogNow = manager.getDog(room.code); if (dogNow) socket.emit('dogState', dogNow);
      const openDoors = manager.getOpenDoors(room.code);   // doors already opened by the others
      if (openDoors.length) socket.emit('doorStates', { code: room.code, open: openDoors });
      socket.to(channel).emit('playerJoined', { code: room.code, player: { id: player.id, name: player.name }, room });
    });

    function leave(notifySelf) {
      const res = manager.leaveRoom(socket.id);
      if (!res) return false;
      const channel = roomChannel(res.code);
      socket.leave(channel);
      if (!res.roomDeleted) {
        if (res.cartReset) io.to(channel).emit('cart', res.cartReset);
        if (res.babyReset) io.to(channel).emit('babyState', res.babyReset);
        if (res.shopReset) io.to(channel).emit('shopState', { by: null, open: false, c: [] });
        for (const item of res.itemsReset || []) io.to(channel).emit('itemState', { item, by: null });
        io.to(channel).emit('playerLeft', { code: res.code, player: res.player, newHostId: res.newHostId, room: res.room });
      }
      if (notifySelf) socket.emit('roomLeft', { code: res.code });
      return true;
    }

    handle('leaveRoom', () => {
      if (!leave(true)) throw new RoomError('NOT_IN_ROOM', 'You are not in a room.');
    });

    /* ---- Phase 2: movement ---- */
    const bucket2 = { tokens: STATE_BUCKET_CAP, last: Date.now() };
    socket.on('playerState', payload => {
      try {
        const now = Date.now();
        bucket2.tokens = Math.min(STATE_BUCKET_CAP, bucket2.tokens + ((now - bucket2.last) / 1000) * STATE_REFILL_PER_S);
        bucket2.last = now;
        if (bucket2.tokens < 1) return;          // flooding: silently drop
        bucket2.tokens -= 1;
        if (!manager.getRoomCodeOf(socket.id)) return;   // not in a room: nothing to sync
        const v = validateState(payload);
        if (!v.ok) return;                        // invalid data never reaches other players
        const prev = manager.getPlayerState(socket.id);
        let tp = false;
        if (prev) {
          const dist = Math.hypot(v.state.x - prev.x, v.state.y - prev.y, v.state.z - prev.z);
          tp = dist / Math.max((now - prev.at) / 1000, 0.05) > MAX_SPEED;
        }
        manager.setPlayerState(socket.id, v.state, { tp });
      } catch (err) {
        log.error(`[socket ${socket.id}] playerState failed:`, err);
      }
    });

    /* ---- Phase 3: doors ---- */
    const bucket3 = { tokens: 20, last: Date.now() };
    socket.on('doorToggle', payload => {
      try {
        const now = Date.now();
        bucket3.tokens = Math.min(20, bucket3.tokens + ((now - bucket3.last) / 1000) * 8);
        bucket3.last = now;
        if (bucket3.tokens < 1) return;          // flooding: silently drop
        bucket3.tokens -= 1;
        const v = validateDoor(payload);
        if (!v.ok) return;
        const code = manager.setDoor(socket.id, v.door.i, v.door.open);
        if (!code) return;                        // not in a room
        socket.to(roomChannel(code)).emit('doorState', { i: v.door.i, open: v.door.open, by: socket.id });
      } catch (err) {
        log.error(`[socket ${socket.id}] doorToggle failed:`, err);
      }
    });

    /* ---- Phase 3g: the baby (one shared baby; whoever picks it up carries it) ---- */
    const bucket6 = { tokens: 6, last: Date.now() };
    socket.on('babyAction', payload => {
      try {
        const now = Date.now();
        bucket6.tokens = Math.min(6, bucket6.tokens + ((now - bucket6.last) / 1000) * 2);
        bucket6.last = now;
        if (bucket6.tokens < 1) return;
        bucket6.tokens -= 1;
        const v = validateBaby(payload); if (!v.ok) return;
        const res = manager.babyAction(socket.id, v); if (!res.code) return;
        if (res.ok) socket.to(roomChannel(res.code)).emit('babyState', res.baby);
        else if (res.baby) socket.emit('babyState', { ...res.baby, reject: true });   // tell the sender what is really going on
        else socket.emit('babyState', { st: 'bed', bed: -1, by: null, reject: true });
      } catch (err) { log.error(`[socket ${socket.id}] babyAction failed:`, err); }
    });

    const bucket7 = { tokens: 6, last: Date.now() };
    socket.on('babyNeed', payload => {
      try {
        const now = Date.now();
        bucket7.tokens = Math.min(6, bucket7.tokens + ((now - bucket7.last) / 1000) * 2);
        bucket7.last = now;
        if (bucket7.tokens < 1) return;
        bucket7.tokens -= 1;
        const v = validateNeed(payload); if (!v.ok) return;
        const code = manager.setNeed(socket.id, v.k, v.on); if (!code) return;
        socket.to(roomChannel(code)).emit('babyNeed', { k: v.k, on: v.on });
      } catch (err) { log.error(`[socket ${socket.id}] babyNeed failed:`, err); }
    });

    const bucket8 = { tokens: 8, last: Date.now() };
    socket.on('itemAction', payload => {
      try {
        const now = Date.now();
        bucket8.tokens = Math.min(8, bucket8.tokens + ((now - bucket8.last) / 1000) * 3);
        bucket8.last = now;
        if (bucket8.tokens < 1) return;
        bucket8.tokens -= 1;
        const v = validateItem(payload); if (!v.ok) return;
        const res = manager.itemAction(socket.id, v.item, v.act); if (!res.code || res.noop) return;
        if (res.ok) socket.to(roomChannel(res.code)).emit('itemState', { item: v.item, by: res.by });
        else socket.emit('itemState', { item: v.item, by: res.by, reject: true });
      } catch (err) { log.error(`[socket ${socket.id}] itemAction failed:`, err); }
    });

    const bucket9 = { tokens: 8, last: Date.now() };
    socket.on('babyAct', payload => {   // purely visual: relayed to the room, nothing is stored
      try {
        const now = Date.now();
        bucket9.tokens = Math.min(8, bucket9.tokens + ((now - bucket9.last) / 1000) * 3);
        bucket9.last = now;
        if (bucket9.tokens < 1) return;
        bucket9.tokens -= 1;
        const v = validateAct(payload); if (!v.ok) return;
        const code = manager.getRoomCodeOf(socket.id); if (!code) return;
        socket.to(roomChannel(code)).emit('babyAct', { k: v.k, on: v.on, by: socket.id });
      } catch (err) { log.error(`[socket ${socket.id}] babyAct failed:`, err); }
    });

    const bucket10 = { tokens: 20, last: Date.now() };
    socket.on('shopState', payload => {
      try {
        const now = Date.now();
        bucket10.tokens = Math.min(20, bucket10.tokens + ((now - bucket10.last) / 1000) * 12);
        bucket10.last = now;
        if (bucket10.tokens < 1) return;
        bucket10.tokens -= 1;
        const v = validateShop(payload); if (!v.ok) return;
        const res = manager.setShop(socket.id, v.shop); if (!res) return;
        socket.to(roomChannel(res.code)).emit('shopState', res.state);
      } catch (err) { log.error(`[socket ${socket.id}] shopState failed:`, err); }
    });

    const bucket11 = { tokens: 12, last: Date.now() };
    const walletOk = () => {
      const now = Date.now();
      bucket11.tokens = Math.min(12, bucket11.tokens + ((now - bucket11.last) / 1000) * 5);
      bucket11.last = now;
      if (bucket11.tokens < 1) return false;
      bucket11.tokens -= 1; return true;
    };
    const announceWallet = total => { const code = manager.getRoomCodeOf(socket.id); if (code && total !== null) io.to(roomChannel(code)).emit('wallet', { total }); };
    socket.on('walletInit', payload => {
      try { if (!walletOk()) return; const v = validateWallet(payload, 'init'); if (!v.ok) return; announceWallet(manager.walletInit(socket.id, v.v)); }
      catch (err) { log.error(`[socket ${socket.id}] walletInit failed:`, err); }
    });
    socket.on('walletDelta', payload => {
      try { if (!walletOk()) return; const v = validateWallet(payload, 'delta'); if (!v.ok) return; announceWallet(manager.walletDelta(socket.id, v.v)); }
      catch (err) { log.error(`[socket ${socket.id}] walletDelta failed:`, err); }
    });

    const bucket12 = { tokens: 10, last: Date.now() };
    socket.on('tableAction', payload => {
      try {
        const now = Date.now();
        bucket12.tokens = Math.min(10, bucket12.tokens + ((now - bucket12.last) / 1000) * 3);
        bucket12.last = now;
        if (bucket12.tokens < 1) return;
        bucket12.tokens -= 1;
        const v = validateTable(payload); if (!v.ok) return;
        const res = manager.tableAction(socket.id, v); if (!res.code) return;
        if (res.ok) socket.to(roomChannel(res.code)).emit('tableItem', v.act === 'place' ? { act: 'place', slot: v.slot, kind: v.kind } : { act: 'clear', slot: v.slot });
        else socket.emit('tableState', { items: manager.getTable(res.code) });   // the sender's picture was wrong: here is the truth
      } catch (err) { log.error(`[socket ${socket.id}] tableAction failed:`, err); }
    });

    const bucket13 = { tokens: 12, last: Date.now() };
    const kitchenOk = () => {
      const now = Date.now();
      bucket13.tokens = Math.min(12, bucket13.tokens + ((now - bucket13.last) / 1000) * 4);
      bucket13.last = now;
      if (bucket13.tokens < 1) return false;
      bucket13.tokens -= 1; return true;
    };
    socket.on('potAction', payload => {
      try {
        if (!kitchenOk()) return;
        const v = validatePot(payload); if (!v.ok) return;
        const res = manager.potAction(socket.id, v.pot, v.act); if (!res.code) return;
        if (res.ok) socket.to(roomChannel(res.code)).emit('potState', res.view);
        else socket.emit('potStates', { pots: manager.getPots(res.code) });   // somebody was faster: here is the real state
      } catch (err) { log.error(`[socket ${socket.id}] potAction failed:`, err); }
    });
    const farmBucket = { tokens: 12, last: Date.now() }, cartBucket = { tokens: 30, last: Date.now() };
    const take = (b, cap, perSec) => { const now = Date.now(); b.tokens = Math.min(cap, b.tokens + ((now - b.last) / 1000) * perSec); b.last = now; if (b.tokens < 1) return false; b.tokens -= 1; return true; };
    socket.on('banana', payload => {
      try {
        if (!take(farmBucket, 12, 4)) return;
        const v = validateBanana(payload); if (!v.ok) return;
        const res = manager.bananaAction(socket.id, v); if (!res.code) return;
        if (res.relay) socket.to(roomChannel(res.code)).emit('banana', res.relay);
        if (res.ok === false) socket.emit('banana', { act: 'reset', s: manager.getBanana(res.code) });   // somebody was faster: here is the real state
      } catch (err) { log.error(`[socket ${socket.id}] banana failed:`, err); }
    });
    socket.on('cart', payload => {
      try {
        if (!take(cartBucket, 30, 15)) return;
        const v = validateCart(payload); if (!v.ok) return;
        const res = manager.cartAction(socket.id, v); if (!res.code) return;
        if (res.ok) socket.to(roomChannel(res.code)).emit('cart', res.view);
        else socket.emit('cart', { ...res.view, reject: true });
      } catch (err) { log.error(`[socket ${socket.id}] cart failed:`, err); }
    });
    socket.on('load', payload => {
      try {
        if (!take(farmBucket, 12, 4)) return;
        const v = validateLoad(payload); if (!v.ok) return;
        const res = manager.loadAction(socket.id, v); if (!res.code) return;
        const msg = { tgt: res.tgt, n: res.n };
        if (res.ok) socket.to(roomChannel(res.code)).emit('loadState', msg); else socket.emit('loadState', { ...msg, reject: true });
      } catch (err) { log.error(`[socket ${socket.id}] load failed:`, err); }
    });
    const vehBucket = { tokens: 6, last: Date.now() };
    socket.on('vehBuy', payload => {   // a family member bought a vehicle: everybody in the room owns it now
      try {
        const now = Date.now(); vehBucket.tokens = Math.min(6, vehBucket.tokens + ((now - vehBucket.last) / 1000) * 0.2); vehBucket.last = now;
        if (vehBucket.tokens < 1) return; vehBucket.tokens -= 1;
        const v = validateVehBuy(payload); if (!v.ok) return;
        const res = manager.addVehicle(socket.id, v.veh); if (!res || !res.code || res.dup || res.full) return;
        socket.to(roomChannel(res.code)).emit('vehBought', v.veh);
      } catch (err) { log.error(`[socket ${socket.id}] vehBuy failed:`, err); }
    });
    socket.on('fridge', payload => {
      try {
        if (!kitchenOk()) return;
        const v = validateFridge(payload); if (!v.ok) return;
        const code = manager.setFridge(socket.id, v.open); if (!code) return;
        socket.to(roomChannel(code)).emit('fridge', { open: v.open });
      } catch (err) { log.error(`[socket ${socket.id}] fridge failed:`, err); }
    });

    /* ---- Phase 3f: the dog (only the room host may move it) ---- */
    const bucket5 = { tokens: 10, last: Date.now() };
    socket.on('dogState', payload => {
      try {
        const now = Date.now();
        bucket5.tokens = Math.min(10, bucket5.tokens + ((now - bucket5.last) / 1000) * 6);
        bucket5.last = now;
        if (bucket5.tokens < 1) return;
        bucket5.tokens -= 1;
        const v = validateDog(payload); if (!v.ok) return;
        const code = manager.setDog(socket.id, v.dog); if (!code) return;   // not the host: ignored
        socket.to(roomChannel(code)).emit('dogState', v.dog);
      } catch (err) { log.error(`[socket ${socket.id}] dogState failed:`, err); }
    });

    /* ---- Phase 3c: hugging another player (both must agree) ---- */
    const bucket4 = { tokens: 5, last: Date.now() };
    const hugAllowed = () => {
      const now = Date.now();
      bucket4.tokens = Math.min(5, bucket4.tokens + ((now - bucket4.last) / 1000) * 1);
      bucket4.last = now;
      if (bucket4.tokens < 1) return false;
      bucket4.tokens -= 1; return true;
    };
    /** `to` must be ANOTHER player in the sender's own room. */
    const partnerOf = payload => {
      const to = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload.to : null;
      if (typeof to !== 'string' || to === socket.id || to.length > 64) return null;
      const code = manager.getRoomCodeOf(socket.id);
      return code && manager.getRoomCodeOf(to) === code ? to : null;
    };
    socket.on('hugRequest', payload => {
      try {
        if (!hugAllowed()) return;
        const to = partnerOf(payload); if (!to) return;
        const now = Date.now(); pruneHugs(now);
        hugReqs.set(`${socket.id}>${to}`, now + HUG_TTL_MS);
        io.to(to).emit('hugRequest', { from: socket.id });
      } catch (err) { log.error(`[socket ${socket.id}] hugRequest failed:`, err); }
    });
    socket.on('hugAccept', payload => {
      try {
        if (!hugAllowed()) return;
        const to = partnerOf(payload); if (!to) return;          // `to` = the player who asked
        const key = `${to}>${socket.id}`, now = Date.now();
        const exp = hugReqs.get(key);
        if (!exp || exp <= now) { hugReqs.delete(key); return; } // nobody asked (or too late): cannot force a hug on anyone
        hugReqs.delete(key);
        io.to(to).emit('hugAccepted', { from: socket.id });
      } catch (err) { log.error(`[socket ${socket.id}] hugAccept failed:`, err); }
    });

    socket.on('disconnect', () => {
      for (const k of hugReqs.keys()) { const [a, b] = k.split('>'); if (a === socket.id || b === socket.id) hugReqs.delete(k); }
      try { leave(false); } catch (err) { log.error(`[socket ${socket.id}] disconnect cleanup failed:`, err); }
    });
    socket.on('error', err => log.error(`[socket ${socket.id}] error:`, err));
  });

  return { flush, stop() { if (timer) clearInterval(timer); } };
}

module.exports = { attachSocketHandlers, roomChannel, RoomManager };
