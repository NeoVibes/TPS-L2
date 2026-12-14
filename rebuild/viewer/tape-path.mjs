import * as T from 'three';
import {TAPE_LENGTH_MM, packRadii} from './tape.mjs';

// Cassette dimensions in assembled mm. The changing pack radii move the
// two tangents. The corner rollers both see the same signed tape distance.
const guideRadius = 3.9, stepX = 17.25 - (-10.8), stepY = 32.4 - 13.8;
const wrap = r => Math.atan2(stepY, stepX) + Math.acos((r - guideRadius) / Math.hypot(stepX, stepY));
const ribbon = `
  float hand = sign(tapeXY.y + 7.45);
  float across = abs(tapeXY.y + 7.45) - 39.85;
  vec2 vGuide = vec2(tapeXY.x - 17.25, across);
  float aGuide = hand < 0.0 ? wraps.x : wraps.y;
  float pastGuide = dot(vGuide, vec2(-sin(aGuide), cos(aGuide)));
  float tapeS = across;
  if (pastGuide > 0.0 && vGuide.x < 3.92*cos(aGuide)) tapeS = 3.9185*aGuide + pastGuide;
  else if (across > 0.0) tapeS = 3.9185*atan(across,vGuide.x);
  tapeS = (39.85+tapeS)*hand - tapeTravel;
  float blur = max(fwidth(tapeS), abs(tapeSweep));
  diffuseColor.rgb *= 1.0 + 0.16*cos(tapeS*1.57079633)*(1.0-smoothstep(0.3,2.0,blur));
  float mark = abs(mod(tapeS+12.0,24.0)-12.0);
  float cue = (1.0-smoothstep(0.38,0.82+min(blur,1.5),mark))*(1.0-smoothstep(1.5,10.0,blur));`;
const roller = `
  vec2 localRoll = tapeXY - vec2(17.25, tapeXY.y < -7.45 ? -47.3 : 32.4);
  diffuseColor.rgb *= 1.0 + 0.12*cos(atan(localRoll.y,localRoll.x)+0.45);
  float cue = (1.0-smoothstep(0.16,0.30+min(fwidth(localRoll.y),0.25),abs(localRoll.y)))*step(1.65,localRoll.x)*(1.0-smoothstep(0.25,2.0,abs(tapeSweep)));`;
// Rotate both roller meshes around their own stationary axles, including
// their normals. Sample the finish in the material's original coordinates.
const turnRoller = `
  vec2 axle = vec2(17.25, position.y < -10.30 ? -50.15 : 29.55);
  float c = cos(tapeTravel), s = sin(tapeTravel);
  mat2 guideTurn = mat2(c,s,-s,c);
  objectNormal.xy = guideTurn * objectNormal.xy;`;
const winding = `
  vec2 xyPack = tapeXY - packCentre;
  float aPack = atan(xyPack.y,xyPack.x);
  float rPack = length(xyPack);
  diffuseColor.rgb *= 1.0 + 0.14*cos(3.0*aPack+0.6*rPack)+0.09*sin(7.0*aPack+0.4*rPack);
  float cue = 0.22*(1.0-smoothstep(0.10,0.28+min(fwidth(xyPack.y),0.25),abs(xyPack.y)))*step(10.65,xyPack.x);`;

export function installTapePath(mesh, spec, ownerPose) {
  const kind = spec.features?.[0]?.kind;
  const body = kind === 'tape_ribbon' ? ribbon : kind === 'wound_tape_pack' ? winding :
    ['guide_roller','guide_roller_rim'].includes(kind) ? roller : null;
  if (!body) return;
  const matrix = new T.Matrix4().compose(new T.Vector3().fromArray(ownerPose[0]),new T.Quaternion().fromArray(ownerPose[1]),new T.Vector3().fromArray(ownerPose[2]));
  const u = {tapeFrame:{value:matrix},packCentre:{value:new T.Vector2().fromArray(ownerPose[0])},wraps:{value:new T.Vector2()},tapeTravel:{value:0},tapeSweep:{value:0},tapeCues:{value:0}};
  mesh.userData.tapePath = {kind, u};
  mesh.userData.cueMaterials = [false,true].map(highlight => {
    const m = mesh.material.clone();
    if (highlight) m.emissive.setRGB(.045,.025,.003);
    m.customProgramCacheKey = () => 'tape-path-2-'+kind;
    m.onBeforeCompile = shader => {
      Object.assign(shader.uniforms,u);
      const rotate = body === roller ? 'transformed.xy=axle+guideTurn*(transformed.xy-axle);' : '';
      shader.vertexShader = 'uniform mat4 tapeFrame; uniform float tapeTravel; varying vec2 tapeXY;\n'+shader.vertexShader
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n'+(rotate ? turnRoller : ''))
        .replace('#include <project_vertex>', 'tapeXY=(tapeFrame*vec4(transformed,1.0)).xy;\n'+rotate+'\n#include <project_vertex>');
      shader.fragmentShader = 'varying vec2 tapeXY; uniform vec2 wraps, packCentre; uniform float tapeTravel, tapeSweep, tapeCues;\n'+shader.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\n'+body+'\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.92,0.80,0.55),cue*tapeCues);');
    };
    return m;
  });
  mesh.material = mesh.userData.cueMaterials[0];
  stepTapePath(mesh,0,0,false);
}

export function stepTapePath(mesh,p,previous,enabled) {
  const path = mesh.userData.tapePath;
  if (!path) return;
  const {kind,u} = path;
  u.tapeCues.value = Number(Boolean(enabled));
  if (kind === 'wound_tape_pack') return;
  const strip = kind === 'tape_ribbon';
  const unit = strip ? 1 : guideRadius;
  const distance = (p-(previous ?? p))*TAPE_LENGTH_MM;
  u.tapeTravel.value = (p*TAPE_LENGTH_MM/unit) % (strip ? 24 : 2*Math.PI);
  u.tapeSweep.value = Math.abs(distance) > 50 ? 0 : distance*0.5/unit;
  if (strip) {
    const r = packRadii(p);
    u.wraps.value.set(wrap(r.supply),wrap(r.takeup));
  }
}
