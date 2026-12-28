import config from '../config/model.json' with {type:'json'};
// Typed, native-derived rigid motion. The concealed STOP contact and retained
// raised state remain explicit exhibit assumptions, not a force simulation.
export function ejectTravel(state) {
  if (['exploded','catalog'].includes(state.view) || state.explode > 0 || state.radial > 0 || !state.door) return 0;
  if (state.media === 'ejected') return 1;
  return state.stopCycle?.kind === 'eject' ? state.stopTravel || 0 : 0;
}
export function cassetteLift(contact, travel) {
  if (!contact) return 0;
  const a = contact.angle * travel, dx = contact.point[0] - contact.pivot[0], dz = contact.point[2] - contact.pivot[2];
  return Math.max(0, contact.pivot[2] - dx * Math.sin(a) + dz * Math.cos(a) - contact.cassetteBottom);
}
// The way out of the bay (settings: cassette.release). The first rows are the tongue's push: the cassette turns about its lower
// back edge, which stays under the liner's hooks. The rest is the hand: it turns on, slides clear of the hooks and out
// along the open door. Past the last row the lift is a plain rise.
const {path, pivot_xz_mm:[edgeX, edgeZ]} = config.cassette.release;
export function cassetteRelease(lift) {
  let i = 1;
  while (i < path.length-1 && lift > path[i][0]) i++;
  const a = path[i-1], b = path[i], t = Math.max(0, Math.min(1, (lift-a[0])/(b[0]-a[0])));
  const [degrees, slide, rise, tab] = [1,2,3,4].map(k => a[k]+(b[k]-a[k])*t);
  return {angle:degrees*Math.PI/180, slide, rise:rise+Math.max(0, lift-path.at(-1)[0]), tab};
}
// Move a seated part (its position and turn, in the assembled frame) as the whole cassette moves at this lift.
export function releaseCassette(position, quaternion, lift) {
  const {angle, slide, rise} = cassetteRelease(lift), c = Math.cos(angle), s = Math.sin(angle);
  const x = position.x-edgeX, z = position.z-edgeZ, h = -s/Math.sqrt(2*(1+c)), w = Math.sqrt((1+c)/2);
  position.x = edgeX+slide+c*x-s*z; position.z = edgeZ+rise+s*x+c*z;
  const {x:qx, y:qy, z:qz, w:qw} = quaternion;   // a turn about Y, put before the part's own
  quaternion.set(w*qx+h*qz, w*qy+h*qw, w*qz-h*qx, w*qw-h*qy);
}
export function applyArticulation(mesh, spec, travel) {
  const [x,y,z] = spec.axis, angle = spec.angle * travel, half = angle/2, s = Math.sin(half);
  mesh.quaternion.set(x*s,y*s,z*s,Math.cos(half));
  mesh.position.fromArray(spec.pivot).applyQuaternion(mesh.quaternion).negate();
  mesh.position.x += spec.pivot[0]; mesh.position.y += spec.pivot[1]; mesh.position.z += spec.pivot[2];
}
