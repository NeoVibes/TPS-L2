import {BufferAttribute, Vector3} from 'three';

// The detailed cassette's front run passes the pressure pad and capstan,
// then wraps over the rubber pinch roller on its way to the right guide.
// Coordinates are cassette-local millimetres. Preserve the baked corner
// wraps and pack tangents, including all their morph targets.
const headY = -10.3, capstanY = 13.7, capstanX = 20.5, guideY = 29.55;
const padHalfWidth = 2.75, springHalfWidth = 9.55;
const free = 22.42, engaged = 22.1, thickness = .035;
const outer = 21.186, padFront = 20.9;
// Small clearances accommodate the facets on the spinning surfaces.
const shaft = 1 + .001, tyre = 4.5 + .004, nip = shaft + thickness;
const stations = [headY-padHalfWidth, headY, headY+padHalfWidth,
  ...Array.from({length:141}, (_,i)=>capstanY+i*.025)];

// Follow the solved axle through engagement, cue, review and release.
// Spin around that axle must have no influence on the ribbon shape.
export function pinchContact(roller, seated) {
  if (!seated || !roller?.reference) return null;
  const p = roller.reference.center.clone().multiply(roller.group.scale)
    .applyQuaternion(roller.baseQ).add(roller.baseP);
  const x = p.x, y = p.y-2.85;
  const d = Math.hypot(x-capstanX,y-capstanY);
  const angle = Math.atan2(y-capstanY,x-capstanX);
  const entry = angle - Math.acos(Math.min(1,(nip+tyre)/d));
  const exit = Math.atan2(y-guideY,x-outer) + Math.acos(tyre/Math.hypot(x-outer,y-guideY));
  if (entry <= exit) return null; // The unloaded span clears the roller.
  return {x,y,d,angle,entry,exit};
}

// The roller and capstan axes end up 5.4 mm apart in PLAY. The rubber
// therefore flattens at the nip. Clip only this contact patch, in the
// rotating mesh's own frame, starting from the round tread each time.
const roundTyres = new WeakMap();
export function pressTyre(mesh, roller, contact) {
  const g = mesh.geometry;
  let rest = roundTyres.get(g);
  if (!contact || contact.d >= nip+tyre) {
    if (rest) {
      g.attributes.position.copyArray(rest.array);
      g.attributes.position.needsUpdate = true;
      roundTyres.delete(g);
    }
    return;
  }
  if (!rest) {
    rest = g.attributes.position.clone();
    roundTyres.set(g, rest);
  }
  const {angle,d} = contact;
  const normal = new Vector3(Math.cos(angle),Math.sin(angle),0)
    .applyQuaternion(roller.group.quaternion.clone().invert());
  const hub = roller.reference.center, pos = g.attributes.position;
  const plane = normal.dot(hub) - d + nip + .004;
  for (let i=0;i<rest.count;i++) {
    const x=rest.getX(i), y=rest.getY(i), z=rest.getZ(i);
    const shift=Math.max(0, plane - x*normal.x - y*normal.y - z*normal.z);
    pos.setXYZ(i,x+shift*normal.x,y+shift*normal.y,z+shift*normal.z);
  }
  pos.needsUpdate=true;
}

// Offset curves for the two ribbon faces. Follow a capstan arc, the
// common tangent (a short flat when compressed), a roller arc, then
// the tangent out to the guide. Keep the thickness around both bends.
function outletCurve(contact, inset) {
  const end = outer-inset, a = nip-inset, r = tyre+inset;
  if (!contact) return y => capstanX+a+(end-capstanX-a)*(y-capstanY)/(guideY-capstanY);
  const {x,y,d,angle,entry,exit} = contact;
  const start = d >= nip+tyre ? entry : angle-Math.acos((d-a)/r);
  const shaftEnd = capstanY+a*Math.sin(entry);
  const wrapStart = y-r*Math.sin(start), wrapEnd = y-r*Math.sin(exit);
  const sine = Math.sin(entry), cosine = Math.cos(entry);
  return station => {
    if (station <= shaftEnd) return capstanX+Math.sqrt(a*a-(station-capstanY)**2);
    if (station <= wrapStart) return capstanX+(a-(station-capstanY)*sine)/cosine;
    if (station <= wrapEnd) return x-Math.sqrt(r*r-(station-y)**2);
    return end+(guideY-station)*Math.tan(exit);
  };
}

