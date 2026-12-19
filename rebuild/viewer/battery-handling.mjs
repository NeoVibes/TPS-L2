// Both cells keep their seated orientation. They travel together except
// while clearing the two cushions at the mouth of the case.
import {Box3, Plane, Vector3, Matrix4} from "three";
import {BATTERY_DOOR_PART_IDS} from "./door-motion.mjs";
import {createRestGlide} from "./loose-item-glide.mjs";

const CELL_REACH_MM = 2;   // how far outside the cells' own space a drop still means the battery case
const GAP_MM = 12;         // between the player and the resting cells
const ease = x => x*x*(3-2*x);
const ramp = x => ease(Math.max(0,Math.min(1,x)));
const bounds = p => new Box3(new Vector3(...p.data.authoritativeBounds.min), new Vector3(...p.data.authoritativeBounds.max));

export function createBatteryHandling({$, state, stage, parts, reducedMotion, invalidate, isCell, coverOpen, openCover, setCells, fit, hitTest}) {
  const glide = createRestGlide({layout, reducedMotion, invalidate});
  const {rest, offset, destination} = glide, start = new Vector3();
  let phase = "idle", elapsed = 0, keyboard = false, inserting = false;
  let plane, grabPoint, target = false, geometry;

  // Parts are populated once, after the viewer starts.
  function layout() {
    if (!geometry || geometry.accessories !== state.accessories) {
      const cells = parts.filter(isCell);
      const seat = new Box3(), body = new Box3(), cover = new Box3(), open = new Box3();
      for (const p of cells) seat.union(bounds(p));
      for (const p of parts) {
        if (p.data.is_cassette || isCell(p) || (p.accessory && !state.accessories)) continue;
        if (p.data.authoritativeBounds) body.union(bounds(p));
      }
      for (const p of parts.filter(p => BATTERY_DOOR_PART_IDS.includes(p.data.id))) {
        cover.union(bounds(p));
        const {p:position, q, s} = p.poses.battery_open;
        open.union(bounds(p).applyMatrix4(new Matrix4().compose(position, q, s).multiply(p.stopMatrix.clone().invert())));
      }
      const room = seat.clone().expandByScalar(CELL_REACH_MM);
      // The lid swings past vertical. Lift towards the rear before moving across.
      // With accessories visible the adapter projects behind the case.
      const depth = seat.max.z - Math.min(cover.min.z, body.min.z) + 2;
      const lift = new Vector3(0, 0, -depth);
      // Changing sides at rest, cross wholly behind the player and the open cover.
      const crossZ = Math.min(body.min.z, open.min.z) - 2 - seat.max.z;
      const middle = seat.getCenter(new Vector3()).y;
      geometry = {cells, seat, body, cover, room, lift, crossZ, middle, accessories:state.accessories};
    }
    return geometry;
  }
  // The folded pads protrude into opposite sides of the opening. Let one
  // cell lead by up to 4 mm so each can move inwards by 0.4 mm without
  // meeting the other one. Use the same depth curve on return and reversal.
  function offsetFor(part) {
    if (phase !== "lifting" && phase !== "seating") return offset;
    const depth = -offset.z;
    const {min, max} = part.data.authoritativeBounds;
    const side = (min[1] + max[1]) / 2 < layout().middle ? 1 : -1;
    const lead = 2 * ramp(depth / 4) * ramp((12 - depth) / 4);
    const out = depth + side * lead;
    const inward = .4 * ramp((out - 1) / 2) * ramp((10 - out) / 3);
    return new Vector3(0, side * inward, -out);
  }
  function eligible() {
    return !state.graphicsUnavailable && !state.benchActive && state.tour < 0 && state.uiMode === "operate" &&
      state.view === "assembled" && !state.contextIds && !state.isolate && !state.selected &&
      state.subsystem === "all" && state.section === "off" && !state.explode && !state.radial;
  }
  const active = () => eligible() && !state.cells;
  const busy = () => phase !== "idle" && phase !== "resting";
  const shown = () => eligible() && phase !== "idle";

  // Keep the cells clear of the case in world X and of the player's
  // silhouette on screen. Use the destination axes during a camera glide.
  function placeRest(right = new Vector3().setFromMatrixColumn(stage.camera.matrixWorld, 0), player = layout().body, clearance = 0) {
    const {seat, body} = layout(), next = new Vector3();
    // Edge-on, separate the batteries toward the rear and the tape toward
    // the front. Elsewhere keep an existing cassette on its chosen side.
    const edgeOn = Math.abs(right.x) < .45;
    const tapeX = stage.cassette?.active && stage.cassette.rest.x;
    const side = edgeOn ? Math.sign(right.z) || 1 : tapeX ? -Math.sign(tapeX) : Math.sign(right.x);
    const depth = (body.min.z + body.max.z) / 2 - (seat.min.z + seat.max.z) / 2;
    next.set(side > 0 ? player.max.x - seat.min.x + GAP_MM : player.min.x - seat.max.x - GAP_MM, 0, depth);
    const screenSide = edgeOn ? -side : side * Math.sign(right.x);
    const axis = right.clone().multiplyScalar(screenSide);
    const weights = new Vector3(Math.abs(right.x), Math.abs(right.y), Math.abs(right.z));
    const extent = box => box.getSize(new Vector3()).dot(weights) / 2;
    const separation = seat.getCenter(new Vector3()).add(next).sub(player.getCenter(new Vector3())).dot(axis);
    const extra = extent(player) + extent(seat) + GAP_MM + clearance - separation;
    if (extra > 0) {
      // Only edge-on can the screen direction point back across the case.
      if (axis.x * side < 0) axis.x = 0;
      next.addScaledVector(axis, extra / axis.lengthSq());
    }
    glide.place(next, phase === "resting");
    return screenSide;
  }
  // Out of the case and level with the resting place, behind the player.
  const beside = () => new Vector3(destination.x, layout().lift.y, layout().lift.z);

  function controls() {
    $("batteryTools").hidden = !active();
    $("insertCells").disabled = !active() || busy();
  }
  function announce(message) {
    $("batteryStatus").textContent = message;
    $("batteryHint").textContent = phase === "resting" ? "Tap the batteries or drag them to the open case." : message;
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
    $("batteryDrop").hidden = true;
  }
  function sync() {
    if (!eligible() || (state.cells && !["opening", "seating"].includes(phase))) {
      if (phase !== "idle") {
        clearTarget();
        keyboard = false;
        offset.set(0, 0, 0);
        enter("idle", "");
      }
    } else if (!state.cells && phase === "idle") {
      // Returning from an inspection or a separated view, or taken out elsewhere.
      placeRest();
      offset.copy(rest);
      enter("resting", "Batteries beside the player.");
      fit();
    }
    controls();
  }
  function request(insert, fromKeyboard = false) {
    if (!eligible() || busy() || insert !== !state.cells) return;
    inserting = insert;
    keyboard = fromKeyboard;
    if (insert && !state.batteryOpen && !offset.equals(rest)) {
      // A drop on the closed cover moves clear of its swing first.
      enter("clearing", "Moving the batteries clear of the cover.");
      return;
    }
    openCase();
  }
  function openCase() {
    enter("opening", coverOpen() ? (inserting ? "Putting the batteries in." : "Taking the batteries out.") : "Opening the battery cover.");
    if (!state.batteryOpen) openCover();
  }
  function cancel() {
    if (!busy()) return;
    keyboard = false;
    clearTarget();
    if (!active()) enter("idle", "Battery removal cancelled.");
    else if (phase === "seating") enter("lifting", "Insertion cancelled. Taking the batteries out again.");
    else if (!["lifting", "moving", "returning"].includes(phase))
      enter("returning", "Returning the batteries beside the player.");
  }

  // Run after the cover's displayed travel is known for this frame.
  function step(dt) {
    if (phase === "idle") return;
    if (!eligible()) return sync();
    if (phase === "resting") return glide.step(dt);
    if (phase === "dragging") return;
    if (!state.batteryOpen && ["opening", "aligning", "seating"].includes(phase)) return cancel();
    const {lift} = layout();
    if (phase === "opening") {
      if (!coverOpen()) return;
      if (inserting) enter("aligning", "Lining the batteries up with the case.");
      else {
        placeRest();
        enter("lifting", "Taking the batteries out of the case.");
        setCells(false);
        controls();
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
        if (slide(beside(), .2)) openCase();
        break;
      case "lifting":
        if (slide(lift, .24)) enter("moving", "Moving the batteries beside the player.");
        break;
      case "moving":
      case "aligning": {
        // Cross behind the player out of the case, then come forward to the
        // resting place. Insertion follows the same curve backwards from
        // wherever the visitor let go.
        const out = phase === "moving", far = out ? destination : start;
        const t = reducedMotion.matches ? 1 : Math.min(1, elapsed / .42);
        const u = out ? t : 1 - t;
        const across = ease(Math.min(1, u / .7)), forward = ease(Math.max(0, (u - .7) / .3));
        offset.set(lift.x + (far.x - lift.x) * across, lift.y + (far.y - lift.y) * forward, lift.z + (far.z - lift.z) * forward);
        if (t === 1) {
          offset.copy(out ? destination : lift);
          if (out) enter("resting", "Batteries beside the player. Drag them to the open case or tap them to put them back.");
          else enter("seating", "Seating the batteries.");
        }
        break;
      }
      case "seating":
        if (!coverOpen()) return cancel();
        if (slide(new Vector3(), .24)) {
          enter("idle", "Batteries in. Cover open.");
          setCells(true);
          controls();
          if (keyboard) $("canvas").focus({preventScroll:true});
          keyboard = false;
        }
        break;
      case "returning":
        if (slide(destination, .24)) enter("resting", "Batteries beside the player. Insertion cancelled.");
        break;
    }
  }

  function grab(hit) {
    if (!active() || busy()) return;
    grabPoint = hit.point.clone();
    plane = new Plane().setFromNormalAndCoplanarPoint(stage.camera.getWorldDirection(new Vector3()), grabPoint);
    enter("dragging", "Drag to the open battery case or the closed cover.");
  }
  function move(event) {
    if (phase !== "dragging") return;
    const hit = hitTest(event, false, true);  // sets the ray, ignoring only the loose cells
    const ray = stage.raycaster.ray, point = ray.intersectPlane(plane, new Vector3());
    if (point) offset.copy(start).add(point.sub(grabPoint));
    const {room, cover} = layout(), open = state.batteryOpen;
    const onCanvas = document.elementFromPoint(event.clientX, event.clientY) === $("canvas");
    // The case faces the rear: the visitor has to be looking at the back.
    const over = Boolean(hit && ray.direction.z > 0 && onCanvas && (open ? coverOpen() && room.containsPoint(hit.point) :
      BATTERY_DOOR_PART_IDS.includes(hit.partId)));
    if (over !== target) {
      target = over;
      $("batteryDrop").hidden = !over;
      announce(over ? "Release to put the batteries in." : "Outside the battery case.");
      if (over) {
        const box = open ? room : cover, rect = $("canvas").getBoundingClientRect();
        const points = [[box.min.x,box.min.y],[box.max.x,box.min.y],[box.max.x,box.max.y],[box.min.x,box.max.y]].map(([x,y]) => {
          const v = new Vector3(x, y, box.min.z).project(stage.camera);
          return [(v.x+1)*rect.width/2, (1-v.y)*rect.height/2].join(",");
        });
        $("batteryOutline").setAttribute("points", points.join(" "));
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
  // The cells' resting place in world space, for the camera's fit.
  function restBounds() {
    return layout().seat.clone().translate(rest);
  }
  return {rest, offset, offsetFor, step, sync, request, grab, move, release, cancel, restBounds, placeRest,
    contains: point => layout().room.containsPoint(point),
    get active() { return active(); }, get eligible() { return eligible(); }, get busy() { return busy(); }, get moving() { return busy() || glide.moving; },
    get shown() { return shown(); }, get phase() { return phase; }, get target() { return target; }};
}
