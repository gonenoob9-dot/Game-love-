// Pure helpers shared by the browser client and the automated tests (no DOM, no Three.js).

export const SEND_INTERVAL_MS = 66;        // ~15 updates per second
export const KEEPALIVE_MS = 2000;          // resend an unchanged state this often
export const RUN_SPEED = 4.6;              // same threshold the game's own character animation uses for "running"
const MOVE_EPS = 0.03, YAW_EPS = 0.02;

const r = (v, d) => { const k = 10 ** d; return Math.round(v * k) / k; };

/** Turns the game's local player data into the compact network payload. */
export function buildNetState(local) {
  const speed = Math.hypot(local.vx || 0, local.vz || 0);
  let anim = 'idle';
  if (local.driving) anim = 'drive';
  else if (Number.isInteger(local.ride) && local.ride >= 0 && (local.ride < 2 || (local.ride === 2 && typeof local.rd === 'string' && local.rd))) anim = 'ride';
  else if (local.seated) anim = 'sit';
  else if (typeof local.hugAng === 'number') anim = 'hug';
  else if (local.swim) anim = 'swim';
  else if (!local.onGround) anim = 'jump';
  else if (speed > RUN_SPEED) anim = 'run';
  else if (speed > 0.3) anim = 'walk';
  const out = { x: r(local.x, 2), y: r(local.y, 2), z: r(local.z, 2), yaw: r(local.yaw, 3), anim, char: local.char, outfit: local.outfit | 0 };
  if (anim === 'sit' && Number.isInteger(local.seatIndex) && local.seatIndex >= 0) out.seat = local.seatIndex;   // which chair/bed
  if (anim === 'hug') out.hugAng = r(local.hugAng, 3);
  if (anim === 'ride') { out.veh = local.ride; if (local.ride === 2) out.rd = local.rd; }
  if (typeof local.hold === 'string') out.hold = local.hold;
  if (local.eating && anim === 'sit') out.eat = true;
  if (anim === 'drive' && Number.isInteger(local.veh) && local.veh >= 0 && local.veh < 2) { out.veh = local.veh; out.vh = r(local.vh || 0, 3); out.vv = r(local.vv || 0, 2); out.vs = r(local.vs || 0, 3); }
  else if (anim === 'drive' && local.veh === 2 && local.vd && (local.vd.k === 'car' || local.vd.k === 'bike') && Number.isInteger(local.vd.c)) {   // a vehicle we bought: describe it so the others can build the same one
    out.veh = 2; out.vh = r(local.vh || 0, 3); out.vv = r(local.vv || 0, 2); out.vs = r(local.vs || 0, 3);
    out.vk = local.vd.k; out.vc = local.vd.c; if (local.vd.m) out.vm = local.vd.m; if (typeof local.vd.u === 'string' && local.vd.u) out.vu = local.vd.u;
  }
  return out;
}

/** Only send when something visibly changed (or as a slow keep-alive). */
export function shouldSend(prev, cur, msSinceLastSend) {
  if (!prev) return true;
  if (prev.anim !== cur.anim || prev.char !== cur.char || prev.outfit !== cur.outfit || prev.seat !== cur.seat || prev.veh !== cur.veh || prev.rd !== cur.rd || prev.hold !== cur.hold || prev.eat !== cur.eat) return true;
  if (Math.hypot(cur.x - prev.x, cur.y - prev.y, cur.z - prev.z) > MOVE_EPS) return true;
  if (Math.abs(Math.atan2(Math.sin(cur.yaw - prev.yaw), Math.cos(cur.yaw - prev.yaw))) > YAW_EPS) return true;
  return msSinceLastSend >= KEEPALIVE_MS;
}

export const lerp = (a, b, t) => a + (b - a) * t;
export function lerpAngle(a, b, t) {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));   // shortest way round
  return a + d * t;
}

/** Time-stamped snapshots of one remote player; sampled slightly in the past so motion is smooth despite network jitter. */
export class SnapshotBuffer {
  constructor(max = 24) { this.max = max; this.items = []; }
  get length() { return this.items.length; }
  clear() { this.items.length = 0; }
  push(t, s) {
    const last = this.items[this.items.length - 1];
    if (last && t <= last.t) t = last.t + 0.01;   // keep strictly increasing
    if (s.tp) this.items.length = 0;              // teleport (character switch…): do not glide across the map
    this.items.push({ t, x: s.x, y: s.y, z: s.z, yaw: s.yaw, anim: s.anim, seat: s.seat, hugAng: s.hugAng, veh: s.veh, vh: s.vh, vv: s.vv, vs: s.vs, hold: s.hold, eat: s.eat, vk: s.vk, vc: s.vc, vm: s.vm, vu: s.vu, rd: s.rd });
    if (this.items.length > this.max) this.items.shift();
  }
  /** Interpolated state at time t (clamped to the first/last snapshot — never extrapolates). */
  sample(t) {
    const it = this.items;
    if (!it.length) return null;
    if (t <= it[0].t) return { ...it[0] };
    const last = it[it.length - 1];
    if (t >= last.t) return { ...last };
    let i = it.length - 2;
    while (i > 0 && it[i].t > t) i--;
    const a = it[i], b = it[i + 1], k = (t - a.t) / (b.t - a.t);
    return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k), yaw: lerpAngle(a.yaw, b.yaw, k), anim: a.anim, seat: a.seat, hugAng: a.hugAng, veh: a.veh, vh: Number.isFinite(a.vh) && Number.isFinite(b.vh) ? lerpAngle(a.vh, b.vh, k) : a.vh, vv: a.vv, vs: a.vs, hold: a.hold, eat: a.eat, vk: a.vk, vc: a.vc, vm: a.vm, vu: a.vu, rd: a.rd };
  }
}
