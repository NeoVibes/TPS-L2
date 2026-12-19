// Minimum surface distance over a set of translations. The three trees
// bound the cell, the obstacle and groups of samples respectively. Prune
// only if no triangle pair at any enclosed sample can improve the minimum.
import {Triangle, Vector3} from 'three';

function node(lo, hi, items, axis, middle, limit) {
  const box = {lo, hi, span: 0, items, left: null, right: null};
  if (items.length <= limit) return box;
  let i = 0, j = items.length;
  while (i < j) {
    if (items[i].center[axis] < middle) i++;
    else { const tmp = items[--j]; items[j] = items[i]; items[i] = tmp; }
  }
  if (i === 0 || i === items.length || i < items.length / 16 || j > items.length * 15 / 16)
    i = items.length >> 1;
  box.items = null;
  box.span = Math.max(hi.x-lo.x, hi.y-lo.y, hi.z-lo.z, 1e-12);
  box.left = tree(items.slice(0, i), limit);
  box.right = tree(items.slice(i), limit);
  return box;
}
function tree(items, limit) {
  if (!items.length) throw Error('Empty geometry or motion');
  const lo = new Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate();
  const a = lo.clone(), b = hi.clone();
  for (const p of items) {
    lo.min(p.lo); hi.max(p.hi);
    a.min(p.center); b.max(p.center);
  }
  const dx = b.x-a.x, dy = b.y-a.y, dz = b.z-a.z;
  const axis = dx >= dy && dx >= dz ? 'x' : dy >= dz ? 'y' : 'z';
  return node(lo, hi, items, axis, (a[axis]+b[axis])/2, limit);
}

export function surface(triangles) {
  return tree(triangles.map(([a,b,c]) => {
    const lo = a.clone().min(b).min(c), hi = a.clone().max(b).max(c);
    return {lo, hi, center: lo.clone().lerp(hi,.5), a, b, c};
  }), 4);
}

export function translations(samples) {
  const unique = new Map(samples.map(sample=>[sample.offset.toArray().join(),sample]));
  const branch = t => {
    if (t.items) return t;
    const a = branch(t.left), b = branch(t.right);
    for (const k of ['x','z','y']) {
      if (t.hi[k] !== t.lo[k] && ['x','y','z'].every(j => j===k || t.lo[j]===t.hi[j])) {
        t.axis = k;
        t.first = (a.lo[k] <= b.lo[k] ? a.first || a : b.first || b);
        t.last = (a.hi[k] >= b.hi[k] ? a.last || a : b.last || b);
        break;
      }
    }
    return t;
  };
  const root = branch(tree([...unique.values()].map(sample => {
    const p = sample.offset;
    return {lo:p, hi:p, center:p, sample};
  }), 1));
  if (unique.size > 30) root.samples = [...unique.values()];
  return root;
}

function bound(a,b,s) {
  const x = Math.max(0, a.lo.x+s.lo.x-b.hi.x, b.lo.x-a.hi.x-s.hi.x);
  const y = Math.max(0, a.lo.y+s.lo.y-b.hi.y, b.lo.y-a.hi.y-s.hi.y);
  const z = Math.max(0, a.lo.z+s.lo.z-b.hi.z, b.lo.z-a.hi.z-s.hi.z);
  return x*x + y*y + z*z;
}

const tmp = new Vector3(), d = new Vector3(), e = new Vector3(), r = new Vector3();
const clip = t => Math.max(0, Math.min(1,t));
function edges(a,b,c,f,answer,sample) {
  d.subVectors(b,a); e.subVectors(f,c); r.subVectors(a,c);
  const dd = d.lengthSq(), ee = e.lengthSq(), de = d.dot(e), dr = d.dot(r), er = e.dot(r);
  if (!dd || !ee) return; // endpoints already checked
  const denom = dd*ee-de*de;
  let u = denom > 0 ? clip((de*er-ee*dr)/denom) : 0;
  let v = (de*u+er)/ee;
  if (v < 0) { v = 0; u = clip(-dr/dd); }
  if (v > 1) { v = 1; u = clip((de-dr)/dd); }
  update(r.addScaledVector(d,u).addScaledVector(e,-v),answer,sample);
}

// Clip each triangle against the other's plane. If both straddle, the
// intersection segments must also overlap on the line common to both planes.
const normalA = new Vector3(), normalB = new Vector3(), line = new Vector3();
const aInterval = [0,0], bInterval = [0,0];
function interval(p, q, n, out) {
  const u = n.dot(p.a)-n.dot(q.a), v = n.dot(p.b)-n.dot(q.a), w = n.dot(p.c)-n.dot(q.a);
  if (Math.min(u,v,w) >= -1e-7 || Math.max(u,v,w) <= 1e-7) return false;
  const x = line.dot(p.a), y = line.dot(p.b), z = line.dot(p.c);
  const ab = () => x+(y-x)*u/(u-v), bc = () => y+(z-y)*v/(v-w), ca = () => z+(x-z)*w/(w-u);
  const l = u*v < 0 ? ab() : (v*w < 0 ? bc() : ca());
  const h = u*v < 0 ? (v*w <= 0 ? bc() : ca()) : (v*w < 0 ? ca() : ab());
  out[0] = Math.min(l,h); out[1] = Math.max(l,h);
  return true;
}
function crosses(p,q) {
  Triangle.getNormal(p.a,p.b,p.c,normalA);
  Triangle.getNormal(q.a,q.b,q.c,normalB);
  line.crossVectors(normalA,normalB);
  return interval(p,q,normalB,aInterval) && interval(q,p,normalA,bInterval) &&
    Math.min(aInterval[1],bInterval[1]) > Math.max(aInterval[0],bInterval[0]);
}

