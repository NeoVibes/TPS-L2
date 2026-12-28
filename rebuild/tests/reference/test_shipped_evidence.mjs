// What the shipped targets say about a few of the shipped parts. An edited kit may change any of it.
import '../test_setup.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {partEvidence} from '../../viewer/evidence.mjs';
import {evidenceSummary} from '../../tools/confirmation.mjs';
const read = p => JSON.parse(readFileSync(p, 'utf8'));
const {checks} = read('../view/assessment-results.json'), summary = evidenceSummary({targetFile: read('../edit/targets.json'), checks});
for (const variant of ['original', 'detailed']) {
  const show = id => partEvidence(summary, id, variant);
  for (const id of ['DRV-202', 'DRV-205', 'DRV-213']) {
    assert.deepEqual(show(id).entries.filter(t => t.result !== 'planned').map(t => t.id), ['shaft.fr_gears']);
    assert(!show(id).mixed);
  }
  assert(show('CAM-010').mixed);
  assert(show('JCK-31').unverified && !show('JCK-31').classes.length);
  for (let i = 101; i <= 106; i++) assert(!show('RET-' + i).classes.length);
}
assert(!summary.targets['cassette.left_wall_room_at_registered_width']);
assert(checks.some(c => c.id === 'cassette.left_wall_room_at_registered_width' && !c.target));
console.log('The shipped parts named here carry the evidence they shipped with.');
