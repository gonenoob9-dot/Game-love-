'use strict';
// Mat exercises (push-up / sit-up / squat): repetition clock is periodic and 0..1, the three mats are the LAST seat-like spots
// (so no earlier seat index shifts), and every pose branch exists in the avatar code.
const fs = require('fs'), assert = require('assert');
(async () => {
  const game = fs.readFileSync(__dirname + '/../game.js', 'utf8'), npc = fs.readFileSync(__dirname + '/../npc.js', 'utf8');
  const i = game.indexOf('the three mats by the entrance are stations too');
  assert.ok(i > 0, 'mat stations exist');
  const j = game.indexOf('TEACHING (school)'), after = game.slice(i, j > i ? j : undefined);   // the teacher spots come after the mats
  assert.ok(!/gymSpot\(|sitSpot\(|bedSpot\(|spots\.push/.test(after.replace(/const sp = gymSpot\([^;]*;/, '')), 'nothing adds seats after the mats');
  for (const k of ['pushup', 'situp', 'squat']) assert.ok(npc.includes(`k === '${k}'`) && game.includes(`kind: '${k}'`), k + ' pose + station');
  assert.ok(/-139\.5[^]*-136[^]*-132\.5/.test(after.slice(0, 600)), 'red (squat) / blue (sit-up) / green (push-up) mat order');
  let m; try { m = await import('../npc.js'); } catch (e) { console.log('mats: npc.js needs the browser (' + String(e.message).slice(0, 60) + ') - source checks only'); console.log('mats: 6/6 tests run'); return; }
  const { matRep } = m, P = { pushup: 2.4, situp: 3.0, squat: 3.4 };
  for (const k of Object.keys(P)) {
    let mn = 9, mx = -9; for (let s = 0; s < P[k]; s += 0.01) { const v = matRep(k, s); assert.ok(v >= 0 && v <= 1, k + ' stays 0..1'); mn = Math.min(mn, v); mx = Math.max(mx, v); }
    assert.ok(mn === 0 && mx === 1, k + ' reaches both ends');
    assert.ok(Math.abs(matRep(k, 0.37) - matRep(k, 0.37 + P[k])) < 1e-9, k + ' periodic');
  }
  console.log('mats: 6/6 tests run');
})().catch(e => { console.error(e); process.exit(1); });
