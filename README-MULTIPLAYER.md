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
NPCs, a few small things.

**Hugging (phase 3c):** stand within ~3 m of another player and press ឱប (H). They get a "ចង់ឱប" notice and press ឱបត្រឡប់ within 8 s; the server only relays an accept if a request exists, so nobody can be hugged without agreeing. Untested in a real browser.

## Phase 3a: doors
Doors opened/closed by a player (E key) are sent to the room (`doorToggle` -> `doorState`); players who join later receive the doors that are already open (`doorStates`). Doors moved by NPCs stay local. Door ids are the order the doors are built in game.js, so every player must run the same game version.

## Files
New in Phase 2: multiplayer/stateValidator.js, netState.mjs, remotePlayers.mjs, remoteSync.js, test/multiplayerSync.test.js,
test/clientSync.test.js, test/realSocket.test.js, test/helpers/fakeIO.js.
Changed: game.js (bridge `window.VillaGame` + 1 line in the frame loop), multiplayer/roomManager.js, socketHandlers.js, mpClient.js, server.js, package.json.

## Phase 3b: sitting / sleeping
A player sitting on a chair or lying in a bed (F key) is shown in that pose to the others: the playerState update carries `seat` (index in the game's seat list, same on every client) while `anim` is `sit`. The chair/bed is marked taken for others while occupied, and freed when the player stands up, leaves or disconnects. Eating animation at tables is not synced.

**Vehicles (phase 3d):** the starting car and motorbike move for everyone while a player drives them (position, heading, speed, steering; the bike rider is visible, the car driver is hidden). A vehicle someone else is driving cannot be entered. Untested in a real browser.

**Passengers:** another player can press the ride button near a vehicle someone else is driving to ride along (one passenger per vehicle; the driver goes first). The passenger gets off when pressing the button again or when the driver gets out.

**Dog (phase 3f):** the room host simulates the dog and sends its pose ~5×/s; everyone else copies it (smoothly). If the host leaves, the next host continues from where the dog is. If no data arrives for 3 s a client runs its own dog again.

**Baby (phase 3g):** there is one baby per room. Whoever picks it up carries it (others see it cradled in their arms); only the carrier can put it in a bed, and a carrier who leaves puts it back. The server refuses a second pick-up. Hunger/crying/bottle/bear remain per-player.

**Baby needs (phase 3h):** the room host decides when the baby gets hungry or wants to play; everybody hears it and sees the same need. Whoever feeds / plays with it satisfies it for the whole room (anyone mid-feeding is stopped). The bottle and the bear themselves are still per-player.

**Bottle and bear (phase 3i):** each is one shared object. Whoever picks it up carries it (others see it in their hand); nobody else can take it until it is put back or the carrier leaves. Bowls of food and cans are still per-player.

**Feeding / playing (phase 3j):** when a player starts or stops feeding the baby or playing with the bear, the others see the baby drink from the bottle (milk going down) or play with the teddy — only while the baby is lying in a bed. It is a picture only; the result (the baby is full / happy) is the shared need from phase 3h.

**Coffee shop (phase 3k):** the player who opens the shop owns it: the others see the OPEN sign and the customers walking in, queuing, sitting and drinking (picture only; the money and the order list stay with the owner). Only one shop can run per room; if the owner leaves it closes for everybody.

**Shared wallet (phase 3l):** inside a room everybody uses one wallet. The host's own money seeds it when the room is created; shop sales, banana sales, fuel and vehicle purchases by ANY player change the same total, which everybody sees. When you leave the room (or the connection drops / the server restarts) you keep your own money PLUS what the room earned or spent since you joined; this is also what gets saved on your phone while you play, so the profit is not lost if the page closes.

**Food (phase 3m):** the bowl of rice/soup or the can a player carries is visible in their hands, and the others see them eat (spoon, arm movement). Bowls put on the dining table appear on everybody's table (6 places, one bowl per place); when someone finishes eating, the bowls disappear for everyone. Late joiners see the bowls already on the table. The cooking pots on the stove and the fridge are still per-player.

**Kitchen (phase 3n):** the two stove pots are shared: anybody can start cooking, everybody sees the countdown and the finished pot, and the two servings are shared (the server keeps the clock and refuses a second start or an extra serving). The fridge door opens and closes for everybody. Each player still takes their own can.


## Phase 3o: bought vehicles
When a player drives a vehicle they bought, their state carries `veh: 2` plus its kind (`car`/`bike`), colour and optional model (`raptor`/`dream`/`bmw`). The server validates the description (`vk`, `vc`, `vm`); other clients build a "ghost" vehicle from it (never part of their own fleet or save), move it with the driver, and remove it when the driver gets out or leaves. Ghosts have no collision for the local player yet and cannot take passengers. Untested in a real browser.

## Phase 3p: family vehicles
A vehicle bought in a room (`vehBuy`: uid, kind, colour, model) is relayed to the others (`vehBought`) and kept by the server for late joiners (`vehList`, max 30). Every client adds it to its own fleet **and its own save** (deduplicated by uid), so it stays theirs after leaving the room. Driving a family vehicle sends its uid; others move their own copy (no ghost) and cannot enter it while it is being driven. Fuel is per player. Vehicles bought before this version, or while alone, are not shared retroactively. Untested in a real browser.

**Passengers on bought/family vehicles (phase 3q):** a passenger sends `anim: 'ride'`, `veh: 2` and `rd` (the driver's socket id). Everybody finds the vehicle through its driver (their own driven vehicle, a ghost, or their copy of the family vehicle); one passenger per vehicle. Untested in a real browser.

## Phase 3r: bananas and the hand cart
- **Banana trees:** the room host grows them (bud → green → ripe) and reports each step (`banana` grow); everybody else follows. Anybody can chop a ripe tree (`banana` chop); the server refuses a second chop of the same tree and sends the real stage list back, so the late chopper's bunch disappears with a notice. A joining player gets the current stages (`banana` reset); the host seeds the room's stages once when the room opens. If the host leaves, the new host continues growing from the current stages.
- **Bunch in the hands:** shared as `hold: 'bunch'`, the others see the bunch in the player's hands.
- **Hand cart:** one cart per room. Whoever takes it (`cart` take) or hitches it to a motorbike (`hitch`) owns it and streams its pose ~10x/s; the others see it glide. Nobody else can take it until it is parked; if the owner leaves it is parked where it stood.
- **Bunches on the cart / trucks:** counts are kept by the server (`load` add/clear → `loadState`): the cart holds 6, a truck 12. Trucks are matched by the family-vehicle uid, so a Raptor bought before vehicle sharing (no uid) is local only. Selling clears the load for everybody; the money goes through the shared wallet.
Untested in a real browser. Not shared: the walking animation of the player pulling the cart, collisions between the cart and other players.

## Outfit 4 (uniform set 4)
`models/ny_ny4.glb` and `models/g1_g1_4.glb` are the 4th wardrobe outfit of Ny Ny and G1 G1. The originals (9–12 MB, three 4096x4096 textures each) were converted to the same format as outfit 3 (one 1536x1536 base-colour texture, ~1.4 MB each, material set to metallic 0 / roughness 0.8, double sided; the normal and metal-rough maps were dropped). The server accepts outfits 0..3 (`MAX_OUTFIT`).

## South road + family park (phase 3s)
The cross road beside the car & moto shop (x -136) no longer dead-ends at z -100: it runs south to a park gate at z -204 (bollards stop vehicles, people pass). The park (x -184..-88, z -204..-252) has a promenade, a fountain, a pond, a playground (swings, slide, seesaw, sandbox), a gazebo, picnic tables, benches, flower beds, lamps, trees, a hedge, and a slowly turning ferris wheel (decoration, not rideable). Benches, gazebo seats and picnic seats are normal sit spots (shared seat ids, so all players need the same version). World limits: the game clamps z to -258 and the server `WORLD.minZ` is -285; the grass ground reaches z -290. Untested in a real browser; the swing / fountain / wheel animations only run on each player's screen (not synchronised, purely visual).
Park swings (phase 3t): the two swings are sit spots (ordinary seat ids, so seat sync already covers them). The seat spot's x / z / by are updated every frame from a wall-clock pendulum (`parkAnims`), so the swing, the rider and the other players' view of the rider move together on every screen; the swing builds up while occupied and slows down when empty. Not synchronised: the exact phase between two screens (only clock-accurate) and pumping by the rider.


### Phase 3u – rideable ferris wheel
The park's ferris wheel has 8 open cabins (low walls, roof on posts) with 2 seats each (16 sit spots, same list on every client). The wheel angle is a function of the wall clock (`Date.now()`), so all screens show the same wheel; each seat follows its cabin every frame and is synced with the normal seat sync. Boarding works while a cabin is near the ground; getting off is only allowed when the cabin is within 1.5 m of the ground. All players must run the same game version.

`models/ny_ny5.glb` and `models/g1_g1_5.glb` are the 5th wardrobe outfit (same conversion as outfit 4, ~1.6 MB each). The server now accepts outfits 0..4 (`MAX_OUTFIT = 4`).

`models/ny_ny6.glb` and `models/g1_g1_6.glb` are the 6th wardrobe outfit (same conversion, ~1.3 MB each). The server accepts outfits 0..5 (`MAX_OUTFIT = 5`).

`models/ny_ny7.glb` is the 7th outfit of Ny Ny (G1 G1 has 6). The server accepts outfits 0..6 (`MAX_OUTFIT = 6`); a character without that outfit simply shows its first one.

### Phase 3y – school road + primary school
The z = 60 fruit road branches to the left (toward -z) at x = 104 and runs 169 m straight to a school gate at z = -112. The compound (x 64..144, z -112..-196) has 4 classrooms (4 doors, 24 desk chairs), 6 verandah bench seats, a flag, a football pitch and a basketball court. Its doors and seats are appended after every existing one, so existing door/seat indices do not move; all players must run the same version.

### Phase 3z – north road + fitness club
The cross road at x -136 (beside the 8 Ball Pool hall, on its left) now continues north from z 123 to a forecourt at z 209 and a FITNESS CLUB (x -158..-114, z 226..244): spin bikes (turning flywheels), treadmills, benches (seats), racks, boxing ring, punching bags, mirror wall, outdoor pull-up bars. The player/vehicle clamp is z <= 262 and the server `WORLD.maxZ` is 290. Door and seats are appended after all existing ones.

### Phase 4a – working out in the fitness club
The club equipment is usable: treadmills (run, the belt stripes move), spin bikes (pedal, flywheel turns), dumbbell rack (curls), lifting platforms (barbell overhead press), punching bags (jab-cross, the bag sways) and the outdoor pull-up bars. Each station is a seat-like spot `{ type: "gym", gk }`, so no new network messages are needed: the normal seat sync (anim `sit` + seat index) shows who is working out and on what, and `npc.js` poses the body from `spot.gk` (`gymPose`). The club interior was brightened (unlit ceiling/floor, emissive walls) without adding lights.

### Phase 4b – real boxing at the bag
Bare fists (no gloves). One shared combination loop on the wall clock (`boxAt` in `npc.js`): jab, cross (hips + shoulders turn through, `st.twist` in `glbrig.js`), lead uppercut, with the guard held at the chin in between; hands are placed by `armIK`. The bag (`boxBagAngle`) is knocked back by every landed punch, on the same clock, so every screen sees the same fight.

## Phase 4c — mat exercises (fitness club entrance)
The three mats are stations: red = squat, blue = sit-up, green = push-up. Each is a seat-like spot `{ type:'gym', gk:'squat'|'situp'|'pushup' }` appended after every earlier spot (no seat index shifts), so the existing seat sync (anim `sit` + seat index) shows it to everyone. The repetition runs on the wall clock (`matRep` in npc.js), so all screens agree. All clients must refresh to the same version.

## Phase 4d — teaching (primary school)
Stand at the blackboard of a classroom and press "🎓 បើកបង្រៀន": 6 students walk in from the gate, sit, the lesson lasts 2 minutes, they leave and the teacher gets $20 (through the shared wallet, `save.money` is delta-synced). The teacher's place is a seat-like spot (`gk:'teach'`, appended after the mats), so everyone sees who teaches; each screen runs its own students while that spot is taken (no new network message). Pressing the Use button early stops the lesson without pay. All clients must refresh to the same version.
