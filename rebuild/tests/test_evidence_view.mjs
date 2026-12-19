import './test_setup.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseMasterList} from '../viewer/app-master-list.mjs';
import {partEvidence} from '../viewer/evidence.mjs';
import {registerSections,targetOutcome} from '../tools/targets.mjs';
import {evidenceSummary} from '../tools/confirmation.mjs';
const read = p=>readFileSync(p,'utf8');
const targetFile=JSON.parse(read('../edit/targets.json'));
const {checks,targets}=JSON.parse(read('../view/assessment-results.json'));
const summary=evidenceSummary({targetFile,checks});
const data=file=>JSON.parse(read(file).match(/<script type="application\/json" id="masterParts">([^<]+)<\/script>/)[1]);
const master=data('../view/index.html');
assert.deepEqual(master.evidence,summary);
if (process.env.PLAYER_OFFLINE_CHECK) assert.deepEqual(data(process.env.PLAYER_OFFLINE_CHECK).evidence,summary);
const rows=parseMasterList(master.csv);
for(const status of ['to make','modelled']){
 const group=rows.filter(r=>r.status===status);
 assert.equal(group.length,status==='to make'?10:577);
 assert(group.every(r=>r.confirmation_level===(status==='to make'?'0':'1')));
}
for(const id of ['P-0562','P-0571'])assert(rows.some(r=>r.piece===id && r.status==='to make' && !r.part_id));
const ids=entries=>new Set(entries.flatMap(t=>t.parts||[]));
const {comparisons,planned,sources}=registerSections(targetFile);
assert.equal(ids(targetFile.targets).size,146);
assert.equal(ids(planned).difference(ids([...comparisons,...sources])).size,73);
assert.equal(ids(comparisons).size,59);
const coverage = new Map();
const failures = {};
for (const variant of ['original','detailed']) {
  for(const [id,table] of Object.entries(summary.links)) {
    assert.equal(new Set(table[variant]).size,table[variant].length);
    const expected=targetFile.targets.filter(t=>(!t.variant || t.variant===variant) &&
      (t.parts?.includes(id) || (!t.role && checks.some(c=>c.target===t.id && (!c.variant || c.variant===variant) && c.parts.includes(id)))));
    const info=partEvidence(summary,id,variant);
    assert.deepEqual(info.entries.map(e=>e.id).sort(),expected.map(t=>t.id).sort());
    for(const t of info.entries) {
      const source=targetFile.targets.find(x=>x.id===t.id);
      assert.equal(t.type,source.class);assert.equal(t.basis,source.basis);
      assert.equal(t.result,source.role || targetOutcome(checks,t.id,variant).status);
      if(source.role)continue;
      assert(targets[t.id]);
      if (!coverage.has(id)) coverage.set(id,new Set());
      coverage.get(id).add(t.type);
      if(t.result==='fail') (failures[t.id]??=new Set()).add(id);
    }
  }
  const show=id=>partEvidence(summary,id,variant);
  for(const id of ['DRV-202','DRV-205','DRV-213']){
    assert.deepEqual(show(id).entries.filter(t=>t.result!=='planned').map(t=>t.id),['shaft.fr_gears']);
    assert(!show(id).mixed);
  }
  assert(show('CAM-010').mixed);
  assert(show('JCK-31').unverified && !show('JCK-31').classes.length);
  for(let i=101;i<=106;i++) assert(!show('RET-'+i).classes.length);
}
assert.equal(coverage.size,85);
assert.equal([...coverage.values()].filter(s=>s.size>1).length,31);
const front=['EXT-010','EXT-020','EXT-030','GRL-001'];
assert.deepEqual(Object.fromEntries(Object.entries(failures).map(([k,s])=>[k,[...s].sort()])),{
  'body.front_width':front,'body.depth_over_width':front,'lid.height_over_width':['EXT-030'],
  'window.left_margin':['EXT-030','EXT-031'],'flywheel.front_face_behind_pin_flange':['BAY-050','BAY-051','MEC-011']
});
assert(!summary.targets['cassette.left_wall_room_at_registered_width']);
assert(checks.some(c=>c.id==='cassette.left_wall_room_at_registered_width' && c.status==='fail' && !c.target));
console.log('85 compared parts, 31 mixed across variants, five failures. Planned and input-only values give no comparison credit.');
