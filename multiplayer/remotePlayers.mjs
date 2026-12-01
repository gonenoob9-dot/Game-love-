// Manages the 3D characters of the OTHER players in the room.
// All Three.js specifics live behind `bridge` (provided by game.js as window.VillaGame), so this class is unit-testable without a browser.
//
// bridge.createAvatar(kind, outfit, name) -> character  (has .group, .drive(dt, d))
// bridge.disposeAvatar(character)         -> removes it from the scene and frees its GPU resources
import { SnapshotBuffer } from './netState.mjs';

const MAX_REMOTE = 7;   // 8 players per room, one of them is us

export class RemotePlayers {
  constructor({ bridge, now = () => performance.now(), interpDelayMs = 120, log = console } = {}) {
    this.bridge = bridge; this.now = now; this.delay = interpDelayMs; this.log = log;
    this.selfId = null;
    this.roster = new Map();    // id -> name   (who is really in our room)
    this.remotes = new Map();   // id -> entry
  }
  get count() { return this.remotes.size; }
  get avatarCount() { let n = 0; for (const e of this.remotes.values()) if (e.avatar) n++; return n; }

  /** Called on roomCreated / roomJoined: replace the roster with the room's players. */
  setRoom(players, selfId) {
    this.clear();
    this.selfId = selfId;
    for (const p of players) if (p.id !== selfId) this.roster.set(p.id, p.name);
  }
  addPlayer(p) { if (p.id !== this.selfId && this.roster.size < MAX_REMOTE) this.roster.set(p.id, p.name); }
  removePlayer(id) {
    this.roster.delete(id);
    const e = this.remotes.get(id);
    if (e) { this._destroy(e); this.remotes.delete(id); }
  }
  /** Leave the room / lost connection: remove every remote character. */
  clear() {
    for (const e of this.remotes.values()) this._destroy(e);
    this.remotes.clear(); this.roster.clear(); this.selfId = null;
  }

  /** Called with each `playerStates` batch from the server. */
  onStates(states) {
    if (!Array.isArray(states)) return;
    const t = this.now();
    for (const s of states) {
      if (!s || typeof s.id !== 'string' || s.id === this.selfId || !this.roster.has(s.id)) continue;   // only people in OUR room
      if (![s.x, s.y, s.z, s.yaw].every(Number.isFinite)) continue;
      let e = this.remotes.get(s.id);
      if (!e) {
        if (this.remotes.size >= MAX_REMOTE) continue;
        e = { id: s.id, name: this.roster.get(s.id), avatar: null, char: null, outfit: null, buf: new SnapshotBuffer(), last: null, vx: 0, vz: 0, anim: 'idle', failed: false, seatIdx: -1, hugT: 0, veh: -1 };
        this.remotes.set(s.id, e);
      }
      if (e.char !== s.char || e.outfit !== s.outfit) this._build(e, s);   // first state, or the player switched character / outfit
      e.buf.push(t, s);
    }
  }

  _build(e, s) {
    if (e.avatar) { this.bridge.disposeAvatar(e.avatar); e.avatar = null; }   // never two characters for one player
    e.char = s.char; e.outfit = s.outfit; e.last = null; e.failed = false;
    try {
      e.avatar = this.bridge.createAvatar(s.char, s.outfit, e.name);
      if (e.avatar && e.avatar.group) e.avatar.group.visible = false;   // shown on its first update, at the right place
    } catch (err) { e.failed = true; e.avatar = null; this.log.error('[remote] could not create character', err); }
  }

  _destroy(e) {
    this._setSeat(e, -1);   // free the chair/bed this player was using
    this._releaseVeh(e); this._unride(e);
    if (e.avatar) { try { this.bridge.disposeAvatar(e.avatar); } catch (err) { this.log.error('[remote] dispose failed', err); } e.avatar = null; }
    e.buf.clear();
  }

  _unride(e) { if (e.rveh !== undefined && e.rveh >= 0) { try { if (this.bridge.unrideVehicle) this.bridge.unrideVehicle(e.id, e.rveh, e.rrd); } catch (err) { this.log.error('[remote] unride failed', err); } } e.rveh = -1; e.rrd = undefined; }
  _releaseVeh(e) { if (e.veh !== undefined && e.veh >= 0) { try { if (this.bridge.releaseVehicle) this.bridge.releaseVehicle(e.id, e.veh); } catch (err) { this.log.error('[remote] release failed', err); } } e.veh = -1; }

  getAvatar(id) { const e = this.remotes.get(id); return e && e.avatar ? e.avatar : null; }

  /** Where a remote player currently is (as drawn), or null. */
  getPose(id) { const e = this.remotes.get(id); return e && e.avatar && e.last ? { x: e.last.x, y: e.last.y, z: e.last.z } : null; }

