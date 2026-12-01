// Browser glue (Phase 2): connects the lobby (window.VillaMP) with the game (window.VillaGame):
//  - sends this player's movement ~15x/second while in a room (only when something changed)
//  - creates / moves / removes the characters of the other players
// If anything is missing (no server, game not ready) it simply does nothing, so single-player is never affected.
import { RemotePlayers } from './remotePlayers.mjs';
import { buildNetState, shouldSend, SEND_INTERVAL_MS } from './netState.mjs';

export function startRemoteSync(VillaMP) {
  let rp = null, bridge = null, prev = null, acc = 0, lastSendAt = 0, pendingDoors = [];
  let pendingHug = null, requestedHug = null;   // a hug somebody asked us for / one we asked for ({id, until})
  const HUG_WINDOW_MS = 8000;
  const unsubs = [];
  let walletAcc = 0, dogAcc = 0, shopAcc = 0, shopWasActive = false;

  function onFrame(dt) {
    try {
      rp.update(dt);
      if (bridge.walletDelta) {   // the room's shared wallet: send what we earned / spent since the last time (a few times a second at most)
        walletAcc += dt * 1000;
        if (walletAcc >= 250) { walletAcc = 0; const d = bridge.walletDelta(); if (d && !VillaMP.sendWallet('delta', d)) bridge.walletUnsent(d); }
      }
      if (bridge.getShop) {   // whoever runs the coffee shop shares it (open sign + customers) about 7 times a second
        shopAcc += dt * 1000;
        if (shopAcc >= 140) {
          shopAcc = 0; const sh = bridge.getShop(), active = !!sh && (sh.open || sh.c.length > 0);
          if (active) { VillaMP.sendShop(sh); shopWasActive = true; } else if (shopWasActive) { VillaMP.sendShop({ open: false, c: [] }); shopWasActive = false; }
        }
      }
      if (bridge.tickBaby) bridge.tickBaby();
      if (bridge.setFarmRoom) bridge.setFarmRoom(!!VillaMP.state.room, !!(VillaMP.state.room && VillaMP.state.isHost));   // only the host grows the banana trees
      if (bridge.tickItems) bridge.tickItems();
      if (bridge.getDog) {   // the host simulates the dog and shares it; everybody else just follows
        const hostNow = !!(VillaMP.state.room && VillaMP.state.isHost);
        bridge.dogFollow(!!VillaMP.state.room && !hostNow);
        dogAcc += dt * 1000;
        if (hostNow && dogAcc >= 200) { dogAcc = 0; VillaMP.sendDog(bridge.getDog()); }
      }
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

  function hugState() {   // for the hug button: null (hidden) or { label }
    if (!rp || !VillaMP.state.room) return null;
    const now = performance.now(), l = bridge.getLocalState();
    if (pendingHug && now > pendingHug.until) pendingHug = null;
    if (pendingHug) { const p = rp.getPose(pendingHug.id); if (p && Math.hypot(p.x - l.x, p.z - l.z) < 6 && Math.abs(p.y - l.y) < 1.5) return { label: 'ឱបត្រឡប់ ❤️' }; }
    return rp.nearest(l.x, l.y, l.z) ? { label: 'ឱប' } : null;
  }
  function hugPressed() {
    if (!rp) return;
    const now = performance.now(), l = bridge.getLocalState();
    if (pendingHug && now <= pendingHug.until) {   // they asked first: accept (we step in close to them)
      const p = rp.getPose(pendingHug.id), id = pendingHug.id; pendingHug = null;
      if (p && bridge.startPlayerHug(p, true)) VillaMP.sendHugAccept(id);
      return;
    }
    const n = rp.nearest(l.x, l.y, l.z);
    if (n && VillaMP.sendHugRequest(n.id)) { requestedHug = { id: n.id, until: now + HUG_WINDOW_MS }; bridge.toast('💗 បានសុំឱប ' + n.name); }
  }
  function attach() {
    if (bridge || !window.VillaGame) return;
    bridge = window.VillaGame;
    rp = new RemotePlayers({ bridge });
    const st = VillaMP.state;
    if (st.room && st.you) rp.setRoom(st.room.players, st.you.id);   // joined the room before the game finished loading
    bridge.frame = onFrame;
    bridge.doorChanged = (i, open) => VillaMP.sendDoor(i, open);   // our own door actions go to the room
    bridge.actChanged = (k, on) => VillaMP.sendAct(k, on);
    bridge.potChanged = (pot, act) => VillaMP.sendPot(pot, act);
    bridge.fridgeChanged = open => VillaMP.sendFridge(open);
    bridge.vehBought = v => VillaMP.sendVehBuy(v);
    bridge.bananaChanged = d => VillaMP.sendBanana(d);
    bridge.cartChanged = d => VillaMP.sendCart(d);
    bridge.loadChanged = d => VillaMP.sendLoad(d);
    bridge.tableChanged = (act, slot, kind) => VillaMP.sendTable(act === 'place' ? { act, slot, kind } : { act, slot });
    bridge.itemChanged = (item, act) => VillaMP.sendItem(item, act);
    bridge.needChanged = (k, on) => VillaMP.sendNeed(k, on);
    bridge.babyChanged = (act, bed) => VillaMP.sendBaby(act === 'pick' ? { act } : { act, bed });
    bridge.getRemoteAvatar = id => rp.getAvatar(id);
    bridge.hugState = hugState; bridge.hugPressed = hugPressed;
    pendingDoors.forEach(i => bridge.setDoor(i, true)); pendingDoors = [];
  }

  const selfId = () => (VillaMP.state.you && VillaMP.state.you.id) || null;
  const enterRoom = d => { prev = null; pendingHug = requestedHug = null; if (rp) rp.setRoom(d.room.players, d.you.id);
    if (d.isHost && bridge && bridge.getTable) bridge.getTable().forEach(it => VillaMP.sendTable({ act: 'place', slot: it.slot, kind: it.kind }));   // bowls already on the host's table
    if (d.isHost && bridge && bridge.getBananaStages) VillaMP.sendBanana({ act: 'seed', s: bridge.getBananaStages() });   // the room starts with the host's trees
    if (bridge && bridge.walletEnter) { bridge.walletEnter(); if (d.isHost) VillaMP.sendWallet('init', bridge.walletTotal()); }
    if (bridge && bridge.getHeldItems) bridge.getHeldItems().forEach(k => VillaMP.sendItem(k, 'pick'));   // already carrying the bottle / bear when joining
    if (d.isHost && bridge && bridge.getNeeds) { const n = bridge.getNeeds(); if (n.h) VillaMP.sendNeed('h', true); if (n.p) VillaMP.sendNeed('p', true); }   // the host's baby may already be hungry when the room opens
    };
  const leaveRoom = () => { prev = null; pendingHug = requestedHug = null; if (bridge && bridge.dogFollow) bridge.dogFollow(false); if (bridge && bridge.setBabyState) bridge.setBabyState(null); if (bridge && bridge.setItemState) bridge.setItemState(null); if (bridge && bridge.setBabyAct) bridge.setBabyAct('feed', false); if (bridge && bridge.setShop) bridge.setShop({ by: null, open: false, c: [] }); shopWasActive = false; if (bridge && bridge.walletLeave) bridge.walletLeave(); if (bridge && bridge.setFarmRoom) bridge.setFarmRoom(false, false); if (rp) rp.clear(); };
  unsubs.push(
    VillaMP.on('roomCreated', enterRoom),
    VillaMP.on('roomJoined', enterRoom),
    VillaMP.on('playerJoined', d => { if (rp) rp.addPlayer(d.player); }),
    VillaMP.on('playerLeft', d => { if (rp) rp.removePlayer(d.player.id); }),
    VillaMP.on('playerStates', d => { if (rp) rp.onStates(d.states); }),
    VillaMP.on('doorState', d => { if (bridge) bridge.setDoor(d.i, d.open); }),
    VillaMP.on('doorStates', d => { if (!Array.isArray(d.open)) return; if (bridge) d.open.forEach(i => bridge.setDoor(i, true)); else pendingDoors = d.open.slice(0, 500); }),
    VillaMP.on('babyState', d => { if (bridge && bridge.setBabyState) bridge.setBabyState(d, selfId()); }),
    VillaMP.on('potState', d => { if (bridge && bridge.setPot) bridge.setPot(d); }),
    VillaMP.on('potStates', d => { if (bridge && bridge.setPot && d && Array.isArray(d.pots)) d.pots.forEach(p => bridge.setPot(p, true)); }),
    VillaMP.on('banana', d => { if (bridge && bridge.setBanana) bridge.setBanana(d); }),
    VillaMP.on('cart', d => { if (bridge && bridge.setCart) bridge.setCart(d, selfId()); }),
    VillaMP.on('loadState', d => { if (bridge && bridge.setLoad) bridge.setLoad(d); }),
    VillaMP.on('vehBought', d => { if (bridge && bridge.addSharedVehicle) bridge.addSharedVehicle(d, true); }),
    VillaMP.on('vehList', d => { if (bridge && bridge.addSharedVehicle && d && Array.isArray(d.list)) d.list.forEach(v => bridge.addSharedVehicle(v, false)); }),
    VillaMP.on('fridge', d => { if (bridge && bridge.setFridge) bridge.setFridge(!!(d && d.open)); }),
    VillaMP.on('tableItem', d => { if (bridge && bridge.setTableItem) bridge.setTableItem(d); }),
    VillaMP.on('tableState', d => { if (bridge && bridge.setTableState && d) bridge.setTableState(d.items || []); }),
    VillaMP.on('wallet', d => { if (bridge && bridge.setWallet) bridge.setWallet(d.total); }),
    VillaMP.on('shopState', d => { if (bridge && bridge.setShop) bridge.setShop(d); }),
    VillaMP.on('babyAct', d => { if (bridge && bridge.setBabyAct) bridge.setBabyAct(d.k, d.on); }),
    VillaMP.on('itemState', d => { if (bridge && bridge.setItemState) bridge.setItemState(d, selfId()); }),
    VillaMP.on('babyNeed', d => { if (bridge && bridge.setBabyNeed) bridge.setBabyNeed(d.k, d.on); }),
    VillaMP.on('babyNeeds', d => { if (bridge && bridge.setBabyNeed && d) { bridge.setBabyNeed('h', !!d.h, true); bridge.setBabyNeed('p', !!d.p, true); } }),
    VillaMP.on('dogState', d => { if (bridge && bridge.setDog) bridge.setDog(d); }),
    VillaMP.on('hugRequest', d => {   // somebody wants to hug us
      if (!rp || !bridge || !rp.roster.has(d.from) || bridge.busy()) return;
      pendingHug = { id: d.from, until: performance.now() + HUG_WINDOW_MS };
      bridge.toast('💗 ' + rp.roster.get(d.from) + ' ចង់ឱប — ចុចប៊ូតុង ឱប');
    }),
    VillaMP.on('hugAccepted', d => {   // they said yes to OUR request
      if (!rp || !bridge || !requestedHug || requestedHug.id !== d.from || performance.now() > requestedHug.until) return;
      requestedHug = null;
      const p = rp.getPose(d.from); if (p) bridge.startPlayerHug(p, false);
    }),
    VillaMP.on('roomLeft', leaveRoom),
    VillaMP.on('disconnected', leaveRoom),
  );

  if (window.VillaGame) attach(); else window.addEventListener('villa:ready', attach, { once: true });

  return function stop() {   // frees listeners and every remote character
    window.removeEventListener('villa:ready', attach);
    unsubs.forEach(u => u());
    if (rp) rp.clear();
    if (bridge && bridge.frame === onFrame) bridge.frame = null;
    if (bridge) { bridge.doorChanged = null; bridge.hugState = null; bridge.hugPressed = null; bridge.babyChanged = null; bridge.needChanged = null; bridge.itemChanged = null; bridge.tableChanged = null; bridge.potChanged = null; bridge.vehBought = null; bridge.bananaChanged = null; bridge.cartChanged = null; bridge.loadChanged = null; bridge.fridgeChanged = null; bridge.actChanged = null; }
  };
}
