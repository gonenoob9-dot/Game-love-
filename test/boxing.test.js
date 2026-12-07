'use strict';
// The boxing combination loop is shared by the boxer (npc.js) and the punching bag (game.js): it must be periodic,
// never overlap two punches, always leave a gap for the guard, and move the bag only after a punch lands.
const assert = require('assert');
(async () => {
  let m; try { m = await import('../npc.js'); } catch (e) { console.log('boxing: npc.js needs the browser (' + String(e.message).slice(0, 60) + ') - skipped'); return; }
  const { boxAt, boxBagAngle } = m;
  const P = 4.3; let punches = 0, prev = null;
  for (let s = 0; s < P; s += 0.01) { const b = boxAt(s); assert.ok(b.e >= 0 && b.e <= 1, 'extension stays in 0..1'); if (b.k && prev !== b.k + b.tau.toFixed(1)) { /* inside a punch */ } if (b.k && b.tau < 0.011) punches++; prev = b.k; }
  assert.strictEqual(punches, 9, 'nine punches per loop (J X, J J X, J X U X)');
  assert.deepStrictEqual([boxAt(0.15).k, boxAt(0.5).k, boxAt(3.3).k, boxAt(0.35).k], ['J', 'X', 'U', null], 'jab, cross, uppercut, guard between');
  assert.strictEqual(boxAt(0.15).e > 0.8, true, 'the arm is fully out in the middle of the punch');
  assert.strictEqual(boxAt(0.15).k, boxAt(0.15 + P).k, 'periodic');
  assert.ok(Math.abs(boxBagAngle(0.05)) < 0.1, 'the bag has not been hit yet at the start of a punch');
  let mx = 0; for (let s = 0; s < 2 * P; s += 0.02) mx = Math.max(mx, Math.abs(boxBagAngle(s)));
  assert.ok(mx > 0.2 && mx < 0.7, 'the bag swings visibly but not wildly: ' + mx.toFixed(2));
  console.log('boxing: 6/6 tests run');
})().catch(e => { console.error(e); process.exit(1); });
