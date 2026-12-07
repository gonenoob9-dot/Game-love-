'use strict';
/**
 * Server-side validation of a player's movement update.
 * Never trusts the client: every field is type-checked, range-checked and
 * rebuilt into a fresh object, so unknown fields (e.g. a spoofed "id") are dropped.
 */
const WORLD = { minX: -260, maxX: 200, minZ: -285, maxZ: 150, minY: -10, maxY: 60 };   // game clamps to x -230..175, z -258..125; margin on top
const ANIMS = Object.freeze(['idle', 'walk', 'run', 'jump', 'swim', 'sit', 'drive', 'ride', 'hug']);
const CHARS = Object.freeze(['girl', 'boy']);
const MAX_OUTFIT = 4;   // outfits 0..4 (the wardrobe has five uniforms per character)
const MAX_SPEED = 70;   // m/s — faster than this between two updates is treated as a teleport (character switch etc.): clients snap instead of gliding

const isNum = v => typeof v === 'number' && Number.isFinite(v);
const round = (v, d) => { const k = 10 ** d; return Math.round(v * k) / k; };

/** @returns {{ok:true,state:object}|{ok:false,reason:string}} */
function validateState(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'not-an-object' };
  const { x, y, z, yaw, anim, char, outfit, seat, hugAng, veh, vh, vv, vs, hold, eat, vk, vc, vm, vu, rd } = raw;   // destructure only the whitelisted fields
  if (!isNum(x) || !isNum(y) || !isNum(z) || !isNum(yaw)) return { ok: false, reason: 'bad-number' };
  if (x < WORLD.minX || x > WORLD.maxX || z < WORLD.minZ || z > WORLD.maxZ || y < WORLD.minY || y > WORLD.maxY) {
    return { ok: false, reason: 'out-of-bounds' };
  }
  if (typeof anim !== 'string' || !ANIMS.includes(anim)) return { ok: false, reason: 'bad-anim' };
  if (typeof char !== 'string' || !CHARS.includes(char)) return { ok: false, reason: 'bad-char' };
  const o = outfit === undefined ? 0 : outfit;
  if (!Number.isInteger(o) || o < 0 || o > MAX_OUTFIT) return { ok: false, reason: 'bad-outfit' };
  if (seat !== undefined && seat !== null && seat !== -1 && (!Number.isInteger(seat) || seat < 0 || seat >= MAX_SEATS)) return { ok: false, reason: 'bad-seat' };
  const out = {
    ok: true,
    state: {
      x: round(x, 2), y: round(y, 2), z: round(z, 2),
      yaw: round(Math.atan2(Math.sin(yaw), Math.cos(yaw)), 3),   // normalised to (-π, π]
      anim, char, outfit: o,
    },
  };
  if (typeof hold === 'string' && HOLDS.includes(hold)) out.state.hold = hold;   // what is in the hands (a bowl or a can)
  if (eat === true && anim === 'sit') out.state.eat = true;                     // eating at the table
  if (anim === 'hug') {   // direction the body faces while embracing
    if (hugAng !== undefined && hugAng !== null && !isNum(hugAng)) return { ok: false, reason: 'bad-hug-angle' };
    if (isNum(hugAng)) out.state.hugAng = round(Math.atan2(Math.sin(hugAng), Math.cos(hugAng)), 3);
  }
  if (anim === 'ride' && veh !== undefined && veh !== null) {   // passenger on vehicle `veh` (position comes from the driver)
    if (!Number.isInteger(veh) || veh < 0 || veh > VEHICLES) return { ok: false, reason: 'bad-vehicle' };
    if (veh === VEHICLES) {   // passenger on a bought / family vehicle: identified by the driver's id
      if (typeof rd !== 'string' || !RIDER_RE.test(rd)) return { ok: false, reason: 'bad-vehicle' };
      out.state.rd = rd;
    }
    out.state.veh = veh;
  }
  if (anim === 'drive' && veh !== undefined && veh !== null) {   // which of the two original vehicles (0 = car, 1 = bike) + its heading / speed / steering
    if (!Number.isInteger(veh) || veh < 0 || veh > VEHICLES || ![vh, vv, vs].every(isNum)) return { ok: false, reason: 'bad-vehicle' };
    if (veh === VEHICLES) {   // a vehicle this player bought: kind (car|bike), colour and optional model so everybody can build the same one
      if (!BOUGHT_KINDS.includes(vk) || !Number.isInteger(vc) || vc < 0 || vc > 0xffffff) return { ok: false, reason: 'bad-vehicle' };
      if (vm !== undefined && vm !== null && vm !== '' && !BOUGHT_MODELS.includes(vm)) return { ok: false, reason: 'bad-vehicle' };
      out.state.vk = vk; out.state.vc = vc; if (vm) out.state.vm = vm;
      if (typeof vu === 'string' && UID_RE.test(vu)) out.state.vu = vu;   // the shared family vehicle it is (everybody owns the same uid)
    }
    out.state.veh = veh; out.state.vh = round(Math.atan2(Math.sin(vh), Math.cos(vh)), 3);
    out.state.vv = round(Math.max(-40, Math.min(40, vv)), 2); out.state.vs = round(Math.max(-1.5, Math.min(1.5, vs)), 3);
  }
  if (anim === 'sit' && Number.isInteger(seat) && seat >= 0) out.state.seat = seat;   // which chair/bed (index in the game's seat list); only meaningful while sitting
  return out;
}

