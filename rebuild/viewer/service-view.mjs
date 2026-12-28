import * as T from 'three';
import {fitBoxDistance} from './fit-camera.mjs';
import {createServiceTools} from './service-tools.mjs';
import {createServiceSolder,serviceLeadClearance} from './service-solder.mjs';
import {serviceMotion} from './service-session.mjs';

const point = () => new T.Vector3();
const upFor = direction => Math.abs(direction.y)>.85 ? new T.Vector3(0,0,1) : new T.Vector3(0,1,0);
const svg = (tag,root)=>{
  const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
  root.append(n);
  return n;
};

export function serviceView({$,stage,cam,parts,plan,session,select}) {
  const tools=createServiceTools(stage.scene), solder=createServiceSolder(parts);
  const markers=$('benchPins');
  const header=$('stage').querySelector('.stage-header');
  const removed=new Set(), rotation=new T.Quaternion(), displacement=point();
  let pins=[], isolated, inspected, close=false;
  const byId=plan.byId;
  const routeLeads=serviceLeadClearance(byId);
  const boxFor=item=>item.box??plan.bounds(item.ids);
  const chassis=plan.bounds(['MEC-001','EXT-010','EXT-020','BAY-010']);
  function updateRemoved() {
    removed.clear();
    for (const action of session.history) for (const id of action.ids) removed.add(id);
  }
  function fitBox(box,direction,margin=.76) {
    const camera=stage.camera;
    camera.up.copy(upFor(direction));
    const center=box.getCenter(point());
    const distance=Math.max(14,fitBoxDistance(box,direction,camera.up,camera.aspect,32,margin));
    cam.to(center.toArray(),center.clone().addScaledVector(direction,distance).toArray());
  }
  function overview() {
    close=false;
    const step=session.current();
    const direction=step?.camera??new T.Vector3(.2,.12,-1).normalize();
    // Small groups fit together. Include the surrounding chassis for the
    // first stages so the initial view keeps a recognisable orientation.
    const box=step && step.index>=6?step.workpiece.box.clone().expandByScalar(8):chassis.clone();
    for (const op of step?.items??[]) box.expandByPoint(op.target);
    fitBox(box,direction);
  }
  function detail(item) {
    if (!item) return overview();
    close=true;
    const camera=stage.camera;
    if (item.kind==='lift') {
      const view=plan.jobs[item.index].camera.clone();
      const up=upFor(view);
      const tilt=point().crossVectors(up,view).normalize();
      view.addScaledVector(tilt,.47).addScaledVector(up,.25).normalize();
      const box=boxFor(item).clone().expandByScalar(3);
      box.union(box.clone().translate(displacement.copy(item.axis).multiplyScalar(item.travel*.8)));
      return fitBox(box,view,.74);
    }
    const target=item.target.clone(), axis=item.axis;
    const up=upFor(axis), right=point().crossVectors(up,axis).normalize();
    camera.up.copy(up);
    // Keep the screwdriver flank, head and thread visible at the same
    // time. Looking straight down the shaft would hide the screw.
    const recess=item.key==='JCK-34'||item.key==='JCK-41'||item.key==='LCK-011';
    const dir=axis.clone().addScaledVector(right,recess?.22:-.69).addScaledVector(up,recess?-.60:-.29).normalize();
    const span=item.kind==='screw'?Math.max(14,item.spec.length*1.6+6):item.kind==='solder'?15:16;
    if(item.kind==='screw') target.addScaledVector(axis,item.spec.length*.39);
    if(item.key==='HINGE-010') {
      const box=boxFor(item).clone();
      box.union(box.clone().translate(displacement.copy(axis).multiplyScalar(109)));
      return fitBox(box,new T.Vector3(-.48,.04,1).normalize());
    }
    const distance=span/(2*Math.tan(16*Math.PI/180)*Math.min(1,camera.aspect));
    cam.to(target.toArray(),target.clone().addScaledVector(dir,distance).toArray(),.4);
  }
  function inspect(item) {
    inspected=item;
    if(!item) {isolated=null;return;}
    const key=item.kind==='solder'?item.joint.owner:null;
    isolated=new Set(key?[key,item.joint.wire]:item.ids);
    // Do not reinsert an optional adjuster that came out separately.
    if(item.kind==='lift') for(const id of item.ids) if(session.done.has(id)) isolated.delete(id);
    const axis=item.axis.clone(), up=upFor(axis);
    const side=point().crossVectors(up,axis).normalize();
    const dir=axis.addScaledVector(side,item.kind==='screw'?2.9:.54).addScaledVector(up,.25).normalize();
    if(item.kind==='solder') detail(item);
    else fitBox(plan.bounds([...isolated]),dir,.66);
  }
  function setPins(selected) {
    markers.replaceChildren();
    pins=[];
    const step=session.current();
    if(!step || isolated) return;
    const lines=svg('svg',markers);
    lines.setAttribute('aria-hidden','true');
    for (const item of step.items) {
      if (!session.allowed(item) || item.kind==='lift') continue;
      const button=document.createElement('button');
      button.type='button';
      button.textContent=item.number;
      button.title=item.title;
      button.setAttribute('aria-label','Locate '+item.title);
      button.setAttribute('aria-pressed',String(item===selected));
      button.dataset.key=item.key;
      button.onclick=()=>select(item,true);
      markers.append(button);
      pins.push({item,button,line:svg('line',lines),dot:svg('circle',lines)});
    }
  }
  function project(selected,hide) {
    markers.hidden=hide||isolated||!pins.length;
    if (markers.hidden) return;
    const w=markers.clientWidth,h=markers.clientHeight, camera=stage.camera;
    // Allow for wrapped camera controls and the caption on short screens.
    const top=Math.max(20,header.offsetTop+header.offsetHeight+18);
    const bottom=Math.max(top,h-$('benchCaption').offsetHeight-29);
    const used=[];
    for (const pin of pins) {
      const {item,button,dot,line}=pin;
      const pos=item.target.clone().project(camera);
      const x=(1+pos.x)*w/2,y=(1-pos.y)*h/2;
      const face=point().subVectors(camera.position,item.target).normalize().dot(item.axis);
      const hidden=pos.z>1||pos.z< -1||x<0||y<0||x>w||y>h||face<.025||(close&&item!==selected);
      button.hidden=hidden;
      line.style.display=dot.style.display=hidden?'none':'';
      if(hidden)continue;
      const sign=x>w/2?1:-1;
      let u=T.MathUtils.clamp(x+sign*(close?Math.min(134,w*.3):39),18,w-18);
      let v=T.MathUtils.clamp(y-(close?56:16),top,bottom);
      // Place crowded connector labels in the nearest open spot.
      const free=(a,b)=>used.every(([s,t])=>(s-a)**2+(t-b)**2>=30**2);
      if(!free(u,v)) {
        let best=Infinity,bx=u,by=v;
        for(let py=top;py<=bottom;py+=31)for(let px=18;px<=w-18;px+=31) {
          const d=(px-u)**2+(py-v)**2;
          if(d<best&&free(px,py)){best=d;bx=px;by=py;}
        }
        u=bx; v=by;
      }
      used.push([u,v]);
      button.style.transform='translate('+(u-13)+'px,'+(v-13)+'px)';
      for (const [name,value] of Object.entries({x1:x,y1:y,x2:u,y2:v})) line.setAttribute(name,value);
      dot.setAttribute('cx',x);
      dot.setAttribute('cy',y);
      dot.setAttribute('r',close?0:3.4);
    }
  }
  // Transport is stopped. Restore only the groups moved on the last
  // frame instead of evaluating the entire player's kinematics again.
  const originals=new Map();
  function restoreGroups() {
    for (const [group,rest] of originals) {
      group.position.copy(rest.position);
      group.quaternion.copy(rest.quaternion);
    }
    originals.clear();
  }
  function pose(item,p,back) {
    restoreGroups();
    const motion=item && serviceMotion(item,p);
    tools(isolated?null:item,p,motion,back);
    const held=session.done.has('lift:dc')&&!session.done.has('lift:dc-bracket');
    const park=motion?.park??(held?1:0);
    // Restore any parked buffers before the solder operator adjusts an end.
    if(!park)routeLeads(0);
    solder(id=>session.done.has('pad:'+id)?1:item?.joint?.id===id?p:0);
    if(park)routeLeads(park);
    const board=session.current()?.onBench;
    for(const part of parts) {
      const id=part.data.id;
      if(part.serviceSpec) {
        part.group.position.set(0,0,0);
        part.group.quaternion.identity();
      }
      part.group.visible=isolated?isolated.has(id):
        board ? board.has(id) && !session.done.has(id) :
        !part.accessory && !part.data.is_cassette && !removed.has(id);
    }
    if(!item || p===0 || isolated)return;
    displacement.copy(item.axis).multiplyScalar(motion.travel);
    if(item.radial)displacement.addScaledVector(item.radial,motion.side);
    rotation.setFromAxisAngle(item.axis,motion.angle);
    for (const id of item.ids) {
      const group=byId.get(id)?.group;
      if(!group?.visible)continue;
      originals.set(group,{position:group.position.clone(),quaternion:group.quaternion.clone()});
      // Rotate about the screw centre in world coordinates.
      group.position.sub(item.target).applyQuaternion(rotation).add(item.target).add(displacement);
      group.quaternion.premultiply(rotation);
    }
  }
  function atTool(e,item,p) {
    const rect=$('canvas').getBoundingClientRect(), a=item.target.clone();
    const m=serviceMotion(item,p);
    a.addScaledVector(item.axis,m.travel);
    if(item.radial)a.addScaledVector(item.radial,m.side);
    a.project(stage.camera);
    const x=rect.left+(1+a.x)*rect.width/2, y=rect.top+(1-a.y)*rect.height/2;
    return a.z>-1&&a.z<1&&Math.hypot(e.clientX-x,e.clientY-y)<Math.max(30,Math.min(rect.width,rect.height)*.095);
  }
  function leave() {
    restoreGroups();
    tools(null,0);
    for(const p of parts)if(p.serviceSpec) {
      p.group.visible=false;
    }
    routeLeads(0);
    solder(null);
    isolated=inspected=null;
    markers.replaceChildren();
    markers.hidden=true;
  }
  return {pose,project,atTool,setPins,detail,overview,inspect,updateRemoved,leave,
    get close(){return close;},refit(item){if(inspected)inspect(inspected);else if(close)detail(item);else overview();}};
}
