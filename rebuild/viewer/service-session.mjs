import * as T from 'three';
import {screwSpecs} from './service-screws.mjs';
import {solderJoints,jointPlace} from './service-solder.mjs';
import {serviceOrder,clipRelease} from './service-order.mjs';

const v = a => a?.isVector3 ? a.clone() : new T.Vector3(...a);
const label = part => (part.data.name.split('•')[1]??part.data.name).split(';')[0].trim();
const headNames = {cross:'Crosshead',slot:'Slotted',hex:'Hex nut'};
const ease = x => (x=Math.max(0,Math.min(1,x)))*x*(3-2*x);

// Model coordinates are in millimetres. Make one operation for each
// fastener or wire end, even when several wires share the same owner.
export function servicePlan(parts) {
  const hardware = screwSpecs(parts), byId = new Map(parts.map(p=>[p.data.id,p]));
  const stages = serviceOrder(parts);
  const bounds = ids => {
    const box = new T.Box3();
    for (const id of ids) {
      const b=byId.get(id)?.data.authoritativeBounds;
      if (b) box.expandByPoint(v(b.min)).expandByPoint(v(b.max));
    }
    return box;
  };
  for (const part of parts) if(part.serviceSpec) {
    const stage=stages.find(s=>s.id===part.serviceStep);
    if (!stage)continue;
    hardware.set(part.data.id,part.serviceSpec);
    stage.screws.push(part.data.id);
  }
  const jointGroups = new Map(), wires = new Map();
  for (const joint of solderJoints) {
    const releasing = stages.find(s=>s.ids.includes(joint.owner));
    if (!releasing) throw Error('Missing service group for '+joint.owner);
    if (!jointGroups.has(releasing)) jointGroups.set(releasing,[]);
    jointGroups.get(releasing).push(joint);
    const carrier = stages.find(s=>s.ids.includes(joint.other));
    if (carrier) {
      if (!wires.has(carrier)) wires.set(carrier,new Set());
      wires.get(carrier).add(joint.wire);
    }
  }
  const jobs = [], byKey = new Map();
  for (const [index,stage] of stages.entries()) {
    const axis=v(stage.direction).normalize(), camera=v(stage.camera??stage.direction).normalize();
    const group = {index, title:stage.title, hint:stage.hint, id:stage.id, camera, items:[]};
    const add = item => {
      item.index = index;
      item.number = group.items.length+1;
      if (byKey.has(item.key)) throw Error('Repeated service operation '+item.key);
      byKey.set(item.key,item);
      group.items.push(item);
    };
    for (const id of [...stage.screws,...(stage.adjustments??[])]) {
      const spec=hardware.get(id);
      // Once the nut is off, the through screw slides out of smooth bores.
      // Account for the part of its tip visible beyond the nut during release.
      if (id==='VOL-061') {
        const shank=byId.get('VOL-060').data.authoritativeBounds;
        const overhang=Math.max(0,spec.head.z-shank.min[2]);
        spec.turns=(spec.length+overhang)/spec.pitch;
      }
      if (!spec) throw Error('Missing head for '+id);
      const optional=stage.adjustments?.includes(id)??false;
      const nut=spec.drive==='hex';
      const desc=label(byId.get(id)).replace(/\s+P?\d+(\.\d+)?\s*[×x]\s*\d+(\.\d+)?$/i,'');
      add({key:id, kind:'screw', ids:[id], title:desc, tool:headNames[spec.drive]+(nut?'':' driver'),
        detail:id+' · '+headNames[spec.drive]+(optional?' · Optional adjustment':byId.get(id).serviceSpec?' · Estimated fit':''),
        verb:nut?'Loosen nut':'Unscrew', reverse:nut?'Fit nut':'Tighten', optional, spec,
        axis:v(spec.axis).normalize(), target:v(spec.head), duration:.92+Math.min(2.7,spec.turns*.19)});
    }
    if (stage.id==='volume') {
      const shank=byKey.get('VOL-060');
      Object.assign(shank,{slide:true,verb:'Withdraw screw',reverse:'Insert screw',
        tool:'Crosshead driver',duration:1.6,detail:'VOL-060 · Straight through the mounting bores'});
    }
    for (const id of stage.clips??[]) {
      const box=bounds([id]), title=label(byId.get(id));
      const pin=id==='HINGE-010';
      const dir=id==='HINGE-010'?v([0,-1,0]):axis.clone();
      const target=box.getCenter(new T.Vector3());
      if (pin) target.addScaledVector(dir,Math.abs(box.getSize(new T.Vector3()).dot(dir))*.5);
      add({key:id, kind:'clip', ids:[id], title, detail:id+' · '+(pin?'Pin':'Retainer'),
        tool:'Fine tweezers', verb:pin?'Pull pin':'Remove clip', reverse:pin?'Insert pin':'Refit clip',
        axis:dir,target,radial:v(clipRelease(id)),travel:pin?109:8,duration:pin?1.8:1.12});
    }
    for (const joint of jointGroups.get(stage)??[]) {
      const {axis,center}=jointPlace(joint,byId.get(joint.owner).data);
      add({key:'pad:'+joint.id,kind:'solder',joint,ids:[],title:joint.label,
        detail:joint.id+' · '+joint.owner,verb:'Desolder',reverse:'Resolder',tool:'Iron & copper braid',
        axis,target:center,duration:1.85});
    }
    if (stage.id==='volume') {
      // This is a subassembly in the tray. No second board lift is needed.
      group.workpiece=byKey.get('lift:main');
      if (!group.workpiece) throw Error('Volume fixing requires the main board');
      group.onBench=new Set(group.workpiece.ids);
      for(const key of ['MB-001','VOL-030','VOL-060','VOL-061'])
        if (!group.onBench.has(key)) throw Error('Missing from lifted main board: '+key);
      group.finish=group.items.at(-1);
      jobs.push(group);
      continue;
    }
    const ids=[...new Set([...stage.ids,...(wires.get(stage)??[])])];
    const box=bounds(stage.ids), target=box.getCenter(new T.Vector3());
    const travel=T.MathUtils.clamp(box.getSize(new T.Vector3()).length()*.38,12,62);
    add({key:'lift:'+stage.id,kind:'lift',ids,title:stage.title,detail:'Assembly',verb:'Lift off',
      reverse:'Refit',tool:'Lift assembly',axis,target,travel,box,duration:['dc','dc-bracket'].includes(stage.id)?2.9:1.15});
    group.workpiece=group.finish=group.lift=group.items.at(-1);
    jobs.push(group);
  }
  return {jobs,byKey,hardware,byId,bounds};
}

