'use strict';
/**
 * RoomManager — pure in-memory room logic (no sockets, no I/O).
 * Keeping it free of Socket.IO makes it easy to unit test and reuse.
 *
 * Invariants:
 *  - a socket/player is in at most ONE room at a time
 *  - rooms are private: they are only reachable by their 6-character code
 *  - a room is deleted the moment its last player leaves
 */
const crypto = require('crypto');

// No 0/O, 1/I/L — codes are easy to read out loud / type on a phone.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;
const CODE_REGEX = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);
const MAX_NAME_LENGTH = 16;

class RoomError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'RoomError';
    this.code = code;
  }
}

function parsePositiveInt(value, fallback) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

const POT_SECS = [20, 30];   // rice, soup (same numbers as the game)

class RoomManager {
  /**
   * @param {{maxPlayers?: number, maxRooms?: number}} [options]
   */
  constructor(options = {}) {
    this.maxPlayers = parsePositiveInt(options.maxPlayers, 8);
    this.maxRooms = parsePositiveInt(options.maxRooms, 1000);
    /** @type {Map<string, {code:string, hostId:string, createdAt:number, players:Map<string,{id:string,name:string,joinedAt:number}>}>} */
    this.rooms = new Map();
    /** @type {Map<string, string>} playerId -> room code */
    this.playerRoom = new Map();
    /** @type {Set<string>} codes of rooms that have unsent movement updates (Phase 2) */
    this.dirtyRooms = new Set();
  }

  /** Trim, strip control characters, cap length. Falls back to a generated name. */
  static sanitizeName(raw, fallbackId = '') {
    let name = typeof raw === 'string' ? raw : '';
    name = name.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim();
    name = Array.from(name).slice(0, MAX_NAME_LENGTH).join('').trim();
    return name || `Player-${String(fallbackId).slice(0, 4).toUpperCase() || 'XXXX'}`;
  }

  /** Returns the normalised code, or null if it is not a well-formed code. */
  static normalizeCode(raw) {
    if (typeof raw !== 'string') return null;
    const code = raw.trim().toUpperCase();
    return CODE_REGEX.test(code) ? code : null;
  }

