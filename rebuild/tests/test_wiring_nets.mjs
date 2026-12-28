import './test_setup.mjs';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {openModel, pair, json, tri, tree, touching} from './wiring_geometry.mjs';
import {contactGraph, groups} from './electrical_graph.mjs';
import {createOperatingState, powerSource, batteryReleasePosition, updateJack, isTapeMoving} from '../viewer/operating-state.mjs';
import {operationIndicatorOn} from '../viewer/operation-indicator.mjs';

// Packed copper can contain a triangle with two coincident vertices.
// Check separation with overlapping boxes, contact at a tip and a real crossing.
const face = (...p) => tri(p.map(([x,y])=>new Vector3(x,y,0)));
const segment = face([0,0],[2,2],[2,2]);
const gap = face([.1,1.1],[.1,1.6],[.6,1.6]);
assert(!touching(gap,segment) && !touching(segment,gap));
assert(!touching(segment,face([0,1],[1,2],[1,2])));
assert(touching(segment,face([0,2],[2,0],[2,0])));
assert(touching(segment,face([2,2],[3,3],[3,2])));
assert(touching(segment,face([1,0],[1,2],[2,1])));

const {components, terminals, positivePad} = json('tests/reference/electrical-nets.json');
const aliases = {
  'IC601.1':'R611,IC601 2', 'R611.1':'R611,IC601 2',
  'R611.2':'R611,THP601 1', 'THP601.2':'R611,THP601 1',
  'C607.2':'R612,C607 2', 'R612.2':'R612,C607 2',
};
function location(ref,pin) {
  const [,prefix,num] = ref.match(/^([A-Z]+)(\d+)$/);
  const owner = {C:'CAP',R:'RES',IC:num==='601'?'IC':'MB',Q:'TR',D:'DIO',THP:'THP'}[prefix];
  const part = owner ? owner+'-'+num : {
    RV601:['SVR-613','SVR-612','SVR-614'],
    S801:['HLT-011','HLT-012','HLT-013','HLT-014','HLT-015','HLT-016'],
    J801:['JCK-21','JCK-11','JCK-22','JCK-24','JCK-12','JCK-23'],
  }[ref][pin-1];
  const land = num[0]==='6' ? 'Servo PCB solder '+(aliases[ref+'.'+pin] || ref+' '+pin) :
    num[0]==='8' ? 'Jack PCB solder '+ref+' terminal '+pin : 'New main solder '+ref+' pin'+pin;
  return {part,land};
}
const pins = Object.entries(components).flatMap(([ref,nets])=>nets.map((net,i)=>({ref,net,...location(ref,i+1)})));
const center = mesh => mesh.box.getCenter(new Vector3());
const flat = mesh => mesh.ts || [...flat(mesh.l),...flat(mesh.r)];
function checkControls({get,model},nodes) {
  const arc = get('SVR-601','','resistive arc');
  for (const id of ['SVR-611','SVR-613','SVR-614']) assert(pair(get(id),arc),id+' must contact RV601 track');
  for (const [ch,base] of [['left','VOL-01'],['right','VOL-02']]) {
    const track = model.controls['volume-'+ch].parts[base+'9'];
    const film = get(base+'0','','resistor film');
    const collectors = nodes.filter(n=>n.id===base+'0');
    const pick = suffix => collectors.find(c=>c.neighbors.some(t=>t.id===base+suffix)).mesh;
    const hot=pick('6'), cold=pick('7'), slider=pick('8');
    assert(pair(hot,film) && pair(cold,film) && !pair(slider,film),ch+' volume track terminals');
    const travel = center(hot).sub(center(cold));
    let prev = -Infinity;
    for (const sample of track.samples) {
      const delta = new Vector3(...sample.position).sub(new Vector3(...track.restPosition));
      const wiper = tree(flat(get(base+'9')).map(t=>tri(t.pts.map(p=>p.clone().add(delta)))));
      assert(pair(wiper,film) && pair(wiper,slider),ch+' wiper loses contact at '+sample.value);
      const position = center(wiper).dot(travel);
      assert(position>prev,ch+' wiper travels toward ground as volume rises');
      prev = position;
    }
  }
}
function checkPolarity({get},byLand) {
  for (const [ref,pin] of Object.entries({...positivePad,D601:2,D602:2})) {
    const {part,land} = location(ref,pin);
    const material = ref.startsWith('D') ? 'cathode band' : +ref.slice(1)<600 ? 'negative stripe' : 'positive mark';
    const mark = center(get(part,'',material));
    const dist = key => {
      const p = center(byLand.get(key).mesh);
      return Math.hypot(p.x-mark.x,p.y-mark.y);
    };
    const closer = dist(land)<dist(location(ref,3-pin).land);
    assert.equal(closer,material!=='negative stripe',ref+' '+material+' orientation');
  }
}
function verify(model) {
  const {nodes,edges} = contactGraph(model);
  const issues = new Set();
  const fixed = nodes.filter(n=>n.axis==='fixed');
  const byLand = new Map(fixed.map(n=>[n.land,n]));
  const seen = new Set();
  for (const {part,land} of pins) {
    const pad = byLand.get(land);
    assert(pad,land+' missing');
    const contacts = pad.neighbors.filter(n=>n.id===part);
    if (!contacts.length) issues.add(land+' missing '+part);
    for (const lead of contacts) {
      if (seen.has(lead)) issues.add(part+' touches multiple pads through one lead at '+land);
      seen.add(lead);
    }
  }
  // Passive terminals and chip leads are identified separately even on shared holes.
  assert.equal(pins.length,258);
  checkControls(model,nodes);
  checkPolarity(model,byLand);
  // C901 has an isolated can end and two wires leaving the opposite seal.
  // Its negative sector faces the lead routed to the DC centre pin.
  const stripe = center(model.get('CAP-901','','negative stripe'));
  const leads = nodes.filter(n=>n.id==='CAP-901' && n.neighbors.length);
  assert.equal(leads.length,2,'C901 must have two connected leads');
  const end = model.get('CAP-901','','end seal').box;
  const exits = leads.map(n=>{
    const seal = flat(n.mesh).flatMap(t=>t.pts).filter(p=>p.y<end.min.y+.15 && p.y>end.min.y-.05 && p.x<end.max.x+.17);
    assert(seal.length,'C901 lead does not exit the seal');
    return {n,x:seal.reduce((sum,v)=>sum+v.x,0)/seal.length};
  }).sort((a,b)=>a.x-b.x);
  assert(stripe.x<exits[0].x && exits[0].n.neighbors.some(n=>n.id==='JCK-13'),'C901 negative stripe and lead');
  assert(exits[1].n.neighbors.some(n=>n.id==='JCK-35'),'C901 positive lead');
  for (const [id,color] of [['WIR-MTR-01','red'],['WIR-MTR-02','black']])
    assert(model.get(id,'','insulation • '+color),id+' sleeving');
  const lift = batteryReleasePosition(model.parts.get('JCK-36').meshes.flatMap(c=>c.deformation?.targets||[])
    .find(t=>t.plug?.accessory==='adapter').plug);
  const reference = new Map([...pins.map(p=>[p.land,p.net]),...Object.entries(terminals)]);
  for (const n of fixed) if (n.land && /solder|formed joint/.test(n.land)) {
    assert(reference.has(n.land), 'Unclassified pad '+n.land);
  }
  let states=0;
  const all = [];
  for (const mode of ['stop','play','ff','rew']) for (const hp of ['out','A','B'])
    for (const dc of ['out','DC IN']) for (const cells of [false,true])
      for (const tone of [0,1]) for (const hotline of [0,1])
        all.push({fixed:true,mode,hp,dc,cells,tone,hotline});
  for (const state of all) {
    const {mode,hp,dc,cells,tone,hotline}=state;
    const active=n=>state[n.axis]===n.value;
    const actual=groups(), expected=groups();
    for (const [a,b] of edges) if (active(a)&&active(b)) actual.join(a,b);
    if (mode!=='stop') expected.join('common','negative');
    if (dc==='out') expected.join('battery-3V','AA-positive');
    for (const ch of [1,2]) {
      if (!tone) expected.join(ch+'-tone',ch+'-tone-switch');
      expected.join(ch+'-pre-input',hotline?'hotline-mix':ch===1?'head-L':'head-R');
    }
    const chosen = nodes.filter(active);
    const byId = new Map();
    for (const n of chosen) {
      if (!byId.has(n.id)) byId.set(n.id,[]);
      byId.get(n.id).push(n);
    }
    const physical = new Map(), schematic = new Map();
    function match(n,net,key) {
      assert(n, 'Missing terminal '+key);
      const a=actual.root(n), b=expected.root(net);
      const sameNet=schematic.get(b), sameMetal=physical.get(a);
      if (sameNet && sameNet.a!==a) issues.add('Open '+net+' at '+key+' vs '+sameNet.key);
      if (sameMetal && sameMetal.b!==b) issues.add('Short '+net+' at '+key+' to '+sameMetal.key);
      if (!sameNet) schematic.set(b,{a,key});
      if (!sameMetal) physical.set(a,{b,key});
    }
    const liveLand = new Map(chosen.filter(n=>n.land).map(n=>[n.land,n]));
    for (const [key,net] of reference) {
      if (key.includes(' ')) match(liveLand.get(key),net,key);
      else for (const n of byId.get(key) ?? assert.fail('Missing part '+key)) match(n,net,key);
    }
    if (cells) for (const [id,neg,pos] of [['AA-001','cell-link','AA-positive'],['AA-002','negative','cell-link']]) {
      const ends=byId.get(id).filter(n=>/nickel/.test(n.mat)).sort((a,b)=>center(a.mesh).x-center(b.mesh).x);
      assert.equal(ends.length,2);
      match(ends[0],neg,id+' negative');
      match(ends[1],pos,id+' positive');
    }
    if (dc!=='out') {
      match(byId.get('AC31-011')[0],'battery-3V','DC barrel');
      match(byId.get('AC31-012')[0],'negative','DC centre');
    }
    if (hp!=='out') {
      const plug = byId.get('MDR-025').sort((a,b)=>center(a.mesh).y-center(b.mesh).y);
      const socket = hp==='A'?'J801-1':'J801-2';
      assert.equal(plug.length,3);
      match(plug[0],socket+'-L',hp+' tip');
      match(plug[1],socket+'-R',hp+' ring');
      match(plug[2],'common',hp+' sleeve');
    }
    // Each of the two capacitor leads must reach a different side of CNJ901.
    const nets = id => new Set(byId.get(id).map(n=>physical.get(actual.root(n))?.b).filter(Boolean));
    assert.deepEqual(nets('CAP-901'),new Set([expected.root('negative'),expected.root('battery-3V')]));
    assert.deepEqual(nets('MTR-033'),new Set(['motor-fg-other','motor-fg-IC1']));
    const op=createOperatingState({mode,cells,tapePosition:.5});
    updateJack(op,{shown:dc,insertion:dc==='out'?0:1},lift);
    const source=dc!=='out'?'DC IN':cells?'AA':null;
    assert.equal(powerSource(op),source);
    assert.equal(operationIndicatorOn(op),!!source && mode!=='stop');
    assert.equal(isTapeMoving(op),!!source && mode!=='stop');
    states++;
  }
  assert.equal(states,192);
  assert.deepEqual([...issues],[],model.tag+' electrical mismatches');
  console.log(model.tag+': '+pins.length+' component connections, '+reference.size+' reference points, '+states+' switch, source and plug combinations passed.');
}
for (const packed of [false,true]) verify(openModel(packed));
