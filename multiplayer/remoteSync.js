// Browser glue (Phase 2): connects the lobby (window.VillaMP) with the game (window.VillaGame):
//  - sends this player's movement ~15x/second while in a room (only when something changed)
//  - creates / moves / removes the characters of the other players
// If anything is missing (no server, game not ready) it simply does nothing, so single-player is never affected.
import { RemotePlayers } from './remotePlayers.mjs';
import { buildNetState, shouldSend, SEND_INTERVAL_MS } from './netState.mjs';

export function startRemoteSync(VillaMP) {
  let rp = null, bridge = null, prev = null, acc = 0, lastSendAt = 0, pendingDoors = [];
  const unsubs = [];

  function onFrame(dt) {
    try {
      rp.update(dt);
      acc += dt * 1000;
      if (acc < SEND_INTERVAL_MS) return;
      acc = 0;
      const st = VillaMP.state;
      if (!st.room || !st.connected) return;
      const cur = buildNetState(bridge.getLocalState());
      const now = performance.now();
      if (shouldSend(prev, cur, now - lastSendAt)) {
        if (VillaMP.sendState(cur)) { prev = cur; lastSendAt = now; }
      }
    } catch (e) { console.warn('[VillaMP] sync frame error', e); }
  }

  function attach() {
    if (bridge || !window.VillaGame) return;
    bridge = window.VillaGame;
    rp = new RemotePlayers({ bridge });
    const st = VillaMP.state;
    if (st.room && st.you) rp.setRoom(st.room.players, st.you.id);   // joined the room before the game finished loading
    bridge.frame = onFrame;
    bridge.doorChanged = (i, open) => VillaMP.sendDoor(i, open);   // our own door actions go to the room
    pendingDoors.forEach(i => bridge.setDoor(i, true)); pendingDoors = [];
  }

  const enterRoom = d => { prev = null; if (rp) rp.setRoom(d.room.players, d.you.id); };
  const leaveRoom = () => { prev = null; if (rp) rp.clear(); };
  unsubs.push(
    VillaMP.on('roomCreated', enterRoom),
    VillaMP.on('roomJoined', enterRoom),
    VillaMP.on('playerJoined', d => { if (rp) rp.addPlayer(d.player); }),
    VillaMP.on('playerLeft', d => { if (rp) rp.removePlayer(d.player.id); }),
    VillaMP.on('playerStates', d => { if (rp) rp.onStates(d.states); }),
    VillaMP.on('doorState', d => { if (bridge) bridge.setDoor(d.i, d.open); }),
    VillaMP.on('doorStates', d => { if (!Array.isArray(d.open)) return; if (bridge) d.open.forEach(i => bridge.setDoor(i, true)); else pendingDoors = d.open.slice(0, 500); }),
    VillaMP.on('roomLeft', leaveRoom),
    VillaMP.on('disconnected', leaveRoom),
  );

  if (window.VillaGame) attach(); else window.addEventListener('villa:ready', attach, { once: true });

  return function stop() {   // frees listeners and every remote character
    window.removeEventListener('villa:ready', attach);
    unsubs.forEach(u => u());
    if (rp) rp.clear();
    if (bridge && bridge.frame === onFrame) bridge.frame = null;
    if (bridge) bridge.doorChanged = null;
  };
}
