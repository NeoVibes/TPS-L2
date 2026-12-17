// The camera fits the destination immediately. The loose item follows it
// from its last displayed position, even when another view interrupts a turn.
import {Vector3} from "three";

const SHIFT_S = .38, CROSS_S = .42;
const ease = t => t * t * (3 - 2 * t);

export function createRestGlide({layout, reducedMotion, invalidate}) {
  const rest = new Vector3(), offset = new Vector3(), destination = new Vector3();
  let shift = null;

  function begin() {
    const {body, seat, crossZ} = layout();
    const side = p => seat.min.x + p.x >= body.max.x ? 1 : seat.max.x + p.x <= body.min.x ? -1 : 0;
    shift = {from: offset.clone(), elapsed: 0, cross: side(offset) !== side(rest), crossZ};
    invalidate();
  }
  function place(next, resting) {
    const changed = rest.distanceToSquared(next) > 1e-8;
    rest.copy(next);
    if (resting && changed) begin();
  }
  function enter(resting) {
    // A refit must not move the endpoint of a removal or return mid-stroke.
    // Finish that stroke first, then glide to the most recent resting place.
    shift = null;
    destination.copy(rest);
    if (resting && !offset.equals(rest)) {
      if (reducedMotion.matches) offset.copy(rest);
      else begin();
    }
  }
  function step(dt) {
    if (!shift) return offset.copy(rest);
    const {from, cross, crossZ} = shift;
    shift.elapsed += dt;
    const t = reducedMotion.matches ? 1 : Math.min(1, shift.elapsed / (cross ? CROSS_S : SHIFT_S));
    if (t === 1) {
      offset.copy(rest);
      shift = null;
    } else if (!cross) {
      offset.lerpVectors(from, rest, ease(t));
    } else {
      // Clear the open lid first. The cassette crosses in front of the
      // player, the cells behind it. Only then return to the new depth.
      const lift = ease(Math.min(1, t / .3));
      const across = ease(Math.max(0, Math.min(1, (t - .3) / .4)));
      const settle = ease(Math.max(0, (t - .7) / .3));
      offset.lerpVectors(from, rest, across);
      offset.z = from.z + (crossZ - from.z) * lift + (rest.z - crossZ) * settle;
    }
  }
  return {rest, offset, destination, enter, place, step, get moving() { return Boolean(shift); }};
}
