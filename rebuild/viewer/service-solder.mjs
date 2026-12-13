import * as T from 'three';

// STOP positions in viewer mm. Convert edit/wiring-map.csv endpoints
// from Blender (x,y,z) to (x,z,-y), then use the outside face of the
// actual solder land as the iron target. The loose end follows the lead
// out of its hole, which can be on either face of the board.
const main='MB-001', jack='JB-001', servo='SB-001', lamp='EXT-061';
const entries=[];
function joint(wire,owner,other,label,center,tipZ,land,pull,core='',tipXY=center) {
  const id = core ? wire+'-'+core : wire;
  // Approach the jack tabs from either side of the capacitor bracket.
  const approach = owner===lamp ? [0,1,.45] : owner==='JCK-13' ? [.4,0,-1] :
    owner==='JCK-35' ? [-.2,0,-1] : owner==='JCK-36' ? [.4,.3,-1] : owner===jack ? [0,0,1] : [0,0,-1];
  const axis = new T.Vector3(...approach).normalize().toArray();
  const tip = [tipXY[0],tipXY[1],tipZ];
  entries.push({id,wire,owner,other,label,center,axis,tip,land,pull,core});
}

// The main board comes away first. Each stereo lead is independently
// soldered, including the separate screen drain on the same cable.
joint('WIR-OUT-01',main,jack,'Left headphone feed · white',[-29.276,-29.113,-12.962],-11.882,'New main wire solder WIR-OUT-01',[-1,.45,-2.05]);
joint('WIR-OUT-02',main,jack,'Right headphone feed · blue',[-22.105,-9.415,-12.962],-11.882,'New main wire solder WIR-OUT-02',[-1,-.5,-2.05]);
joint('WIR-OUT-03',main,jack,'Headphone return · black',[-33.13,-6,-12.88],-12.78,'Audio solder WIR-OUT-03',[-1.25,.46,-1.6]);
joint('WIR-PWR-01',main,'JCK-35','Main supply · red',[-25.646,-26.28,-12.962],-11.942,'New main wire solder WIR-PWR-01',[.52,-1.15,-2.3]);
joint('WIR-PWR-08',main,servo,'Servo ground',[-24.097,-17.825,-12.962],-11.942,'New main wire solder WIR-PWR-08',[-.6,1.22,-2.2]);
joint('WIR-MIC-04',main,jack,'Microphone supply · orange',[5.28,.50,-12.88],-12.78,'Audio solder WIR-MIC-04',[.7,1.15,-1.8]);
joint('WIR-PB-02',main,jack,'Left preamp · white',[36.02,-5.94,-12.88],-12.79,'Audio solder PRE WHT',[-.75,1.05,-1.45],'WHT');
joint('WIR-PB-02',main,jack,'Right preamp · red',[32.99,-5.94,-12.88],-12.79,'Audio solder PRE RED',[-.12,1,-1.4],'RED');
joint('WIR-PB-02',main,jack,'Preamp shield drain',[30.1,-5.13,-12.88],-12.79,'Audio solder PRE SH',[.62,1.1,-1.4],'SH');

joint('WIR-PB-01',jack,'BAY-060','Left head lead · white',[-32.67,58.33,9.57],9.48,'Audio solder IN WHT',[1.25,.42,1.65],'WHT');
joint('WIR-PB-01',jack,'BAY-060','Right head lead · red',[-29.49,58.34,9.57],9.48,'Audio solder IN RED',[.96,-.2,1.38],'RED');
joint('WIR-PB-01',jack,'BAY-060','Head shield drain',[-32.76,55.15,9.57],9.48,'Audio solder IN SH',[1.16,.89,1.43],'SH');
joint('WIR-MIC-01',jack,'MIC-005','Microphone · red',[21.324,59.520,9.7],8.50,'Jack PCB solder MIC901 red',[.9,.45,2.24]);
joint('WIR-MIC-02',jack,'MIC-006','Microphone · black',[17.661,59.454,9.7],8.50,'Jack PCB solder MIC901 black',[-.24,1.15,2.2]);
joint('WIR-MIC-03',jack,'MIC-007','Microphone · white',[18.596,63.140,9.7],8.50,'Jack PCB solder MIC901 white',[.65,.42,2.36]);

// Break the indicator at its splices. Both jumper sections stay with
// the servo board and the anode and cathode stay with the indicator.
joint('WIR-901',lamp,servo,'Indicator anode · yellow',[19.05,61.76,-7.93],-8.15,'D901 solder • yellow lead splice',[.29,-1.08,.52],'',[19.35,61.722]);
joint('WIR-902',lamp,servo,'Indicator cathode · blue',[18.15,61.76,-7.93],-8.15,'D901 solder • blue lead splice',[-.51,-.92,.55],'',[17.85,61.722]);

