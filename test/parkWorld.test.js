'use strict';
// The world now reaches the park at the south end of the cross road (z down to -258): the server must accept those positions.
const assert = require('assert');
const { validateState, validateCart, WORLD } = require('../multiplayer/stateValidator');
const good = { x: -136, y: 0, z: -230, yaw: 0, anim: 'walk', char: 'girl', outfit: 0 };
assert.ok(validateState(good).ok, 'a player in the park is accepted');
assert.ok(validateState({ ...good, z: -257 }).ok, 'the far hedge is accepted');
assert.strictEqual(validateState({ ...good, z: -300 }).ok, false, 'far outside the world is still refused');
assert.ok(WORLD.minZ <= -258, 'the validator covers the game clamp');
assert.ok(validateCart({ act: 'pose', x: -140, z: -240, r: 0 }).ok, 'the hand cart can be pulled to the park');
// a rider high up on the ferris wheel (cabin top ~14.7 m) with a high seat index is accepted
const up = validateState({ ...good, x: -94, y: 14.7, z: -240, anim: 'sit', seat: 120 });
assert.ok(up.ok && up.state.seat === 120 && up.state.y === 14.7, 'a ferris-wheel rider high in the air keeps his seat index');
console.log('parkWorld: 6/6 tests run');
