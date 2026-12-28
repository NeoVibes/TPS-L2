import './test_setup.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseMasterList} from '../viewer/app-master-list.mjs';
import {partEvidence} from '../viewer/evidence.mjs';
import {targetOutcome} from '../tools/targets.mjs';
import {evidenceSummary, partsLedger} from '../tools/confirmation.mjs';
const read = p=>readFileSync(p,'utf8');
const targetFile=JSON.parse(read('../edit/targets.json'));
const {checks,targets,rows:results}=JSON.parse(read('../view/assessment-results.json'));
const summary=evidenceSummary({targetFile,checks});
const data=file=>JSON.parse(read(file).match(/<script type="application\/json" id="masterParts">([^<]+)<\/script>/)[1]);
const master=data('../view/index.html');
assert.deepEqual(master.evidence,summary);
if (process.env.PLAYER_OFFLINE_CHECK) assert.deepEqual(data(process.env.PLAYER_OFFLINE_CHECK).evidence,summary);
const rows=parseMasterList(master.csv);
for(const status of ['to make','modelled']){
 const group=rows.filter(r=>r.status===status);
 assert(group.length);
}
// Each row shows the level that was worked out for it. An accepted assessment may raise it.
for(const r of rows)assert.equal(r.confirmation_level,r.status==='modelled'?String(results[r.row_id].level):r.status==='to make'?'0':'',r.row_id);
for(const piece of (await partsLedger()).filter(p=>!p.partIds.length))assert(rows.some(r=>r.piece===piece.piece && r.status==='to make' && !r.part_id),piece.piece);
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
      if(!source.role)assert(targets[t.id]);
    }
  }
}
console.log('The page matches the lists. Planned and input-only values give no comparison credit.');