/** The dog is simulated by the room host only: { x, z, yaw, sp (speed 0..3), sl (sleeping), sn (sniffing) }. */
function validateDog(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'not-an-object' };
  const { x, z, yaw, sp, sl, sn } = raw;
  if (![x, z, yaw, sp].every(isNum)) return { ok: false, reason: 'bad-number' };
  if (x < WORLD.minX || x > WORLD.maxX || z < WORLD.minZ || z > WORLD.maxZ) return { ok: false, reason: 'out-of-bounds' };
  return { ok: true, dog: { x: round(x, 2), z: round(z, 2), yaw: round(Math.atan2(Math.sin(yaw), Math.cos(yaw)), 3), sp: round(Math.max(0, Math.min(3, sp)), 2), sl: sl ? 1 : 0, sn: sn ? 1 : 0 } };
}

/** Baby needs: { k: 'h' (hungry) | 'p' (wants to play), on: boolean }. */
function validateNeed(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'not-an-object' };
  if ((raw.k !== 'h' && raw.k !== 'p') || typeof raw.on !== 'boolean') return { ok: false, reason: 'bad-need' };
  return { ok: true, k: raw.k, on: raw.on };
}

/** Baby activity started/stopped by another player (visual only): { k: 'feed'|'play', on: boolean }. */
function validateAct(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'not-an-object' };
  if ((raw.k !== 'feed' && raw.k !== 'play') || typeof raw.on !== 'boolean') return { ok: false, reason: 'bad-act' };
  return { ok: true, k: raw.k, on: raw.on };
}

/** The coffee shop of the player who opened it: { open, c: [{ i id, x, z, yaw, k 'girl'|'boy', s seat index or -1, cup }] } (at most 6 customers). */
function validateShop(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw) || typeof raw.open !== 'boolean' || !Array.isArray(raw.c) || raw.c.length > 6) return { ok: false, reason: 'bad-shop' };
  const c = [];
  for (const o of raw.c) {
    if (o === null || typeof o !== 'object' || !Number.isInteger(o.i) || o.i < 0 || o.i > 1e6 || ![o.x, o.z, o.yaw].every(isNum)) return { ok: false, reason: 'bad-customer' };
    if (o.x < WORLD.minX || o.x > WORLD.maxX || o.z < WORLD.minZ || o.z > WORLD.maxZ) return { ok: false, reason: 'out-of-bounds' };
    if (!CHARS.includes(o.k)) return { ok: false, reason: 'bad-customer' };
    const s = o.s === undefined || o.s === null ? -1 : o.s;
    if (!Number.isInteger(s) || s < -1 || s >= MAX_SEATS) return { ok: false, reason: 'bad-customer' };
    c.push({ i: o.i, x: round(o.x, 2), z: round(o.z, 2), yaw: round(Math.atan2(Math.sin(o.yaw), Math.cos(o.yaw)), 3), k: o.k, s, cup: o.cup ? 1 : 0 });
  }
  return { ok: true, shop: { open: raw.open, c } };
}

/** Stove: { pot: 0|1, act: 'start'|'serve' }.  Fridge door: { open: boolean }. */
function validatePot(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw) || !Number.isInteger(raw.pot) || raw.pot < 0 || raw.pot > 1 || (raw.act !== 'start' && raw.act !== 'serve')) return { ok: false, reason: 'bad-pot' };
  return { ok: true, pot: raw.pot, act: raw.act };
}
function validateFridge(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw) || typeof raw.open !== 'boolean') return { ok: false, reason: 'bad-fridge' };
  return { ok: true, open: raw.open };
}

/** A vehicle bought by a family member: { uid, kind: 'car'|'bike', col, model? } - shared with the whole room. */
function validateVehBuy(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'not-an-object' };
  const { uid, kind, col, model } = raw;
  if (typeof uid !== 'string' || !UID_RE.test(uid) || !BOUGHT_KINDS.includes(kind) || !Number.isInteger(col) || col < 0 || col > 0xffffff) return { ok: false, reason: 'bad-vehicle' };
  if (model !== undefined && model !== null && model !== '' && !BOUGHT_MODELS.includes(model)) return { ok: false, reason: 'bad-vehicle' };
  const v = { uid, kind, col }; if (model) v.model = model;
  return { ok: true, veh: v };
}

