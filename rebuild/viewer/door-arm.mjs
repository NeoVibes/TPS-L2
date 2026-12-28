import config from '../config/model.json' with {type:'json'};
import {Quaternion, Vector3} from 'three';
// The arm that stops the open door. The door's pin pulls its slotted end round; its head slides along the box, where a spring
// keeps the slot against the pin. The door is fully open when the head meets the end of the box.
const {arm:ARM, spring_head_x_mm:[shortest, longest], hinge_xz_mm:[hx,hz], pin_xz_mm:[px,pz], length_mm, head_z_mm} = config.doorArm;
const radius = Math.hypot(px-hx, pz-hz), start = Math.atan2(pz-hz, px-hx), UP = new Vector3(0,1,0);

/** Where the arm's head stands, its slope and the spring's stretch (0 to 1) with the door open by this angle. */
export function doorArmPose(angle) {
  const rise = hz + radius*Math.sin(start+angle) - head_z_mm;
  const run = Math.sqrt(length_mm*length_mm - rise*rise), head = hx + radius*Math.cos(start+angle) + run;
  return {head, slope:Math.atan2(rise,run), stretch:Math.max(0, Math.min(1, (head-shortest)/(longest-shortest)))};
}
export function createDoorArm(parts) {
  const arm = parts.find(p => p.data.id === ARM), door = parts.find(p => p.hinge);
  if (!arm || !door) return () => undefined;
  const closed = doorArmPose(0), turn = new Quaternion(), from = new Vector3(closed.head, 0, head_z_mm), stop = arm.poses.stop;
  return () => {
    turn.copy(door.baseQ).normalize().multiply(door.hinge.inverseClosedQuaternion);
    const pose = doorArmPose(2*Math.atan2(Math.hypot(turn.x,turn.y,turn.z), Math.abs(turn.w)));
    turn.setFromAxisAngle(UP, pose.slope-closed.slope);
    arm.baseQ.copy(turn).multiply(stop.q);
    arm.baseP.copy(stop.p).sub(from).applyQuaternion(turn).add(from); arm.baseP.x += pose.head-closed.head;
    return pose.stretch;
  };
}
