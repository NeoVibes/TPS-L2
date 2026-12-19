// Camera movement: gliding to a new viewpoint, preset angles, fitting the exploded view, control
// close-ups, switching projection, and the clip range and render resolution.
// It is given the camera to move (through "stage") and owns the glide in progress.
import config from "../config/model.json" with { type: "json" };
import * as T from "three";
import {OrbitControls} from "three/examples/jsm/controls/OrbitControls.js";
import {fitBoxDistance} from "./fit-camera.mjs";

const V = (a) => new T.Vector3().fromArray(a), clamp = T.MathUtils.clamp;
const halfFovTangent = Math.tan(16 * Math.PI / 180);

const worldUp = new T.Vector3(0, 1, 0);

// Keep Three's version-specific details here. Its orbit frame normally stays
// fixed at construction, but our cutaways can put any of the six faces up.
export class ModelOrbitControls extends OrbitControls {
  constructor(camera, canvas) {
    super(camera, canvas);
    this.rotateSpeed = 0.48;
    this.screenSpacePanning = true;
    this.zoomToCursor = true;
    this.minDistance = 6;
    this.maxDistance = 12000;
    this.mouseButtons.MIDDLE = T.MOUSE.PAN;
    // Use direct manipulation. No residual motion when a gesture ends.
    this.enableDamping = false;
  }

  update(dt) {
    this._quat.setFromUnitVectors(this.object.up, worldUp);
    this._quatInverse.copy(this._quat).invert();
    return super.update(dt);
  }

  _updateZoomParameters(x, y) {
    this.object.updateMatrixWorld();
    super._updateZoomParameters(x, y);
    if (!this.object.isPerspectiveCamera || !this.zoomToCursor) return;
    // Three moves by a radius along a unit ray. Off-centre that walks the
    // pivot backwards. Measure the step along the optical axis instead.
    const forward = this.object.getWorldDirection(new T.Vector3());
    this._dollyDirection.divideScalar(this._dollyDirection.dot(forward));
  }

  _customWheelEvent(event) {
    const wheel = super._customWheelEvent(event);
    // Keep precise trackpad deltas, but cap large wheel ticks and pinch spikes.
    wheel.deltaY = clamp(wheel.deltaY, -240, 240);
    return wheel;
  }
}

/** Sets near and far planes so thin layers stay apart at the current viewing distance. */
export function updateClipRange(camera, target) {
  const distance = camera.position.distanceTo(target), near = camera.isOrthographicCamera ? 0.1 : clamp(distance * 0.1, 0.25, 200), far = Math.max(2e3, distance + 2e3);
  if (Math.abs(camera.near - near) > near * 1e-3 || Math.abs(camera.far - far) > far * 1e-3) {
    camera.near = near;
    camera.far = far;
    camera.updateProjectionMatrix();
  }
}
/** The device pixel ratio to render at: never above 2, and never more than 2.5 million pixels. */
export function renderPixelRatio(width, height, dpr) {
  return Math.min(dpr, 2, Math.sqrt(25e5 / Math.max(1, width * height)));
}

