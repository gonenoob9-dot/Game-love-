'use strict';
// Teaching lesson (school): the 4 teacher spots are the LAST seat-like spots (no earlier seat index shifts), a lesson lasts 2 minutes and pays $20 (2000 cents).
const fs = require('fs'), assert = require('assert');
const game = fs.readFileSync(__dirname + '/../game.js', 'utf8'), npc = fs.readFileSync(__dirname + '/../npc.js', 'utf8');
const i = game.indexOf('TEACHING (school)');
assert.ok(i > 0, 'teaching block exists');
assert.ok(/LESSON_SEC = 120, LESSON_PAY = 2000/.test(game), '2 minutes, $20');
const after = game.slice(i);
assert.ok(!/sitSpot\(|bedSpot\(|spots\.push/.test(after), 'nothing adds seats after the teacher spots');
assert.strictEqual((after.match(/gymSpot\('teach'/g) || []).length, 1, 'one teacher spot per classroom (mapped over schoolRooms)');
assert.ok(/schoolRooms\.push\(\{ cx, seats: spots\.slice\(sp0\) \}\)/.test(game), 'classroom desks are collected');
assert.ok(/k === 'teach'/.test(npc) && /endSit:/.test(npc), 'teacher pose + students can be told to leave');
assert.ok(/save\.money \+= LESSON_PAY/.test(game), 'pay goes through the shared wallet (save.money is delta-synced)');
console.log('teaching: 7/7 tests run');