joint('WIR-PWR-02',servo,'JCK-35','Servo supply · red',[-4.981,36.298,-9.68],-8.58,'Power solder • WIR-PWR-02 • b',[.81,-.74,-2.25]);
joint('WIR-PWR-07',servo,'SWT-002','Power switch return',[-11.168,40.928,-9.68],-8.58,'Power solder • WIR-PWR-07 • b',[-.66,.85,-2.15]);
joint('WIR-MTR-01',servo,'MTR-031','Motor supply · L601 pin 1',[-17.495,48.588,-9.76],-9.75,'Servo PCB solder L601 terminal 1',[-.52,-1.2,-1.36]);
joint('WIR-MTR-02',servo,'MTR-032','Motor return · L601 pin 4',[-17.664,44.631,-9.76],-9.75,'Servo PCB solder L601 terminal 4',[-.82,-.85,-1.27]);
joint('WIR-MTR-03',servo,'MTR-033','Speed winding · A',[19.094,35.793,-9.76],-9.75,'Servo PCB solder • WIR-MTR-03',[-.77,-.67,2.15]);
joint('WIR-MTR-04',servo,'MTR-033','Speed winding · B',[15.137,35.625,-9.76],-9.75,'Servo PCB solder • WIR-MTR-04',[.7,-.75,2.15]);

joint('WIR-PWR-03','JCK-35','BAT-022','Charge contact',[33.05,-55.95,-10.06],-9.58,null,[.55,.88,-1.86]);
joint('WIR-PWR-04','JCK-36','BAT-020','Switched battery positive',[33.8,-49.35,-10.06],-9.58,null,[.84,-.73,-1.73]);
joint('WIR-PWR-05','JCK-13','BAT-011','Battery negative',[33.57,-53.15,-9.43],-9.20,null,[-1.8,-.8,.51],'',[33.95,-53.15]);
joint('WIR-PWR-06','JCK-13','SWT-003','DC return to power switch',[33.57,-51.90,-9.43],-9.20,null,[-1.72,.7,-.7],'',[33.95,-51.90]);

export const solderJoints = entries;

// Mesh chunks with a shared metal or jacket finish are batched on load.
// Recover the original ranges using the same order as owner-geometry.mjs.
// A head cable with native shape keys keeps its pieces unmerged.
function chunks(part) {
  const source = [...part.data.meshes], result=[];
  for(const mesh of part.group.children) {
    const position = mesh.geometry?.attributes.position;
    if(!position) continue;
    const keyed = Boolean(mesh.geometry.userData.nativeDeformation);
    let offset=0;
    while(offset<position.count) {
      const i=source.findIndex(m=>m.m===mesh.userData.materialIndex && Boolean(m.deformation)===keyed);
      if(i<0) break;
      const [record]=source.splice(i,1);
      const count=record.p[1]/3;
      if(offset+count>position.count) break;
      result.push({mesh,position,record,offset,count});
      offset+=count;
    }
  }
  return result;
}

function ease(start,end,x) {
  const f=T.MathUtils.clamp((x-start)/(end-start),0,1);
  return f*f*(3-2*f);
}

// Touch only the points in the last free bend of each wire. Each core
// of a screened cable has its own exposed length ahead of the sleeve.
// Move the tinned end and insulation together. Keep the opposite land
// stationary and leave the two board jumpers on D901 undisturbed.
function bendLead(part,records,j) {
  const inverse=part.stopMatrix.clone().invert();
  const tip=new T.Vector3(...j.tip).applyMatrix4(inverse);
  const point=new T.Vector3(), delta=new T.Vector3();
  const {owner,core,pull}=j;
  const reach=owner===lamp ? 3.6 : core ? 3.35 : 7;
  const rigid=core ? .56 : owner===lamp ? .53 : 1.38;
  const turn=part.poses.stop.q.clone().invert();
  const bends=[];
  for(const {position,record,offset,count} of records) {
    const name=record.wireLand||'';
    if(name.includes('board jumper')) continue;
    if(core && !name.startsWith(j.wire+' '+core+' ')) continue;
    const points=[];
    for(let i=offset;i<offset+count;i++) {
      point.fromBufferAttribute(position,i);
      const distance=point.distanceTo(tip);
      if(distance>=reach) continue;
      const weight=1-ease(rigid,reach,distance);
      points.push(i,point.x,point.y,point.z,weight);
    }
    if(points.length) bends.push({position,points});
  }
  return progress=>{
    // Leads on the inside of the servo board withdraw into the deck.
    // Pull axially until clear of the hole before bending to the side.
    const out=ease(.57,.84,progress), side=ease(.73,.91,progress);
    const tab=owner===lamp || owner==='JCK-13';
    delta.set(pull[0]*(tab?out:side),pull[1]*(tab?out:side),pull[2]*(tab?side:out));
    delta.applyQuaternion(turn);
    for(const {position,points} of bends) {
      for(let k=0;k<points.length;k+=5) {
        const w=points[k+4];
        position.setXYZ(points[k],points[k+1]+w*delta.x,points[k+2]+w*delta.y,points[k+3]+w*delta.z);
      }
      position.needsUpdate=true;
    }
  };
}