const first = new Triangle(), second = new Triangle();
// The direction of the best gap so far gives a separating plane for
// nearby faces. Dot products are a lower bound even when the nearest
// features change. Keep touching candidates for the crossing check.
function update(delta,answer,sample) {
  const value = delta.lengthSq();
  if (value < answer.squared) {
    answer.squared = value;
    answer.sample = sample;
    answer.normal = delta.clone().normalize();
    answer.gap = Math.sqrt(value);
  }
}
function point(p,t,answer,sample) {
  t.closestPointToPoint(p,tmp).sub(p);
  update(t===first ? tmp : tmp.negate(),answer,sample);
}
function distance(a,b,s,answer) {
  const {sample} = s.items[0];
  const n = answer.normal;
  if (n && answer.gap > 1e-6) {
    const gap = Math.min(n.dot(a.a),n.dot(a.b),n.dot(a.c)) + n.dot(s.lo)
              - Math.max(n.dot(b.a),n.dot(b.b),n.dot(b.c));
    if (gap >= answer.gap-1e-12) return;
  }
  first.a.addVectors(a.a,s.lo); first.b.addVectors(a.b,s.lo); first.c.addVectors(a.c,s.lo);
  second.a.copy(b.a); second.b.copy(b.b); second.c.copy(b.c);
  if (crosses(first,second)) {
    answer.squared = 0; answer.crossing = true; answer.sample = sample;
    return;
  }
  const {a:p,b:q,c:r} = first, {a:x,b:y,c:z} = second;
  point(p,second,answer,sample); point(q,second,answer,sample); point(r,second,answer,sample);
  point(x,first,answer,sample); point(y,first,answer,sample); point(z,first,answer,sample);
  edges(p,q,x,y,answer,sample); edges(p,q,y,z,answer,sample); edges(p,q,z,x,answer,sample);
  edges(q,r,x,y,answer,sample); edges(q,r,y,z,answer,sample); edges(q,r,z,x,answer,sample);
  edges(r,p,x,y,answer,sample); edges(r,p,y,z,answer,sample); edges(r,p,z,x,answer,sample);
}
function visit(a,b,s,boundary,answer) {
  if (answer.crossing || (boundary > 0 && boundary >= answer.squared)) return;
  // If the whole interval is on one side, the closest translation
  // on this axis is the extreme nearest the other box for all vertex pairs.
  if (s.first) {
    const k = s.axis;
    if (a.hi[k]+s.hi[k] <= b.lo[k]) s = s.last;
    else if (a.lo[k]+s.lo[k] >= b.hi[k]) s = s.first;
  }
  if (a.items && b.items && s.items) {
    for (const ta of a.items) for (const tb of b.items) {
      const min = bound(ta,tb,s);
      if (min === 0 || min < answer.squared) distance(ta,tb,s,answer);
      if (answer.crossing) return;
    }
    return;
  }
  const which = s.span >= a.span && s.span >= b.span ? s : a.span >= b.span ? a : b;
  const al = which === a ? a.left : a, ar = which === a ? a.right : a;
  const bl = which === b ? b.left : b, br = which === b ? b.right : b;
  const sl = which === s ? s.left : s, sr = which === s ? s.right : s;
  const l = bound(al,bl,sl), h = bound(ar,br,sr);
  if (l <= h) { visit(al,bl,sl,l,answer); visit(ar,br,sr,h,answer); }
  else { visit(ar,br,sr,h,answer); visit(al,bl,sl,l,answer); }
}
export function closest(cell, part, motion, best = {squared:Infinity, crossing:false, sample:null}) {
  // Seed with the nearest centre alignment, so a long glide need not
  // walk through every successively closer position of a distant part.
  if (motion.samples && !best.crossing && best.squared>0) {
    const target = part.lo.clone().add(part.hi).sub(cell.lo).sub(cell.hi).multiplyScalar(.5);
    let min = Infinity, near;
    for (const sample of motion.samples) {
      const d = sample.offset.distanceToSquared(target);
      if (d < min) { near = sample; min = d; }
    }
    const single = translations([near]);
    visit(cell,part,single,bound(cell,part,single),best);
  }
  visit(cell,part,motion,bound(cell,part,motion),best);
  return best;
}

// Only boxes that overlap can cross. A zero cutoff skips clearance work.
export function intersects(cell, part, motion) {
  return closest(cell,part,motion,{squared:0,crossing:false,sample:null}).crossing;
}