// A detached part cannot be operated underneath a different assembly.
// Work within a stage is free-order except for the captive volume screw.
export function serviceSession(plan) {
  const history=[], done=new Set();
  const current=()=>plan.jobs.find(s=>!done.has(s.finish.key));
  function allowed(item) {
    const step=current();
    if (!item || !step || done.has(item.key) || item.index!==step.index) return false;
    if (item.kind==='lift') return step.items.every(x=>x===item || x.optional || done.has(x.key));
    if (item.key==='VOL-060' && plan.byKey.has('VOL-061')) return done.has('VOL-061');
    return true;
  }
  const next = ()=>current()?.items.find(x=>!x.optional && allowed(x));
  function complete(item) {
    if (!allowed(item)) return false;
    history.push(item);
    done.add(item.key);
    return true;
  }
  function undo() {
    const last=history.pop();
    if (last) done.delete(last.key);
    return last;
  }
  return {current,allowed,next,complete,undo,history,done,
    reset(){history.length=0;done.clear();}};
}

// Right-hand thread. During engagement a complete revolution advances
// by precisely one pitch. Only a fully free screw can lift clear.
export function serviceMotion(item,value) {
  const p=T.MathUtils.clamp(value,0,1);
  if (item.kind==='screw') {
    if (item.slide) return {angle:0,turns:0,travel:(item.spec.length+3)*ease((p-.13)/.87)};
    const turns=item.spec.turns*ease((p-.13)/.68);
    const lift=ease((p-.81)/.19)*(item.spec.headDiameter+3);
    return {angle:turns*2*Math.PI, travel:item.spec.pitch*turns+lift, turns};
  }
  if (item.kind==='clip') return {angle:0,travel:ease((p-.49)/.51)*item.travel,side:ease((p-.25)/.24)};
  // The solder joints must be free before lifting the jack. Move the
  // wire ends first, wait until both foot screws and the bracket are out,
  // then let them settle. Undo follows exactly the same path backwards.
  if (item.key==='lift:dc') return {angle:0,park:ease(p/.48),travel:ease((p-.48)/.52)*item.travel};
  if (item.key==='lift:dc-bracket') return {angle:0,park:1-ease((p-.52)/.48),travel:ease(p/.52)*item.travel};
  if (item.kind==='lift') return {angle:0,travel:ease(p)*item.travel};
  return {angle:0,travel:0};
}
