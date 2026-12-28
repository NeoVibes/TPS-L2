// The six media owners keep their local animation. The loose cassette has
// just one extra translation in world space, relative to the seated pose.
// While it leaves or enters the bay that height runs along the way past the
// liner's hooks (eject-motion.mjs).
import {Box3, Plane, Vector3} from "three";
import {DOOR_PART_IDS} from "./door-motion.mjs";
import {cancelStopCycle} from "./operating-state.mjs";
import {ejectTravel, cassetteLift, cassetteRelease, releaseCassette} from "./eject-motion.mjs";
import {createRestGlide} from "./loose-item-glide.mjs";

export const OPEN_TOLERANCE = 0.0001;   // radians
const zero = new Vector3();
const ease = x => x*x*(3-2*x);
const bounds = p => new Box3(new Vector3(...p.data.authoritativeBounds.min), new Vector3(...p.data.authoritativeBounds.max));

export function createCassetteHandling({$, state, stage, parts, reducedMotion, invalidate, dispatch, fit, hitTest}) {
  const glide = createRestGlide({layout, reducedMotion, invalidate});
  const {rest, offset, destination} = glide, start = new Vector3();
  let phase = "idle", elapsed = 0, keyboard = false, inserting = false;
  let plane, grabPoint, target = false, geometry;

  // Parts are populated once, after the viewer starts. Use the exported
  // clearance stroke and include the far edge of the swung-out cover.
  function layout() {
    if (!geometry) {
      const shell = parts.find(p => p.data.id === "MEDIA-001");
      const doors = parts.filter(p => p.hinge);
      const seat = bounds(shell).union(bounds(parts.find(p => p.data.id === "MEDIA-002")));
      const lid = bounds(doors.find(p => p.data.id === DOOR_PART_IDS[0]));
      const open = new Box3();
      for (const p of doors) {
        const {p:position, q, s} = p.poses.open;
        const matrix = p.stopMatrix.clone().compose(position, q, s).multiply(p.stopMatrix.clone().invert());
        open.union(bounds(p).applyMatrix4(matrix));
      }
      const stroke = shell.poses.stop_removed_open.p.z - shell.poses.stop.p.z;
      // The cassette slides out along the open door, so its place above the door is off to one side.
      const clear = new Vector3(cassetteRelease(stroke).slide, 0, Math.max(stroke, open.max.z - seat.min.z + 2));
      const body = open.clone();
      for (const p of parts) if (!p.accessory && !p.data.is_cassette && p.data.authoritativeBounds) body.union(bounds(p));
      const crossZ = Math.max(clear.z, body.max.z - seat.min.z + 2);
      geometry = {shell, doors, seat, lid, clear, body, crossZ};
    }
    return geometry;
  }
  function eligible() {
    return !state.graphicsUnavailable && !state.benchActive && state.tour < 0 && state.uiMode === "operate" &&
      state.view === "assembled" && !state.contextIds && !state.isolate && !state.selected &&
      state.subsystem === "all" && state.section === "off" && !state.explode && !state.radial;
  }
  const active = () => eligible() && state.media === "removed";
  const doorOpen = () => state.door && layout().doors.every(p => p.baseQ.equals(p.hinge.openQuaternion));
  const busy = () => phase !== "idle" && phase !== "resting";
  const placeRest = next => glide.place(next, phase === "resting");

  function controls() {
    $("cassetteTools").hidden = !active();
    $("insertCassette").disabled = !active() || busy();
    $("cassette").disabled = !eligible() || busy();
  }
  function announce(message) {
    $("cassetteStatus").textContent = message;
    $("cassetteHint").textContent = phase === "resting" ? "Tap the cassette or drag it to the player." : message;
  }
  function enter(next, message) {
    phase = next;
    elapsed = 0;
    start.copy(offset);
    glide.enter(next === "resting");
    announce(message);
    controls();
    invalidate();
  }
  function clearTarget() {
    target = false;
    $("cassetteDrop").hidden = true;
  }
  function sync() {
    if (!eligible() || (state.media !== "removed" && phase !== "opening")) {
      if (phase !== "idle") {
        clearTarget();
        keyboard = false;
        offset.set(0, 0, 0);
        enter("idle", "");
      }
    } else if (phase === "idle") {
      // Returning from an inspection or a separated view.
      if (!rest.lengthSq()) fit();
      offset.copy(rest);
      enter("resting", "Cassette beside the player.");
    }
    controls();
  }
  function request(insert, fromKeyboard = false) {
    if (!eligible() || busy() || insert !== (state.media === "removed")) return;
    inserting = insert;
    keyboard = fromKeyboard;
    if (insert && !state.door && !offset.equals(rest)) {
      // A drop on the closed door has to clear the sweep of the lid first.
      enter("clearing", "Lifting the cassette clear of the door.");
      return;
    }
    openDoor();
  }
  function openDoor() {
    enter("opening", doorOpen() ? (inserting ? "Inserting cassette." : "Removing cassette.") : "Opening the cassette door.");
    if (!state.door) dispatch({type:"door", open:true});
  }
  function cancel() {
    if (!busy()) return;
    keyboard = false;
    clearTarget();
    if (!active()) enter("idle", "Cassette removal cancelled.");
    else if (phase === "seating") enter("lifting", "Insertion cancelled. Lifting the cassette clear.");
    else if (!["lifting", "moving", "returning"].includes(phase))
      enter("returning", "Returning the cassette beside the player.");
  }

  // Run after the hinges and reel angles have been evaluated for this
  // frame. Loading a package or changing style never advances this clock.
  function step(dt) {
    if (phase === "idle") return;
    if (!eligible()) return sync();
    if (phase === "resting") return glide.step(dt);
    if (phase === "dragging") return;
    if (!state.door && (phase === "opening" || phase === "aligning" || phase === "seating")) return cancel();
    const {clear} = layout();
    if (phase === "opening") {
      if (!doorOpen()) return;
      if (inserting) {
        enter("aligning", "Aligning the cassette above the spindles.");
      } else {
        // An ejected cassette already has part of its lift behind it.
        const contact = parts.find(p => p.data.ejectContact)?.data.ejectContact;
        offset.set(0, 0, cassetteLift(contact, ejectTravel(state)));
        enter("lifting", "Lifting the cassette off the spindles.");
        dispatch({type:"cassette", inserted:false});
        fit();
      }
      return;
    }
    elapsed += dt;
    const slide = (end, seconds) => {
      const t = reducedMotion.matches ? 1 : Math.min(1, elapsed / seconds);
      if (t === 1) offset.copy(end);
      else offset.lerpVectors(start, end, ease(t));
      return t === 1;
    };
    switch (phase) {
      case "clearing":
        if (slide(start.clone().setZ(Math.max(start.z, clear.z)), .16)) openDoor();
        break;
      case "lifting":
        if (slide(clear, .5)) enter("moving", "Moving the cassette beside the player.");
        break;
      case "moving":
      case "aligning": {
        // Clear the spindles along their axis before crossing the lid.
        // Follow the same curve backwards on insertion, starting wherever
        // the visitor released the cassette.
        const out = phase === "moving";
        const side = out ? destination : start;
        const t = reducedMotion.matches ? 1 : Math.min(1, elapsed / .42);
        const u = out ? t : 1-t;
        offset.lerpVectors(clear, side, ease(Math.min(1, u / .7)));
        offset.z = clear.z + (side.z - clear.z) * ease(Math.max(0, (u - .7) / .3));
        if (t === 1) {
          offset.copy(out ? destination : clear);
          if (out) enter("resting", "Cassette beside the player. Drag it to the player or tap it to insert.");
          else enter("seating", "Seating the cassette.");
        }
        break;
      }
      case "seating":
        if (!doorOpen()) return cancel();
        if (slide(zero, .5)) {
          // A slow or paused eject belongs to the previous load. Retire it
          // only on successful seating, leaving any ordinary STOP intact.
          if (state.stopCycle?.kind === "eject") cancelStopCycle(state);
          enter("idle", "Cassette inserted. Door open.");
          dispatch({type:"cassette", inserted:true});
          if (keyboard) $("canvas").focus({preventScroll:true});
          keyboard = false;
        }
        break;
      case "returning":
        if (slide(destination, .24)) enter("resting", "Cassette beside the player. Insertion cancelled.");
        break;
    }
  }

  function grab(hit) {
    if (!active() || busy()) return;
    grabPoint = hit.point.clone();
    plane = new Plane().setFromNormalAndCoplanarPoint(stage.camera.getWorldDirection(new Vector3()), grabPoint);
    enter("dragging", "Drag to the cassette bay or closed door.");
  }
  function move(event) {
    if (phase !== "dragging") return;
    const hit = hitTest(event, true);  // sets the ray, ignoring only the loose cassette
    const ray = stage.raycaster.ray, point = ray.intersectPlane(plane, new Vector3());
    if (point) offset.copy(start).add(point.sub(grabPoint));
    const box = state.door ? layout().seat : layout().lid;
    const valid = hit && ray.direction.z < 0 && document.elementFromPoint(event.clientX, event.clientY) === $("canvas") && (state.door ?
      doorOpen() && hit.partId.startsWith("BAY-") : DOOR_PART_IDS.includes(hit.partId) && hit.point.z >= box.getCenter(new Vector3()).z);
    const rect = $("canvas").getBoundingClientRect();
    const over = Boolean(valid && hit.point.x >= box.min.x && hit.point.x <= box.max.x &&
      hit.point.y >= box.min.y && hit.point.y <= box.max.y);
    if (over !== target) {
      target = over;
      $("cassetteDrop").hidden = !over;
      announce(over ? "Release to insert the cassette." : "Outside the cassette bay.");
      if (over) {
        const {min, max} = box;
        const points = [[min.x,min.y],[max.x,min.y],[max.x,max.y],[min.x,max.y]].map(([x,y]) => {
          const v = new Vector3(x,y,state.door ? min.z : max.z).project(stage.camera);
          return [(v.x+1)*rect.width/2, (1-v.y)*rect.height/2].join(",");
        });
        $("cassetteOutline").setAttribute("points", points.join(" "));
      }
    }
    invalidate();
  }
  function release(event, moved) {
    if (phase !== "dragging") return;
    if (moved) move(event);   // pointerup may have a different ray from the last move
    if (moved && !target) return cancel();
    clearTarget();
    phase = "resting";
    request(true);
  }
  const passing = () => phase === "lifting" || phase === "seating";
  // Start from the seated pose, not from an EJECT that this very frame ended.
  function seat(p) { p.baseP.copy(p.poses.stop.p); p.baseQ.copy(p.poses.stop.q); }
  function carry(p) {
    if (passing()) releaseCassette(p.group.position, p.group.quaternion, offset.z);
    else p.group.position.add(offset);
  }
  return {rest, offset, placeRest, step, seat, carry, sync, request, grab, move, release, cancel,
    get moving() { return busy() || glide.moving; },
    get active() { return active(); }, get eligible() { return eligible(); }, get busy() { return busy(); },
    get lift() { return passing() ? offset.z : 0; },
    get phase() { return phase; }, get target() { return target; }, get doorOpen() { return doorOpen(); }};
}
