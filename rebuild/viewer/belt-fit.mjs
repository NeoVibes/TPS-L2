// Fit the two BLT-002 grooves to the simulated cam period of about 3.08 s.
// These are inferred pitch radii, not measured pulley dimensions. At the
// nominal 47.6 rad/s flywheel speed, small/large = (2π/3.08)/47.6/(12/30)/(13/44).
// The second constraint is the original 124.7683 mm loop, including the
// chords of its 36 and 150 segment wraps and both external tangents.
const small = 2.729000575, large = 7.525443425;
const nativeBelt = '02ce1173e9a814328c9dacce0cd6a9e3f103294f9f0e64380393074ca1ac5966';

// Clockwise from the upper tangent of the small pulley. Keep all native
// cross sections, UV seam duplicates, material groups and triangle indices.
function path(a,b,r,R) {
  const dx=a[0]-b[0], dy=a[1]-b[1], d=Math.hypot(dx,dy);
  const bearing=Math.atan2(dy,dx), arc=Math.acos((R-r)/d);
  return i=>{
    let angle,x,y;
    if(i<=36 || i===552) {
      angle=bearing+arc*(1-(i===552 ? 0 : i)/18);
      x=a[0]+r*Math.cos(angle); y=a[1]+r*Math.sin(angle);
    } else if(i>=219 && i<=369) {
      angle=bearing-arc-(2*Math.PI-2*arc)*(i-219)/150;
      x=b[0]+R*Math.cos(angle); y=b[1]+R*Math.sin(angle);
    } else {
      const t=i<219 ? (i-36)/183 : (552-i)/183;
      angle=bearing+(i<219 ? -arc : arc);
      x=a[0]-t*dx+(r+(R-r)*t)*Math.cos(angle);
      y=a[1]-t*dy+(r+(R-r)*t)*Math.sin(angle);
    }
    return {x,y,angle};
  };
}

function reshapeBelt(g,before,after) {
  const {position:p,normal:n,beltS:s}=g.attributes;
  const rings=[...new Set(s.array)].sort((a,b)=>a-b);
  const transforms=new Map();
  let length=0,prev;
  for(const [i,station] of rings.entries()) {
    const old=before(i), next=after(i), turn=next.angle-old.angle;
    if(prev) length+=Math.hypot(next.x-prev.x,next.y-prev.y);
    transforms.set(station,{old,next,c:Math.cos(turn),s:Math.sin(turn),length});
    prev=next;
  }
  for(let i=0;i<p.count;i++) {
    const {old,next,c,s:sn,length}=transforms.get(s.getX(i));
    const x=p.getX(i)-old.x,y=p.getY(i)-old.y,nx=n.getX(i),ny=n.getY(i);
    p.setXY(i,next.x+c*x-sn*y,next.y+sn*x+c*y);
    n.setXY(i,c*nx-sn*ny,sn*nx+c*ny);
    s.setX(i,length);
  }
}

function groove(g,[cx,cy],flywheel,delta) {
  const p=g.attributes.position;
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i)-cx, y=p.getY(i)-cy, z=p.getZ(i), r=Math.hypot(x,y);
    if(flywheel) {
      // Shift only the small running surface and its inner shoulder.
      if(!((Math.abs(r-1.95)<.001 && z>-11.46 && z<-10.84) ||
           (Math.abs(r-2.6)<.001 && Math.abs(z+10.7)<.001))) continue;
    } else {
      if(Math.abs(r-7.7)>.001 || z<-11.39 || z>-10.89) continue;
      // Clear the 0.5 mm belt's rounded edges in the deeper channel.
      p.setZ(i,z<-11.15 ? -11.405 : -10.895);
    }
    p.setXY(i,cx+x*(1+delta/r),cy+y*(1+delta/r));
  }
}

// The fitted upper tangent of BLT-002 needs 0.0543 mm of relief here.
// Preserve the post axis and tip height. Only the belt-facing half of
// the original THR-002 boss changes, by at most 0.08 mm.
function relieveThrustPost(g) {
  const {position:p,normal:n} = g.attributes;
  const index = g.index?.array;
  if (!index || !n || p.count !== 1376 || index.length !== 2736) return;
  // FNV-1a of decoded Float32 positions and indices in the two exports.
  // Leave custom geometry alone, even if its vertex count is unchanged.
  let hash = 2166136261;
  for (const a of [p.array,index]) {
    for (const b of new Uint8Array(a.buffer,a.byteOffset,a.byteLength)) hash = Math.imul(hash^b,16777619);
  }
  if ((hash>>>0) !== 0xac88cdb5 && (hash>>>0) !== 0xb0f1309b) return;
  const factor = .84;
  for (let i=0;i<p.count;i++) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    if (z<=-11.71 || y>=16.25 || Math.abs(Math.hypot(x-1.9,y-16.25)-.5)>.001) continue;
    p.setY(i,16.25+(y-16.25)*factor);
    const nx=n.getX(i), ny=n.getY(i)/factor, nz=n.getZ(i), length=Math.hypot(nx,ny,nz)||1;
    n.setXYZ(i,nx/length,ny/length,nz/length);
  }
}

// Call once on viewer parts before creating the transmission. The returned
// function fits the decoded geometries before bounds or materials are made.
// A custom replacement belt keeps its own path and drive ratios.
export function fitSecondaryBelt(parts) {
  const find=id=>parts.find(p=>p.data.id===id);
  const band=find('BLT-002'), fly=find('MEC-011'), middle=find('DRV-020');
  const belt=band?.data.belt;
  if(!fly || !middle || belt?.sourceMeshSha256!==nativeBelt || belt.rings!==552) return;
  const [a,b]=belt.contacts;
  const centre=c=>c.center_mm.map((v,k)=>v-band.data.poses.stop[0][k]);
  const before=path(centre(a),centre(b),a.pitch_radius_mm,b.pitch_radius_mm);
  const after=path(centre(a),centre(b),small,large);
  const speed=Object.fromEntries(Object.entries(a.signed_speed_mm_s).map(([mode,v])=>[mode,v*small/a.pitch_radius_mm]));
  const contacts=belt.contacts.map((c,i)=>{
    const r=i ? large : small;
    return {...c,pitch_radius_mm:r,signed_mm_per_radian_positive_axis:-r,signed_speed_mm_s:speed};
  });
  band.data={...band.data,belt:{...belt,contacts,mmPerDriverRadian:-small,
    modeledMismatchMmS:Object.fromEntries(Object.keys(speed).map(mode=>[mode,0]))}};
  return (id,g)=>{
    if(id==='THR-002') relieveThrustPost(g);
    if(id==='BLT-002') reshapeBelt(g,before,after);
    if(id==='MEC-011') groove(g,fly.data.spin.play.center,true,small-a.pitch_radius_mm);
    if(id==='DRV-020') groove(g,middle.data.spin.play.center,false,large-b.pitch_radius_mm);
  };
}
