# Villa Explorer — Multiplayer (Phase 1 lobby + Phase 2 character sync)

    npm install
    npm start            # http://localhost:3000   (PORT=3001 npm start to change the port)
    npm test             # all automated tests (the real-socket test needs `npm install` first)

Env: PORT, MAX_PLAYERS_PER_ROOM (default 8), CORS_ORIGIN (only if the page is hosted on another site).

## Play with two players
1. Open http://localhost:3000 in two browser tabs/windows (phone on the same Wi-Fi: http://<computer-IP>:3000).
2. Tab 1: type a name, **Create Room**, note the 6-letter code. Tab 2: enter the code, **Join**.
3. Press **Start Game** in both. Each player sees the other's Ny Ny / G1 G1 walk, run, jump and swim, with a name tag.
4. Leave a room or close a tab -> that character disappears for everyone else.

## How it works
- Client sends its position/rotation/animation ~15x per second, and only when something changed (keep-alive every 2 s).
- Server validates every update (types, world bounds, animation/character whitelist), uses the socket id as the player id
  (a client can never move someone else's character), rate-limits, batches per room (one message per room per tick) and sends it only to that room.
- Remote characters are the game's own `createCharacter` bodies (same GLB models, outfits and animation rig), driven only by network data.
  They are rendered ~120 ms in the past and interpolated, so motion stays smooth despite network jitter.
- Dropped connection -> the client reconnects automatically and tries to rejoin the same room code.

## Not synchronised yet (later phases)
Sitting/sleeping poses, driving (a driving player is hidden for others because vehicles are not synced yet), hugging, NPCs, dog, baby, shop, held items.

## Phase 3a: doors
Doors opened/closed by a player (E key) are sent to the room (`doorToggle` -> `doorState`); players who join later receive the doors that are already open (`doorStates`). Doors moved by NPCs stay local. Door ids are the order the doors are built in game.js, so every player must run the same game version.

## Files
New in Phase 2: multiplayer/stateValidator.js, netState.mjs, remotePlayers.mjs, remoteSync.js, test/multiplayerSync.test.js,
test/clientSync.test.js, test/realSocket.test.js, test/helpers/fakeIO.js.
Changed: game.js (bridge `window.VillaGame` + 1 line in the frame loop), multiplayer/roomManager.js, socketHandlers.js, mpClient.js, server.js, package.json.