  _generateCode() {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      for (let i = 0; i < CODE_LENGTH; i++) {
        code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    throw new RoomError('SERVER_BUSY', 'Could not allocate a room code, try again.');
  }

  _snapshot(room) {
    return {
      code: room.code,
      hostId: room.hostId,
      maxPlayers: this.maxPlayers,
      players: Array.from(room.players.values()).map(p => ({
        id: p.id,
        name: p.name,
        isHost: p.id === room.hostId,
      })),
    };
  }

  createRoom(playerId, name) {
    if (this.playerRoom.has(playerId)) {
      throw new RoomError('ALREADY_IN_ROOM', 'Leave your current room first.');
    }
    if (this.rooms.size >= this.maxRooms) {
      throw new RoomError('SERVER_BUSY', 'The server is full, try again later.');
    }
    const code = this._generateCode();
    const player = { id: playerId, name: RoomManager.sanitizeName(name, playerId), joinedAt: Date.now(), state: null };
    const room = { code, hostId: playerId, createdAt: Date.now(), players: new Map([[playerId, player]]), dirty: new Set(), doors: new Set(), dog: null, baby: null, needs: { h: 0, p: 0 }, items: { bottle: null, bear: null }, shop: null, money: null, table: {}, pots: [{ state: 'idle', left: 0, at: 0 }, { state: 'idle', left: 0, at: 0 }], fridge: false, vehicles: [], banana: null, cart: { mode: 'park', by: null, x: null, z: null, r: null }, loads: {} };
    this.rooms.set(code, room);
    this.playerRoom.set(playerId, code);
    return { room: this._snapshot(room), player: { id: player.id, name: player.name } };
  }

  joinRoom(rawCode, playerId, name) {
    if (this.playerRoom.has(playerId)) {
      throw new RoomError('ALREADY_IN_ROOM', 'You are already in a room.');
    }
    const code = RoomManager.normalizeCode(rawCode);
    if (!code) throw new RoomError('INVALID_CODE', 'Room codes are 6 letters/numbers.');
    const room = this.rooms.get(code);
    if (!room) throw new RoomError('ROOM_NOT_FOUND', 'No room with that code.');
    if (room.players.size >= this.maxPlayers) {
      throw new RoomError('ROOM_FULL', `This room is full (${this.maxPlayers} players).`);
    }
    const player = { id: playerId, name: RoomManager.sanitizeName(name, playerId), joinedAt: Date.now(), state: null };
    room.players.set(playerId, player);
    this.playerRoom.set(playerId, code);
    return { room: this._snapshot(room), player: { id: player.id, name: player.name } };
  }

  /**
   * Removes a player from whatever room they are in (no-op if none).
   * @returns {null | {code:string, player:{id:string,name:string}, roomDeleted:boolean, newHostId:string|null, room:object|null}}
   */
  leaveRoom(playerId) {
    const code = this.playerRoom.get(playerId);
    if (!code) return null;
    this.playerRoom.delete(playerId);
    const room = this.rooms.get(code);
    if (!room) return null;
    const player = room.players.get(playerId);
    let shopReset = false;   // the player who ran the coffee shop leaves: the shop closes for everybody
    if (room.shop && room.shop.by === playerId) { room.shop = null; shopReset = true; }
    const itemsReset = [];   // things the leaving player was carrying go back home
    for (const k of Object.keys(room.items)) if (room.items[k] === playerId) { room.items[k] = null; itemsReset.push(k); }
    let cartReset = null;   // the one pulling the cart leaves: it stays where it is
    if (room.cart.by === playerId) { Object.assign(room.cart, { mode: 'park', by: null }); cartReset = this._cartView(room); }
    let babyReset = null;   // the leaving player was carrying the baby: it goes back to the last bed
    if (room.baby && room.baby.by === playerId) { room.baby = { st: 'bed', bed: room.baby.bed, by: null }; babyReset = room.baby; }
    room.players.delete(playerId);
    room.dirty.delete(playerId);
    if (room.players.size === 0) {
      this.rooms.delete(code); // empty rooms never linger
      this.dirtyRooms.delete(code);
      return { code, player: { id: playerId, name: player ? player.name : '' }, roomDeleted: true, newHostId: null, room: null, babyReset: null, itemsReset: [], shopReset: false };
    }
    let newHostId = null;
    if (room.hostId === playerId) {
      // Oldest remaining player (Map keeps insertion order) becomes host.
      room.hostId = room.players.keys().next().value;
      newHostId = room.hostId;
    }
    return { code, player: { id: playerId, name: player ? player.name : '' }, roomDeleted: false, newHostId, room: this._snapshot(room), babyReset, itemsReset, shopReset, cartReset };
  }

  /* ---------- Phase 2: movement state ---------- */

  /**
   * Stores the latest validated state of a player and marks it for the next batch.
   * @param {object} state already validated by stateValidator
   * @param {{tp?:boolean}} [opts]
   * @returns {string|null} the room code, or null if the player is not in a room
   */
  setPlayerState(playerId, state, opts = {}) {
    const code = this.playerRoom.get(playerId);
    const room = code && this.rooms.get(code);
    const player = room && room.players.get(playerId);
    if (!player) return null;
    player.state = { ...state, at: Date.now(), tp: !!opts.tp };
    room.dirty.add(playerId);
    this.dirtyRooms.add(code);
    return code;
  }

  /** Records a door being opened/closed by a player. @returns {string|null} room code, or null if the player is in no room */
  setDoor(playerId, index, open) {
    const code = this.playerRoom.get(playerId);
    const room = code && this.rooms.get(code);
    if (!room) return null;
    if (open) room.doors.add(index); else room.doors.delete(index);
    return code;
  }

  /** Stores the dog's pose, but only when `playerId` is the room's host. @returns {string|null} room code, or null if not allowed */
  setDog(playerId, dog) {
    const code = this.playerRoom.get(playerId);
    const room = code && this.rooms.get(code);
    if (!room || room.hostId !== playerId) return null;
    room.dog = dog;
    return code;
  }
  /**
   * The baby is a single shared thing: whoever picks it up carries it until they put it in a bed.
   * @returns {{ok:boolean, code:string|null, baby:object|null}} `baby` = the state to broadcast (on refusal: the real state, for the sender only)
   */
  babyAction(playerId, v) {
    const code = this.playerRoom.get(playerId);
    const room = code && this.rooms.get(code);
    if (!room) return { ok: false, code: null, baby: null };
    const cur = room.baby;
    if (v.act === 'pick') {
      if (cur && cur.st === 'held' && cur.by !== playerId) return { ok: false, code, baby: cur };   // somebody else is already carrying it
      room.baby = { st: 'held', bed: cur ? cur.bed : -1, by: playerId };
    } else {
      if (!cur || cur.st !== 'held' || cur.by !== playerId) return { ok: false, code, baby: cur };   // you can only put down what you carry
      room.baby = { st: 'bed', bed: v.bed, by: null };
    }
    return { ok: true, code, baby: room.baby };
  }
  /** Baby gets hungry / wants to play (only the host decides WHEN), or is satisfied (anybody can do that). @returns {string|null} room code if the change is accepted */
  setNeed(playerId, k, on) {
    const code = this.playerRoom.get(playerId);
    const room = code && this.rooms.get(code);
    if (!room) return null;
    if (on && room.hostId !== playerId) return null;
    const v = on ? 1 : 0;
    if (room.needs[k] === v) return null;   // nothing changed: nothing to tell the others
    room.needs[k] = v;
    return code;
  }
  /** Pick up / put back the bottle or the bear. @returns {{ok:boolean, code:string|null, by:string|null}} `by` = who really holds it now */
  itemAction(playerId, item, act) {
    const code = this.playerRoom.get(playerId);
    const room = code && this.rooms.get(code);
    if (!room) return { ok: false, code: null, by: null };
    const cur = room.items[item];
    if (act === 'pick') {
      if (cur && cur !== playerId) return { ok: false, code, by: cur };
      room.items[item] = playerId;
    } else {
      if (cur && cur !== playerId) return { ok: false, code, by: cur };   // it is in somebody else's hands
      if (!cur) return { ok: false, code, by: null, noop: true };
      room.items[item] = null;
    }
    return { ok: true, code, by: room.items[item] };
  }
  /** The coffee shop belongs to whoever opened it first; nobody else can run it meanwhile. @returns {object|null} what to broadcast, or null if refused */
  setShop(playerId, shop) {
    const code = this.playerRoom.get(playerId);
    const room = code && this.rooms.get(code);
    if (!room) return null;
    const cur = room.shop;
    if (cur && cur.by !== playerId && room.players.has(cur.by)) return null;
    room.shop = shop.open || shop.c.length ? { by: playerId, open: shop.open, c: shop.c } : null;
    return { code, state: room.shop || { by: null, open: false, c: [] } };
  }
  /** Shared room wallet (cents). The host seeds it once; afterwards anybody adds / spends. @returns {number|null} the new total, or null if refused */
  walletInit(playerId, total) {
    const code = this.playerRoom.get(playerId);
    const room = code && this.rooms.get(code);
    if (!room || room.hostId !== playerId || room.money !== null) return null;
    room.money = total; return total;
  }
  walletDelta(playerId, d) {
    const code = this.playerRoom.get(playerId);
    const room = code && this.rooms.get(code);
    if (!room || d === 0) return null;
    room.money = Math.max(0, Math.min(1e9, (room.money || 0) + d));
    return room.money;
  }
  getWallet(code) { const room = this.rooms.get(code); return room && room.money !== null ? room.money : null; }
  /** Bowls on the dining table: slot -> kind. A slot can hold one bowl; anybody may clear one (the eater does). @returns {{ok:boolean, code:string|null}} */
  tableAction(playerId, v) {
    const code = this.playerRoom.get(playerId);
    const room = code && this.rooms.get(code);
    if (!room) return { ok: false, code: null };
    if (v.act === 'place') { if (room.table[v.slot]) return { ok: false, code }; room.table[v.slot] = v.kind; }
    else { if (!room.table[v.slot]) return { ok: false, code }; delete room.table[v.slot]; }
    return { ok: true, code };
  }
  getTable(code) { const room = this.rooms.get(code); return room ? Object.entries(room.table).map(([slot, kind]) => ({ slot: +slot, kind })) : []; }
  /* ---- kitchen: the two stove pots (rice 20 s, soup 30 s; 2 servings each) and the fridge door ---- */
  static _potView(pot, i, now) {
    if (pot.state === 'cooking' && now - pot.at >= POT_SECS[i] * 1000) { pot.state = 'done'; pot.left = 2; }   // the server keeps the clock: nobody needs to report "done"
    return { pot: i, state: pot.state, left: pot.left, t: pot.state === 'cooking' ? Math.max(0, Math.round((POT_SECS[i] - (now - pot.at) / 1000) * 10) / 10) : 0 };
  }
  potAction(playerId, i, act, now = Date.now()) {
    const code = this.playerRoom.get(playerId);
    const room = code && this.rooms.get(code);
    if (!room) return { ok: false, code: null };
    const pot = room.pots[i]; RoomManager._potView(pot, i, now);
    let ok = false;
    if (act === 'start' && pot.state === 'idle') { pot.state = 'cooking'; pot.at = now; ok = true; }
    else if (act === 'serve' && pot.state === 'done' && pot.left > 0) { pot.left--; if (pot.left <= 0) pot.state = 'idle'; ok = true; }
    return { ok, code, view: RoomManager._potView(pot, i, now) };
  }
  getPots(code, now = Date.now()) { const room = this.rooms.get(code); return room ? room.pots.map((p, i) => RoomManager._potView(p, i, now)) : []; }
  setFridge(playerId, open) {
    const code = this.playerRoom.get(playerId);
    const room = code && this.rooms.get(code);
    if (!room) return null;
    room.fridge = open; return code;
  }
  /* ---- banana trees (the host grows them, anybody may chop a ripe one), the shared hand cart, and the bunches lying on the cart / family trucks ---- */
  bananaAction(playerId, v) {
    const code = this.playerRoom.get(playerId);
    const room = code && this.rooms.get(code);
    if (!room) return { code: null };
    const rank = { n: 0, g: 1, r: 2 };
    if (v.act === 'seed') {
      if (room.hostId !== playerId || room.banana) return { code, ok: true };   // only the host, only once
      room.banana = v.s.split(''); return { code, ok: true };
    }
    if (v.act === 'grow') {
      if (room.hostId !== playerId || !room.banana) return { code, ok: true };
      if (rank[v.st] <= rank[room.banana[v.i]]) return { code, ok: true };      // growth only moves forward (a stale report can never undo a chop)
      room.banana[v.i] = v.st; return { code, ok: true, relay: { act: 'grow', i: v.i, st: v.st } };
    }
    if (room.banana && room.banana[v.i] !== 'r') return { code, ok: false };     // somebody chopped it first (or it is not ripe)
    if (room.banana) room.banana[v.i] = 'n';
    return { code, ok: true, relay: { act: 'chop', i: v.i, by: playerId } };
  }
  getBanana(code) { const room = this.rooms.get(code); return room && room.banana ? room.banana.join('') : null; }
  _cartView(room) { const c = room.cart; return { mode: c.mode, by: c.by, x: c.x, z: c.z, r: c.r }; }
  cartAction(playerId, v) {
    const code = this.playerRoom.get(playerId);
    const room = code && this.rooms.get(code);
    if (!room) return { code: null };
    const c = room.cart;
    if (v.act === 'pose') {
      if (c.by !== playerId || c.mode === 'park') return { code, ok: false, view: this._cartView(room) };
      Object.assign(c, { x: v.x, z: v.z, r: v.r }); return { code, ok: true, view: this._cartView(room), pose: true };
    }
    if (v.act === 'park') {
      if (c.mode !== 'park' && c.by !== playerId) return { code, ok: false, view: this._cartView(room) };
      Object.assign(c, { mode: 'park', by: null, x: v.x, z: v.z, r: v.r }); return { code, ok: true, view: this._cartView(room) };
    }
    if (c.mode !== 'park' && c.by !== playerId) return { code, ok: false, view: this._cartView(room) };   // somebody else is pulling it
    Object.assign(c, { mode: v.act === 'hitch' ? 'hitch' : 'pull', by: playerId, x: v.x, z: v.z, r: v.r });
    return { code, ok: true, view: this._cartView(room) };
  }
  getCart(code) { const room = this.rooms.get(code); return room && (room.cart.mode !== 'park' || room.cart.x !== null) ? this._cartView(room) : null; }
  loadAction(playerId, v) {
    const code = this.playerRoom.get(playerId);
    const room = code && this.rooms.get(code);
    if (!room) return { code: null };
    const cap = v.tgt === 'cart' ? 6 : 12, n = room.loads[v.tgt] || 0;
    if (v.act === 'clear') { room.loads[v.tgt] = 0; return { code, ok: true, tgt: v.tgt, n: 0 }; }
    if (n >= cap) return { code, ok: false, tgt: v.tgt, n };
    if (!(v.tgt in room.loads) && Object.keys(room.loads).length >= 30) return { code, ok: false, tgt: v.tgt, n: 0 };
    room.loads[v.tgt] = n + 1; return { code, ok: true, tgt: v.tgt, n: n + 1 };
  }
  getLoads(code) { const room = this.rooms.get(code); return room ? Object.entries(room.loads).filter(([, n]) => n > 0).map(([tgt, n]) => ({ tgt, n })) : []; }
  addVehicle(playerId, veh) {   // a family vehicle bought in this room (late joiners get the list)
    const code = this.playerRoom.get(playerId);
    const room = code && this.rooms.get(code);
    if (!room) return null;
    if (room.vehicles.some(v => v.uid === veh.uid)) return { code, dup: true };
    if (room.vehicles.length >= 30) return { code, full: true };
    room.vehicles.push(veh); return { code };
  }
  getVehicles(code) { const room = this.rooms.get(code); return room ? room.vehicles.slice() : []; }
  getFridge(code) { const room = this.rooms.get(code); return !!(room && room.fridge); }
  getShop(code) { const room = this.rooms.get(code); return room ? room.shop : null; }
  getItems(code) { const room = this.rooms.get(code); return room ? { ...room.items } : null; }
  getNeeds(code) { const room = this.rooms.get(code); return room ? { ...room.needs } : null; }
  getBaby(code) { const room = this.rooms.get(code); return room ? room.baby : null; }
  getDog(code) { const room = this.rooms.get(code); return room ? room.dog : null; }

  /** Indices of all doors currently open in the room (sorted), for players who join later. */
  getOpenDoors(code) {
    const room = this.rooms.get(code);
    return room ? Array.from(room.doors).sort((a, b) => a - b) : [];
  }

  /** The player's last accepted state (internal copy incl. timestamp), or null. */
  getPlayerState(playerId) {
    const code = this.playerRoom.get(playerId);
    const room = code && this.rooms.get(code);
    const p = room && room.players.get(playerId);
    return p && p.state ? p.state : null;
  }

  static _publicState(id, st) {
    const out = { id, x: st.x, y: st.y, z: st.z, yaw: st.yaw, anim: st.anim, char: st.char, outfit: st.outfit };
    if (Number.isInteger(st.seat)) out.seat = st.seat;
    if (typeof st.hugAng === 'number') out.hugAng = st.hugAng;
    if (typeof st.hold === 'string') out.hold = st.hold;
    if (st.eat === true) out.eat = true;
    if (Number.isInteger(st.veh)) { out.veh = st.veh; if (typeof st.vh === 'number') { out.vh = st.vh; out.vv = st.vv; out.vs = st.vs; } if (st.veh === 2 && st.vk) { out.vk = st.vk; out.vc = st.vc; if (st.vm) out.vm = st.vm; if (st.vu) out.vu = st.vu; }
    if (st.rd) out.rd = st.rd; }
    if (st.tp) out.tp = true;
    return out;
  }

  /** Returns [{code, states[]}] for every room with unsent updates and clears the dirty flags. */
  drainDirty() {
    const out = [];
    for (const code of this.dirtyRooms) {
      const room = this.rooms.get(code);
      if (!room) continue;
      const states = [];
      for (const id of room.dirty) {
        const p = room.players.get(id);
        if (p && p.state) { states.push(RoomManager._publicState(id, p.state)); p.state.tp = false; }
      }
      room.dirty.clear();
      if (states.length) out.push({ code, states });
    }
    this.dirtyRooms.clear();
    return out;
  }

  /** Latest known state of every player in the room except `exceptId` (for late joiners). */
  getStatesExcept(code, exceptId) {
    const room = this.rooms.get(code);
    if (!room) return [];
    const out = [];
    for (const p of room.players.values()) {
      if (p.id !== exceptId && p.state) out.push(RoomManager._publicState(p.id, { ...p.state, tp: true }));
    }
    return out;
  }

  getRoomCodeOf(playerId) { return this.playerRoom.get(playerId) || null; }
  getRoom(code) { const r = this.rooms.get(code); return r ? this._snapshot(r) : null; }
  get roomCount() { return this.rooms.size; }
  get playerCount() { return this.playerRoom.size; }
}

module.exports = { RoomManager, RoomError, CODE_ALPHABET, CODE_LENGTH, MAX_NAME_LENGTH };
