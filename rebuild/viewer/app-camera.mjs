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

  return { to, setProjection, setPanMode, preset, fitExploded, controlView, handleKey, step, stop: () => { tween = null; }, get moving() { return Boolean(tween); },
    updateClipRange: () => updateClipRange(stage.camera, stage.orbit.target) };
}