const BANANA_TREES = 11;   // banana trees in the yard (index = the order the game builds them)
const STAGE_RE = /^[nrg]{11}$/;
/** Banana trees: { act:'seed', s } (host, once) | { act:'grow', i, st:'g'|'r' } (host) | { act:'chop', i } (anybody). */
function validateBanana(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'not-an-object' };
  const { act, s, i, st } = raw;
  if (act === 'seed') return typeof s === 'string' && STAGE_RE.test(s) ? { ok: true, act, s } : { ok: false, reason: 'bad-banana' };
  if (!Number.isInteger(i) || i < 0 || i >= BANANA_TREES) return { ok: false, reason: 'bad-banana' };
  if (act === 'chop') return { ok: true, act, i };
  if (act === 'grow' && (st === 'g' || st === 'r')) return { ok: true, act, i, st };
  return { ok: false, reason: 'bad-banana' };
}
/** The hand cart: { act:'take'|'hitch'|'park'|'pose', x, z, r }. */
function validateCart(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'not-an-object' };
  const { act, x, z, r } = raw;
  if (!['take', 'hitch', 'park', 'pose'].includes(act) || ![x, z, r].every(isNum)) return { ok: false, reason: 'bad-cart' };
  if (x < WORLD.minX || x > WORLD.maxX || z < WORLD.minZ || z > WORLD.maxZ) return { ok: false, reason: 'bad-cart' };
  return { ok: true, act, x: round(x, 2), z: round(z, 2), r: round(Math.atan2(Math.sin(r), Math.cos(r)), 3) };
}
/** Banana bunches lying on the cart ('cart') or on a family truck (its uid): { tgt, act:'add'|'clear' }. */
function validateLoad(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'not-an-object' };
  const { tgt, act } = raw;
  if (tgt !== 'cart' && !(typeof tgt === 'string' && UID_RE.test(tgt))) return { ok: false, reason: 'bad-load' };
  if (act !== 'add' && act !== 'clear') return { ok: false, reason: 'bad-load' };
  return { ok: true, tgt, act };
}

const HOLDS = Object.freeze(['bunch', 'rice', 'soup', 'can0', 'can1', 'can2', 'can3', 'can4']);
const TABLE_SLOTS = 6;   // places on the dining table
/** Dining table: { act: 'place', slot, kind: 'rice'|'soup' } or { act: 'clear', slot }. */
function validateTable(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw) || !Number.isInteger(raw.slot) || raw.slot < 0 || raw.slot >= TABLE_SLOTS) return { ok: false, reason: 'bad-table' };
  if (raw.act === 'clear') return { ok: true, act: 'clear', slot: raw.slot };
  if (raw.act === 'place' && (raw.kind === 'rice' || raw.kind === 'soup')) return { ok: true, act: 'place', slot: raw.slot, kind: raw.kind };
  return { ok: false, reason: 'bad-table' };
}

const MAX_MONEY = 1e9;   // cents
/** Room wallet: { total } (seed from the host) or { d } (a change; negative = spending). Whole cents only. */
function validateWallet(raw, kind) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'not-an-object' };
  const v = kind === 'init' ? raw.total : raw.d;
  if (!Number.isInteger(v) || Math.abs(v) > MAX_MONEY || (kind === 'init' && v < 0)) return { ok: false, reason: 'bad-money' };
  return { ok: true, v };
}

const ITEMS = Object.freeze(['bottle', 'bear']);   // single shared objects somebody can carry
/** Item actions: { item: 'bottle'|'bear', act: 'pick'|'home' }. */
function validateItem(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'not-an-object' };
  if (!ITEMS.includes(raw.item) || (raw.act !== 'pick' && raw.act !== 'home')) return { ok: false, reason: 'bad-item' };
  return { ok: true, item: raw.item, act: raw.act };
}

const MAX_BEDS = 100;   // bed ids are indexes into the game's cribs + beds list
/** Baby actions: { act: 'pick' } or { act: 'place', bed: index }. */
function validateBaby(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'not-an-object' };
  if (raw.act === 'pick') return { ok: true, act: 'pick' };
  if (raw.act === 'place' && Number.isInteger(raw.bed) && raw.bed >= 0 && raw.bed < MAX_BEDS) return { ok: true, act: 'place', bed: raw.bed };
  return { ok: false, reason: 'bad-baby' };
}

const BOUGHT_KINDS = Object.freeze(['car', 'bike']);
const BOUGHT_MODELS = Object.freeze(['raptor', 'dream', 'bmw']);
const RIDER_RE = /^[\w-]{1,40}$/;
const UID_RE = /^[A-Za-z0-9]{6,24}$/;
const VEHICLES = 2;     // synchronised vehicles: 0 = car, 1 = motorbike (the two every player owns)
const MAX_SEATS = 500;   // seat ids are indexes into the game's seat list
const MAX_DOORS = 500;   // the villa has far fewer; this only bounds what a client may make the server remember

/** Door toggle sent by a player: { i: door index, open: boolean }. */
function validateDoor(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'not-an-object' };
  const { i, open } = raw;
  if (!Number.isInteger(i) || i < 0 || i >= MAX_DOORS) return { ok: false, reason: 'bad-index' };
  if (typeof open !== 'boolean') return { ok: false, reason: 'bad-open' };
  return { ok: true, door: { i, open } };
}

module.exports = { validateState, validateDog, validateBaby, validateNeed, validateItem, validateAct, validateShop, validateWallet, validateTable, validatePot, validateFridge, validateBanana, validateCart, validateLoad, validateVehBuy, validateDoor, MAX_DOORS, MAX_SEATS, WORLD, ANIMS, CHARS, MAX_SPEED, MAX_OUTFIT };