// Insert the same cross sections on the four long faces. Interpolate
// every attribute so the GPU can still blend any two adjacent pack sizes.
function divideSpan(g, stations, minSpan) {
  const pos = g.attributes.position, ix = g.index.array;
  const vertices = [], index = [];
  function add(a,b,y) {
    const t = (y - pos.getY(a)) / (pos.getY(b) - pos.getY(a));
    vertices.push({a,b,t,y});
    return pos.count + vertices.length - 1;
  }
  for (let i=0; i<ix.length;) {
    let [a,b,c] = [ix[i],ix[i+1],ix[i+2]], d = ix[i+5];
    if (Math.abs(pos.getY(c)-pos.getY(a)) < minSpan || ix[i+3] !== a || ix[i+4] !== c) {
      index.push(a,b,c);
      i+=3;
      continue;
    }
    if (Math.abs(pos.getY(b)-pos.getY(a)) < 1) [a,b,c,d] = [b,c,d,a];
    const cuts = pos.getY(a)<pos.getY(b) ? stations : [...stations].reverse();
    let left = a, right = d;
    for (const y of cuts) {
      const l = add(a,b,y), r = add(d,c,y);
      index.push(left,l,r, left,r,right);
      left=l; right=r;
    }
    index.push(left,b,c, left,c,right);
    i+=6;
  }
  if (!vertices.length) return null;
  function extend(attr) {
    const n=attr.itemSize, array=new attr.array.constructor((attr.count+vertices.length)*n);
    array.set(attr.array);
    let j=attr.array.length;
    for (const {a,b,t} of vertices) for (let k=0;k<n;k++)
      array[j++]=attr.array[n*a+k]*(1-t)+attr.array[n*b+k]*t;
    return new BufferAttribute(array,n,attr.normalized);
  }
  for (const [name,attr] of Object.entries(g.attributes)) g.setAttribute(name,extend(attr));
  for (const name of Object.keys(g.morphAttributes)) g.morphAttributes[name]=g.morphAttributes[name].map(extend);
  g.setIndex(index);
  const updated=g.attributes.position;
  return vertices.map(({y},j)=>({i:pos.count+j, x:updated.getX(pos.count+j), y}));
}
function ribbonContact(g) {
  const points=divideSpan(g,stations,70);
  if (!points) return null;
  const updated=g.attributes.position;
  const normals=g.attributes.normal;
  return (face, seated, contact) => {
    const outside=outletCurve(contact,0), inside=outletCurve(contact,thickness);
    for (const {i,x,y} of points) {
      const inset = x < outer-thickness/2 ? thickness : 0;
      let value = x+face-outer;
      if (y >= capstanY) {
        value = seated ? (inset ? inside : outside)(y)
          : x+(free-outer)*(guideY-y)/(guideY-headY-padHalfWidth);
      }
      updated.setX(i,value);
      // Follow the bend with the two broad faces. The thin top and
      // bottom edges retain their axial normals.
      if (y>=capstanY && Math.abs(normals.getX(i))>.5) {
        const curve=inset ? inside : outside;
        const slope=seated ? (curve(y+.001)-curve(y-.001))/.002
          : (outer-free)/(guideY-headY-padHalfWidth);
        const nx=Math.sign(normals.getX(i))/Math.hypot(1,slope);
        normals.setXYZ(i,nx,-nx*slope,0);
      }
    }
    normals.needsUpdate=true;
    updated.needsUpdate=true;
  };
}

export function installContact(mesh, spec) {
  const kind=spec.features?.[0]?.kind;
  let apply;
  if (kind==='tape_ribbon') apply=ribbonContact(mesh.geometry);
  if (kind==='pressure_pad') apply=face=>{ mesh.position.x=face-thickness-padFront; };
  if (kind==='pad_spring') {
    // The original leaf has bevels at its ends and no interior sections.
    const cuts = [-8,-7,-6,-5,-4,-2.75,0,2.75,4,5,6,7,8].map(d=>headY+d);
    divideSpan(mesh.geometry,cuts,15);
    const pos=mesh.geometry.attributes.position, rest=pos.array.slice();
    // A shallow bow between the anchors, with a flat seat behind the felt.
    const weights=Array.from({length:pos.count},(_,i)=>{
      const t=Math.max(0,(Math.abs(pos.getY(i)-headY)-padHalfWidth)/(springHalfWidth-padHalfWidth));
      return 1-t*t*(3-2*t);
    });
    apply=face=>{
      for(let i=0;i<pos.count;i++) pos.setX(i,rest[3*i]+weights[i]*(face-thickness-padFront+.20));
      pos.needsUpdate=true;
      mesh.geometry.computeVertexNormals();
    };
  }
  if (!apply) return;
  let previous, wasSeated, lastContact;
  mesh.userData.followHead=(retreat,seated,contact=null)=>{
    // The spring can push the pad only as far as its free position.
    const face=seated ? Math.min(free,engaged+Math.max(0,retreat)) : free;
    if (previous===face && wasSeated===seated &&
        lastContact?.x===contact?.x && lastContact?.y===contact?.y) return;
    lastContact=contact;
    previous=face; wasSeated=seated;
    apply(face,seated,contact);
  };
  mesh.userData.followHead(4.4,true);
  mesh.frustumCulled=false;
}
