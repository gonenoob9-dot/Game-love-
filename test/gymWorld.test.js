'use strict';
// The cross road now runs north past z 123 to the fitness club (z up to ~250): the server must accept those positions.
const assert = require('assert');
const { validateState, validateCart, WORLD } = require('../multiplayer/stateValidator');
const base = { x: -136, y: 0, z: 100, yaw: 0, anim: 'walk', char: 'girl', outfit: 0 };
for (const z of [123, 160, 209, 235, 250, 261]) assert.ok(validateState({ ...base, z }).ok, `z ${z} accepted`);
assert.strictEqual(validateState({ ...base, z: 400 }).ok, false, 'far outside the world is still refused');
assert.ok(WORLD.maxZ >= 262, 'the validator covers the game clamp');
assert.ok(validateCart({ act: 'pose', x: -136, z: 200, r: 0 }).ok, 'the cart can be pulled to the gym road');
const bench = validateState({ ...base, z: 236.2, x: -141, anim: 'sit', seat: 190 });
assert.ok(bench.ok && bench.state.seat === 190, 'a gym-goer on a bench keeps his seat index');
// workout stations are seat-like spots, so the existing seat sync carries them (anim sit + seat index); a high index near the end of the list is fine
for (const seat of [200, 215, 240]) assert.ok(validateState({ ...base, x: -146, z: 239.7, anim: 'sit', seat }).ok, 'a gym station seat ' + seat + ' is accepted');
console.log('gymWorld: 12/12 tests run');