// layout() gives the exploded-view layout once it exists; replaceCamera(camera) hands a new camera to the scene.
export function createCamera({ $, state, parts, stage, layout, invalidate, reducedMotion, replaceCamera }) {
  let tween = null;   // the glide in progress, if any
  let cassetteFit = null, cellsFit = null;

  // Give wheel/pinch and keyboard the same scale range as the perspective
  // camera's distance limits. Presets change this frustum, so refresh its bounds.
  function updateZoomLimits() {
    const {camera, orbit} = stage;
    if (!camera.isOrthographicCamera) return;
    const distance = (camera.top - camera.bottom) / (2 * halfFovTangent);
    orbit.minZoom = distance / orbit.maxDistance;
    orbit.maxZoom = distance / orbit.minDistance;
    camera.zoom = clamp(camera.zoom, orbit.minZoom, orbit.maxZoom);
  }

  function to(target, pos, duration = 0.38) {
    cassetteFit = cellsFit = null;
    const { camera, orbit } = stage;
    const end = V(pos), point = V(target), up = camera.up.clone();
    const radius = end.distanceTo(point);
    // Interpolate the orientation and distance separately. Opposite presets
    // should orbit around the player without travelling through its centre.
    tween = {
      from: orbit.target.clone(), to: point, up, end, radius,
      startRadius: camera.position.distanceTo(orbit.target),
      startRotation: camera.quaternion.clone(),
      endRotation: new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(end, point, up)),
      t: 0, duration
    };
    if (camera.isOrthographicCamera) {
      const extent = radius * halfFovTangent;
      const oldExtent = camera.top / camera.zoom;
      camera.top = extent;
      camera.bottom = -extent;
      camera.left = -extent * camera.aspect;
      camera.right = extent * camera.aspect;
      camera.zoom = extent / oldExtent;
      updateZoomLimits();
      tween.startZoom = camera.zoom;
    }
    step(reducedMotion.matches || duration <= 0 ? Infinity : 0);
    invalidate();
  }

  function setProjection(value) {
    let { camera, orbit } = stage;
    if (!camera) return;
    const refit = stillFitted(), refitCellsToo = !refit && stillFittedCells();
    state.projection = value;
    const old = camera;
    tween = null;
    const aspect = old.aspect || 1;
    const distance = old.isOrthographicCamera
      ? old.top / (old.zoom * halfFovTangent)
      : old.position.distanceTo(orbit.target);
    const extent = distance * halfFovTangent;
    camera = value === "orthographic" ? new T.OrthographicCamera(-extent * aspect, extent * aspect, extent, -extent, 0.1, 6e3) : new T.PerspectiveCamera(32, aspect, old.near, old.far);
    camera.aspect = aspect;
    camera.position.copy(old.position).sub(orbit.target).setLength(distance).add(orbit.target);
    camera.quaternion.copy(old.quaternion);
    camera.up.copy(old.up);
    replaceCamera(camera);
    orbit.object = camera;
    updateZoomLimits();
    camera.updateProjectionMatrix();
    orbit.update();
    $("projection").value = value;
    if (refit) fitCassette(cassetteFit.direction, true);
    else if (refitCellsToo) fitCells(cellsFit.direction, true);
    invalidate();
  }

  function setPanMode(pan) {
    const {orbit} = stage;
    if (!orbit) return;
    state.panMode = pan;
    orbit.mouseButtons.LEFT = pan ? T.MOUSE.PAN : T.MOUSE.ROTATE;
    orbit.touches.ONE = pan ? T.TOUCH.PAN : T.TOUCH.ROTATE;
    $("orbitCamera").setAttribute("aria-pressed", String(!pan));
    $("panCamera").setAttribute("aria-pressed", String(pan));
    $("canvas").style.cursor = pan ? "move" : "grab";
    $("controlHint").hidden = true;
  }

  /** Handles keys on the focused canvas and reports whether the key was used. */
  function handleKey(key) {
    const {camera, orbit} = stage;
    if (!camera || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "+", "-"].includes(key)) return false;
    tween = null;
    if (key === "+" || key === "-") {
      const factor = key === "+" ? 1 / 1.15 : 1.15;
      if (camera.isOrthographicCamera) {
        updateZoomLimits();
        camera.zoom = clamp(camera.zoom / factor, orbit.minZoom, orbit.maxZoom);
        camera.updateProjectionMatrix();
      } else {
        const offset = camera.position.clone().sub(orbit.target);
        offset.setLength(clamp(offset.length() * factor, orbit.minDistance, orbit.maxDistance));
        camera.position.copy(orbit.target).add(offset);
      }
      orbit.update();
    } else if (key === "ArrowLeft" || key === "ArrowRight") {
      orbit.rotateLeft(key === "ArrowRight" ? 0.095 : -0.095);
    } else {
      orbit.rotateUp(key === "ArrowDown" ? 0.095 : -0.095);
    }
    invalidate();
    return true;
  }

  function preset(view) {
    const { camera } = stage;
    camera.up.set(0, 1, 0);
    const spec = config.viewer.cameraPresets[view];
    if (view === "exploded" && layout()) return fitExploded();
    if (spec && view === "assembled" && parts.length) {
      if (stage.cassette?.active) return fitCassette(V(spec.position).sub(V(spec.target)));
      if (stage.batteries?.active || state.batteryOpen && state.cells) return fitCells(V(spec.position).sub(V(spec.target)));
      // As large as the stage allows: the player, with the accessories when they are out, from the preset's side.
      const box = new T.Box3();
      for (const p of parts) if (p.data.authoritativeBounds && (!p.accessory || state.accessories)) box.expandByPoint(V(p.data.authoritativeBounds.min)).expandByPoint(V(p.data.authoritativeBounds.max));
      const direction = V(spec.position).sub(V(spec.target)).normalize(), center = box.getCenter(new T.Vector3());
      to(center.toArray(), center.clone().addScaledVector(direction, fitBoxDistance(box, direction, camera.up, camera.aspect, camera.fov ?? 32)).toArray());
    } else if (spec) {
      const position = [...spec.position];
      if (spec.depth) position[2] += spec.depth[0] * Math.max(spec.depth[1], spec.depth[2] / camera.aspect);
      to(spec.target, position);
    }
  }

  // Work in the requested camera axes, before perspective division. Include the
  // lid at BOTH ends of its stroke so closing the empty player needs no re-fit.
  function fitCassette(direction, resize = false) {
    const {camera, orbit, cassette} = stage;
    if (!cassette?.active) return;
    if (resize) camera.up.copy(cassetteFit.up);
    const front = direction ? (Array.isArray(direction) ? V(direction) : direction.clone()) : camera.position.clone().sub(orbit.target);
    front.normalize();
    const frame = new T.Matrix4().lookAt(front, new T.Vector3(), camera.up);
    const right = new T.Vector3().setFromMatrixColumn(frame, 0), inverse = frame.clone().transpose();
    const player = new T.Box3(), media = new T.Box3(), body = new T.Box3(), lid = new T.Box3();
    const points = [];
    const include = box => {
      player.union(box);
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
        const point = new T.Vector3(x, y, z).applyMatrix4(inverse);
        body.expandByPoint(point);
        points.push(point);
      }
    };
    for (const p of parts) {
      if (p.accessory && !state.accessories) continue;
      const b = p.data.authoritativeBounds, box = new T.Box3(V(b.min), V(b.max));
      if (p.data.is_cassette) {
        media.union(box);
        // Detailed and original meshes share their owner's local frame. Never
        // use the displayed matrix here: it already includes the rest offset.
        for (const m of p.group.children) if (m.visible && m.geometry) {
          if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
          media.union(m.geometry.boundingBox.clone().applyMatrix4(p.stopMatrix));
        }
        continue;
      }
      include(box);
      if (p.hinge) lid.union(box);
      const open = p.hinge ? p.poses.open : p.batteryHinge && state.batteryOpen ? p.poses.battery_open : null;
      if (open) include(box.applyMatrix4(new T.Matrix4().compose(open.p, open.q, open.s).multiply(p.stopMatrix.clone().invert())));
    }
    // First arrange both items around the same player bounds. Add their
    // final positions to the camera fit only after choosing the sides.
    const cells = stage.batteries?.active ? stage.batteries : null;
    const rest = cassette.rest.clone();
    if (!resize) {
      // Compare the free space on each side of the current image. Home and
      // angle presets start at the player origin, independent of a manual pan.
      const origin = direction ? new T.Vector3() : orbit.target.clone().applyMatrix4(inverse);
      const depth = origin.z + camera.position.distanceTo(orbit.target);
      let left = Infinity, rightEdge = -Infinity;
      for (const p of points) {
        const x = (p.x - origin.x) / (camera.isOrthographicCamera ? 1 : Math.max(1, depth - p.z));
        left = Math.min(left, x);
        rightEdge = Math.max(rightEdge, x);
      }
      // The open lid is nearer than the cells and grows in perspective.
      // Reserve its projected clearance even when switching from orthographic.
      const clearance = (body.max.z - body.min.z) * halfFovTangent;
      const side = cells ? -cells.placeRest(right, player, clearance) : left + rightEdge <= 0 ? 1 : -1;
      const gap = Math.max(14, (body.max.x - body.min.x) * .12);
      // Clear the player in world X as well as on screen, including when the
      // camera is edge-on and a lateral move alone would leave them overlapping.
      const tape = media.clone().applyMatrix4(inverse);
      const travel = side > 0 ? body.max.x - tape.min.x : tape.max.x - body.min.x;
      const positive = Math.abs(right.x) < .45 ? front.x > 0 : side * right.x > 0;
      rest.set(positive ? player.max.x - media.min.x + gap : player.min.x - media.max.x - gap, 0, 0);
      // A drag stays in the grab plane. On front views put the entire tape
      // nearer than the shut lid so it remains visible all the way to a drop.
      const dragDepth = lid.applyMatrix4(inverse).max.z - tape.min.z + 7;
      const toward = front.clone().setX(0);
      if (front.z > 0 && toward.lengthSq() > 1e-6)
        rest.addScaledVector(toward, Math.max(0, dragDepth - rest.dot(front)) / toward.lengthSq());
      // Finish the screen-space gap without giving up world-X clearance at
      // oblique angles. Project the remaining travel onto the permitted axes.
      const lateral = right.clone().multiplyScalar(side);
      // Only an edge-on move can oppose world X. The remaining squared
      // length in that case is at least 1 - .45², even at an exact preset.
      if (lateral.x * rest.x < 0) lateral.x = 0;
      rest.addScaledVector(lateral, Math.max(0, travel + gap - side * rest.dot(right)) / lateral.lengthSq());
      cassette.placeRest(rest);
    }
    if (cells) include(cells.restBounds());
    include(media.translate(rest));
    const center = body.getCenter(new T.Vector3());
    const width = halfFovTangent * camera.aspect * .90;
    const height = halfFovTangent * clamp(1 - 120 / $("stage").clientHeight, .35, .88);
    let distance = 0;
    for (const p of points) {
      p.sub(center);
      const depth = camera.isOrthographicCamera ? 0 : p.z;
      distance = Math.max(distance, depth + Math.max(Math.abs(p.x) / width, Math.abs(p.y) / height));
    }
    center.applyMatrix4(frame);
    const position = center.clone().addScaledVector(front, distance), up = camera.up.clone();
    to(center.toArray(), position.toArray(), resize ? 0 : .38);
    cassetteFit = {direction: front, up, center, position};
    return cassette.rest;
  }

  // Leave a manually adjusted camera alone. A tap also starts OrbitControls,
  // so compare the actual view instead of treating every press as a pan.
  function stillFitted() {
    const {camera, orbit, cassette} = stage;
    return cassette?.active && cassetteFit && (tween || (
      camera.position.distanceToSquared(cassetteFit.position) < 1e-8 &&
      orbit.target.distanceToSquared(cassetteFit.center) < 1e-8 && camera.zoom === 1));
  }
  function refitCassette() {
    if (stillFitted()) fitCassette(cassetteFit.direction, true);
  }

  // The open cover extends below the body even with the cells installed.
  // With the cassette out too, its fit takes in both.
  function needsBatteryFit() {
    return stage.batteries?.active || state.view === "assembled" && state.batteryOpen && state.cells;
  }
  function fitCells(direction, resize = false) {
    const {camera, orbit, batteries, cassette} = stage;
    if (!needsBatteryFit()) return;
    if (cassette?.active) return fitCassette(direction, resize) && (batteries?.active ? batteries.rest : true);
    if (resize && cellsFit) camera.up.copy(cellsFit.up);
    const front = direction ? (Array.isArray(direction) ? V(direction) : direction.clone()) : camera.position.clone().sub(orbit.target);
    front.normalize();
    const box = new T.Box3();
    for (const p of parts) {
      if (!p.data.authoritativeBounds || p.accessory && !state.accessories) continue;
      const b = p.data.authoritativeBounds, part = new T.Box3(V(b.min), V(b.max));
      box.union(part);
      const open = p.hinge && state.door ? p.poses.open : p.batteryHinge && state.batteryOpen ? p.poses.battery_open : null;
      if (open) box.union(part.applyMatrix4(new T.Matrix4().compose(open.p, open.q, open.s).multiply(p.stopMatrix.clone().invert())));
    }
    if (!resize && batteries?.active) {
      const frame = new T.Matrix4().lookAt(front, new T.Vector3(), camera.up);
      batteries.placeRest(new T.Vector3().setFromMatrixColumn(frame, 0), box);
    }
    if (batteries?.active) box.union(batteries.restBounds());
    const center = box.getCenter(new T.Vector3());
    const position = center.clone().addScaledVector(front, fitBoxDistance(box, front, camera.up, camera.aspect, camera.fov ?? 32)), up = camera.up.clone();
    to(center.toArray(), position.toArray(), resize ? 0 : .38);
    cellsFit = {direction: front, up, center, position};
    return batteries?.active ? batteries.rest : true;
  }
  function stillFittedCells() {
    const {camera, orbit} = stage;
    return needsBatteryFit() && cellsFit && (tween || (
      camera.position.distanceToSquared(cellsFit.position) < 1e-8 &&
      orbit.target.distanceToSquared(cellsFit.center) < 1e-8 && camera.zoom === 1));
  }
  function refitCells() {
    if (stage.cassette?.active) return refitCassette();
    if (stillFittedCells()) fitCells(cellsFit.direction, true);
  }

  function fitExploded(direction = [1.8, 0.8, 1.35]) {
    const { camera } = stage, bounds = layout().bounds, center = V(bounds.center), forward = V(direction).normalize(), right = new T.Vector3().crossVectors(camera.up, forward).normalize(), up = new T.Vector3().crossVectors(forward, right), tan = Math.tan(16 * Math.PI / 180);
    let distance = 0;
    for (const x of [bounds.min[0], bounds.max[0]]) for (const y of [bounds.min[1], bounds.max[1]]) for (const z of [bounds.min[2], bounds.max[2]]) {
      const v = new T.Vector3(x, y, z).sub(center), depth = v.dot(forward);
      distance = Math.max(distance, depth + Math.abs(v.dot(right)) / (tan * camera.aspect * 0.73), depth + Math.abs(v.dot(up)) / (tan * 0.72));
    }
    to(center.toArray(), center.clone().addScaledVector(forward, distance).toArray());
  }

  /** Moves to the close-up of one control (volume, tone, …), allowing for the service view's offset. */
  function controlView(key) {
    const { camera } = stage;
    camera.up.set(0, 1, 0);
    const views = config.viewer.controlCameras;
    let view = views[key];
    if (state.view === "service") {
      if (config.viewer.serviceControlCameras[key]) view = config.viewer.serviceControlCameras[key];
      else {
        const id = config.roles.controlCloseup[key], offset = parts.find((p) => p.data.id === id)?.data.service || [0, 0, 0];
        view = view.map((point) => point.map((v, i) => v + offset[i]));
      }
    }
    if (view) to(...view);
  }

  /** Advances the glide by dt seconds. */
  function step(dt) {
    if (!tween) return;
    const { camera, orbit } = stage, x = tween;
    x.t += dt;
    const t = x.duration > 0 ? clamp(x.t / x.duration, 0, 1) : 1, k = t * t * (3 - 2 * t);
    orbit.target.lerpVectors(x.from, x.to, k);
    if (t === 1) {
      camera.position.copy(x.end);
      camera.up.copy(x.up);
      tween = null;
    } else {
      // Use the instantaneous screen vertical so a drag can take over even
      // halfway through a transition between differently oriented cutaways.
      const rotation = camera.quaternion.slerpQuaternions(x.startRotation, x.endRotation, k);
      camera.up.set(0, 1, 0).applyQuaternion(rotation);
      const radius = T.MathUtils.lerp(x.startRadius, x.radius, k);
      camera.position.set(0, 0, radius).applyQuaternion(rotation).add(orbit.target);
    }
    if (camera.isOrthographicCamera) {
      camera.zoom = x.startZoom ** (1 - k);
      camera.updateProjectionMatrix();
    }
    camera.lookAt(orbit.target);
    camera.updateMatrixWorld();
  }

  function restore(view) {
    setProjection(view.projection);
    tween = cassetteFit = cellsFit = null;
    const {camera, orbit} = stage;
    camera.position.fromArray(view.position);
    orbit.target.fromArray(view.target);
    camera.up.fromArray(view.up).normalize();
    camera.zoom = view.zoom;
    if (camera.isOrthographicCamera) {
      const top = view.extent, right = top * camera.aspect;
      Object.assign(camera,{top, bottom:-top, right, left:-right});
      updateZoomLimits();
    }
    camera.lookAt(orbit.target);
    camera.updateProjectionMatrix();
    orbit.update();
    invalidate();
  }
  return { restore, to, setProjection, setPanMode, preset, fitCassette, refitCassette, fitCells, refitCells, fitExploded, controlView, handleKey, step, stop: () => { tween = null; }, get moving() { return Boolean(tween); },
    updateClipRange: () => updateClipRange(stage.camera, stage.orbit.target) };
}
