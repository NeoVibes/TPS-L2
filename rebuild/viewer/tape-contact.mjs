import {BufferAttribute} from 'three';

// In the detailed cassette's own coordinates the exported front run is
// one straight box. The capstan tangent is at 20.5 + 1 mm. The leading
// face of BAY-060 reaches 22.1 mm in PLAY. Leave the roller wraps and
// the run to each pack untouched, including all their morph targets.
const headY = -10.3, capstanY = 13.7;
const padHalfWidth = 2.75, springHalfWidth = 9.55;
const free = 22.42, engaged = 22.1, thickness = .035;
const outer = 21.186, padFront = 20.9;
const stations = [headY-padHalfWidth, headY, headY+padHalfWidth, capstanY];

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
  const freeAtShaft=free+(outer-free)*(capstanY-headY-padHalfWidth)/(29.55-headY-padHalfWidth);
  return (face, seated) => {
    for (const {i,x,y} of points) {
      const surface = y===capstanY ? (seated ? 21.5+thickness+.001 : freeAtShaft) : face;
      updated.setX(i,x+surface-outer);
    }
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
  let previous, wasSeated;
  mesh.userData.followHead=(retreat,seated)=>{
    // The spring can push the pad only as far as its free position.
    const face=seated ? Math.min(free,engaged+Math.max(0,retreat)) : free;
    if (previous===face && wasSeated===seated) return;
    previous=face; wasSeated=seated;
    apply(face,seated);
  };
  mesh.userData.followHead(2.3,true);
  mesh.frustumCulled=false;
}
