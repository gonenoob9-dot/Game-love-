'use strict';
// The school road and compound (x 64..144, z down to -196) must be inside the world the server accepts.
const assert = require('assert');
const { validateState, WORLD } = require('../multiplayer/stateValidator');
const base = { x: 104, y: 0, z: 0, yaw: 0, anim: 'walk', char: 'boy', outfit: 0 };
for (const [x, z] of [[104, 56], [104, -112], [100, -124], [90, -170], [128, -160], [140, -194]]) assert.ok(validateState({ ...base, x, z }).ok, `position ${x},${z} accepted`);
assert.ok(WORLD.minZ <= -196 && WORLD.maxX >= 144, 'validator covers the school');
const seated = validateState({ ...base, x: 98, z: -130.5, anim: 'sit', seat: 150 });
assert.ok(seated.ok && seated.state.seat === 150, 'a pupil at a school desk keeps his seat index');
console.log('schoolWorld: 8/8 tests run');