  /** Nearest visible remote player within `maxD` metres (horizontal) and `maxDy` (vertical) who is not already hugging/driving. */
  nearest(x, y, z, maxD = 3.2, maxDy = 1.2) {
    let best = null, bd = maxD;
    for (const e of this.remotes.values()) {
      if (!e.avatar || !e.last || e.anim === 'hug' || e.anim === 'drive' || e.anim === 'ride') continue;
      const d = Math.hypot(e.last.x - x, e.last.z - z);
      if (d < bd && Math.abs(e.last.y - y) < maxDy) { best = { id: e.id, name: e.name, x: e.last.x, y: e.last.y, z: e.last.z }; bd = d; }
    }
    return best;
  }

  /** Marks the chair/bed as taken by this remote player (so nobody else sits in it) and frees the previous one. */
  _setSeat(e, idx) {
    if (e.seatIdx === idx) return;
    const b = this.bridge;
    if (e.seatIdx >= 0 && b.freeSeat) b.freeSeat(e.seatIdx, e.id);
    if (idx >= 0 && b.markSeat) b.markSeat(idx, e.id);
    e.seatIdx = idx;
  }

  /** Per rendered frame: move + animate every remote character. */
  update(dt) {
    const rt = this.now() - this.delay;
    const k = 1 - Math.exp(-dt * 15);
    for (const e of this.remotes.values()) {
      if (!e.avatar) continue;
      const s = e.buf.sample(rt);
      if (!s) continue;
      let vx = 0, vz = 0;
      if (e.last && dt > 0) {
        vx = (s.x - e.last.x) / dt; vz = (s.z - e.last.z) / dt;
        if (Math.hypot(vx, vz) > 40) vx = vz = 0;   // snapped (teleport): not a real speed
      }
      e.vx += (vx - e.vx) * k; e.vz += (vz - e.vz) * k;
      e.last = s; e.anim = s.anim;
      const idle = s.anim === 'idle' || s.anim === 'sit' || s.anim === 'hug' || s.anim === 'ride';
      e.hugT = s.anim === 'hug' ? e.hugT + dt : 0;
      const hugObj = s.anim === 'hug' ? { ang: Number.isFinite(s.hugAng) ? s.hugAng : s.yaw, e: Math.min(1, e.hugT / 0.6) } : null;   // arms wrap around the partner
      const wantSeat = s.anim === 'sit' && Number.isInteger(s.seat) && s.seat >= 0 ? s.seat : -1;
      this._setSeat(e, wantSeat);
      const seatObj = wantSeat >= 0 && this.bridge.getSeat ? this.bridge.getSeat(wantSeat) : null;   // unknown seat -> simply stands
      let hide = s.anim === 'drive', vehSeat = null;
      const wantVeh = s.anim === 'drive' && Number.isInteger(s.veh) && this.bridge.driveVehicle ? s.veh : -1;
      if (e.veh !== wantVeh) this._releaseVeh(e);
      if (wantVeh >= 0) {   // the vehicle itself is moved by the game (cars hide the driver, bikes show the rider)
        const r = this.bridge.driveVehicle(e.id, wantVeh, { x: s.x, z: s.z, h: s.vh || 0, v: s.vv || 0, steer: s.vs || 0, ...(wantVeh === 2 ? { kind: s.vk, col: s.vc, model: s.vm || '', uid: s.vu || '' } : {}) });
        if (r === false) this._releaseVeh(e); else { e.veh = wantVeh; if (r && r.seat) { vehSeat = r.seat; hide = false; } }
      }
      const wantRide = s.anim === 'ride' && Number.isInteger(s.veh) && this.bridge.rideVehicle ? s.veh : -1;
      if (e.rveh !== wantRide || (wantRide === 2 && e.rrd !== s.rd)) this._unride(e);
      if (wantRide >= 0) {   // passenger: bike riders are drawn behind the driver, car passengers are hidden inside
        const r = this.bridge.rideVehicle(e.id, wantRide, s.rd, this.selfId);
        if (r === false) this._unride(e); else { e.rveh = wantRide; e.rrd = s.rd; hide = true; if (r && r.seat) { vehSeat = r.seat; hide = false; } }
      }
      const holdKey = s.eat ? 'spoon' : (typeof s.hold === 'string' ? s.hold : null);   // a bowl / can in the hands, or the spoon while eating
      if (!holdKey && e.holdClear > 0 && e.avatar.setHold) { e.holdClear--; try { e.avatar.setHold(null); } catch (err) { /* ignore */ } }   // belt and braces: keep clearing the hands for a few frames after putting something down
      if (e.holdKey !== holdKey) { e.holdClear = holdKey ? 0 : 12; e.holdKey = holdKey; try { if (this.bridge.makeHold && e.avatar.setHold) e.avatar.setHold(holdKey ? this.bridge.makeHold(holdKey) : null); } catch (err) { this.log.error('[remote] hold failed', err); } }
      if (e.avatar.group) e.avatar.group.visible = !hide;
      e.avatar.drive(dt, {
        x: s.x, y: s.y, z: s.z, vx: idle ? 0 : e.vx, vz: idle ? 0 : e.vz, yaw: s.yaw,
        seat: vehSeat || seatObj, swim: s.anim === 'swim', swimY: s.y + 1.25, eating: !!s.eat, hug: hugObj,
      });
    }
  }
}