// Desolder the native bead rather than just marking an intact joint.
// Some DC contacts share one mesh with several distinct solder blobs.
function bead(part,records,j) {
  const inverse=part.stopMatrix.clone().invert();
  const center=new T.Vector3(...j.center).applyMatrix4(inverse);
  const axis=new T.Vector3(...j.axis).transformDirection(inverse);
  const tab=j.owner===lamp || j.owner.startsWith('JCK');
  const shared=j.wire==='WIR-MTR-01'||j.wire==='WIR-MTR-02'||j.wire==='WIR-MIC-01';
  const boardDepth=j.owner===main ? -12.681 : j.owner===jack ? 9.394 : -9.368;
  const basePoint=tab ? center.clone().addScaledVector(axis,-.27) :
    new T.Vector3(j.center[0],j.center[1],boardDepth).applyMatrix4(inverse);
  const radius=tab ? .3 : j.core || j.land?.startsWith('Audio solder') ? .35 : .47;
  const source=records.find(c=>j.land ? c.record.wireLand===j.land : c.record.m===22);
  if(!source) return;
  const {mesh,position,offset,count}=source;
  const p=new T.Vector3(),points=[];
  for(let i=offset;i<offset+count;i++) {
    p.fromBufferAttribute(position,i);
    if(!j.land && p.distanceToSquared(center)>.61**2) continue;
    points.push(i,p.x,p.y,p.z);
  }

  const root=new T.Group();
  root.name='Solder · '+j.label;
  root.position.copy(basePoint);
  root.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),axis);
  mesh.add(root);
  const solder=new T.MeshStandardMaterial({color:0xc6cacf,roughness:.19,metalness:.79,side:T.DoubleSide});
  // The annular fillet wets the exposed copper land and leaves a clear
  // hole as it recedes. The original drill bore remains open underneath.
  const profile=[[.32,.03],[.38,.82],[.41,.91],[.51,.79],[.68,.36],[.85,.17],[.98,.13],[1,0]];
  const surface=new T.LatheGeometry(profile.map(([r,z])=>new T.Vector2(r*radius,z)),32);
  surface.rotateX(Math.PI/2);
  const meniscus=new T.Mesh(surface,solder);
  meniscus.userData.part=part;
  root.add(meniscus);
  if(!tab) {
    const annulus=new T.RingGeometry(.165,radius*1.08,32);
    const pad=new T.Mesh(annulus,new T.MeshStandardMaterial({color:0xb36832,metalness:.69,roughness:.39,side:T.DoubleSide}));
    pad.userData.part=part;
    root.add(pad);
  }
  const height=center.distanceTo(basePoint)+.075;
  // Keep a little tin on terminals shared with L601 or the mic bias lead.
  const seat=basePoint.clone();
  if(shared && j.owner===servo) seat.x-=.4;
  return progress=>{
    const heat=ease(.18,.48,progress), draw=ease(.48,.70,progress);
    const weight=draw*(shared ? .62 : tab ? .94 : 1);
    for(let k=0;k<points.length;k+=4) {
      const x=points[k+1],y=points[k+2],z=points[k+3];
      position.setXYZ(points[k],x+weight*(seat.x-x),y+weight*(seat.y-y),z+weight*(seat.z-z));
    }
    position.needsUpdate=true;
    root.visible=progress>0;
    meniscus.visible=draw<1;
    solder.roughness=.28-.21*heat;
    solder.emissive.setRGB(.13*heat,.073*heat,.022*heat);
    const wet=.85+.21*heat-.58*draw;
    meniscus.scale.set(wet,wet,height*(.78+.25*heat)*(1-draw));
  };
}

// Progress is an external function of joint ID, so undo, reassembly and
// replay are exact. A null argument restores every changed vertex. All
// edits live in the owners' frames and follow the parts to the bench.
export function createServiceSolder(parts) {
  const byId=new Map(parts.map(p=>[p.data.id,p])), slices=new Map(), active=new Map();
  function ranges(part) {
    if(!slices.has(part)) slices.set(part,chunks(part));
    return slices.get(part);
  }
  return progress=>{
    if(!progress && !active.size) return;
    for(const j of solderJoints) {
      const value=T.MathUtils.clamp(progress?.(j.id)||0,0,1);
      let entry=active.get(j.id);
      if(!entry) {
        if(!value) continue;
        const owner=byId.get(j.owner), wire=byId.get(j.wire);
        if(!owner?.loaded || !wire?.loaded) continue;
        const melt=bead(owner,ranges(owner),j);
        const flex=bendLead(wire,ranges(wire),j);
        active.set(j.id,entry={melt,flex});
      }
      if(entry.value===value) continue;
      entry.melt?.(value);
      entry.flex(value);
      entry.value=value;
    }
  };
}
