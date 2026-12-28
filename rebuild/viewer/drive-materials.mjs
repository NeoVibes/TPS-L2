import * as T from 'three';

// Fitted radius (mm), angular offset for the optional mark and finish.
// DRV-020 already has its own red lacquer dot.
const wheels=new Map([
 ['MEC-011',[12.9,2.31,'brass']],['DRV-022',[5.05,-.72,'brass']],
 ['DRV-023',[6,1.30,'rubber']],['FWD-021',[4,-2.38,'rubber']],
 ['BAY-061',[4.5,.49,'rubber']],['CLT-030',[8.25,-.98,'polymer']],
 ['DRV-014',[9.3,1.82,'polymer']],['DRV-011',[9.3,.65,'polymer']],
 ['DRV-010',[6.3,-1.26,'polymer']],['CAM-010',[6.9,2.78,'polymer']],
 ['DRV-012',[4.2,.18,'polymer']],['DRV-013',[5.25,-1.9,'polymer']],
 ['DRV-016',[4.8,1.74,'polymer']],['DRV-017',[6,-.36,'polymer']]
]);
const wheelSpin=p=>wheels.has(p.id)&&Object.values(p.spin??{})[0];
export const hasDriveSurface=p=>Boolean(p.belt||p.motorWitness||wheelSpin(p));

/** Belt surfaces and optional motion marks use the same pulley travel. */
export function makeDriveMaterial(base,part,{highlight=false,enabled,travel,exposure}={}) {
 const belt=part.belt,witness=part.motorWitness;
 const hub=wheelSpin(part);
 if(!belt&&!witness&&!hub)return null;
 const material=base.clone();
 if(highlight)material.emissive.setRGB(.045,.03,.006);
 const uniforms={cueEnabled:enabled||{value:1},cueExposure:exposure||{value:0}};
 let vertexHeader,vertexBody,fragmentHeader,mask;
 if(belt) {
  material.color.setRGB(.006,.007,.009);material.roughness=.88;material.metalness=0;
  Object.assign(uniforms,{beltTravel:travel||{value:0},beltLength:{value:belt.loopLengthMm},stripeWidth:{value:belt.stripeWidthMm}});
  vertexHeader='attribute float beltS; varying float vBeltS;';
  vertexBody='vBeltS = beltS;';
  // A continuous rubber surface passes through the fixed path. Interpolate
  // periodic samples in arc length, filtering details smaller than a pixel.
  fragmentHeader=`varying float vBeltS; uniform float beltTravel; uniform float beltLength; uniform float stripeWidth;
   float rubberSample(float cell, float period) {
     float n = fract(mod(cell, period)*0.1031);
     n *= n + 33.33;
     return fract(n * (n+n)) - 0.5;
   }
   float rubberGrain(float turns, float period) {
     float phase = turns * period;
     float cell = floor(phase);
     float fade = 1.0 - smoothstep(0.30, 0.85, max(fwidth(phase),abs(cueExposure)*period/beltLength));
     return fade * mix(rubberSample(cell, period), rubberSample(cell+1.0, period),
       smoothstep(0.0, 1.0, fract(phase)));
   }`;
  mask=`float shutter = clamp(cueExposure,-stripeWidth,stripeWidth);
   float beltCenter = vBeltS - beltTravel + 0.5 * shutter;
   float beltTurns = beltCenter / beltLength;
   float grain = rubberGrain(beltTurns, 61.0) * 0.18 + rubberGrain(beltTurns, 407.0) * 0.36;
   diffuseColor.rgb *= 1.0 + grain;
   float cueDistance = abs(mod(beltCenter+0.5*beltLength,beltLength)-0.5*beltLength);
   float cueAA = clamp(fwidth(vBeltS),0.01,stripeWidth*0.5);
   // Integrate a moving stripe across the seam. Retain spatial AA at rest.
   float span = max(abs(shutter), 2.0*cueAA);
   float overlap = min(cueDistance+span*0.5, stripeWidth*0.5) - max(cueDistance-span*0.5,-stripeWidth*0.5);
   float cueMask = clamp(overlap/span,0.0,1.0);
   if(abs(cueExposure)<2.0*cueAA) cueMask = 1.0-smoothstep(stripeWidth*0.5-cueAA,stripeWidth*0.5+cueAA,cueDistance);`;
 } else if(hub) {
  const [radius,offset,finish]=wheels.get(part.id);
  const axis=new T.Vector3(...hub.axis).normalize();
  const u=new T.Vector3(1,0,0).addScaledVector(axis,-axis.x).normalize().applyAxisAngle(axis,offset);
  const v=new T.Vector3().crossVectors(axis,u).normalize();
  const ink=finish==='brass'?[.13,.063,.018]:finish==='rubber'?[.30,.28,.23]:[.16,.105,.055];
  Object.assign(uniforms,{cueCenter:{value:new T.Vector3(...hub.center)},cueU:{value:u},cueV:{value:v},
    cueRadius:{value:radius},cueInk:{value:new T.Vector3(...ink)},cueFinish:{value:finish==='brass'?1:0}});
  vertexHeader='varying vec3 vCuePosition;';
  vertexBody='vCuePosition=position;';
  fragmentHeader=`varying vec3 vCuePosition; uniform vec3 cueCenter, cueU, cueV, cueInk; uniform float cueRadius, cueFinish;
   float wheelSinc(float a){return abs(a)<0.0001 ? 1.0 : sin(a)/a;}`;
  mask=`vec3 cueP=vCuePosition-cueCenter;
   vec2 dWheel=vec2(dot(cueP,cueU),dot(cueP,cueV));
   float radiusMM=max(length(dWheel),0.01);
   float ring=radiusMM/cueRadius;
   float px=max(fwidth(radiusMM),0.008);
   // Use a shorter exposure for polished metal so a turning flywheel
   // remains readable even on a slow frame. Its angle is still shaft-locked.
   float shutter=clamp(cueExposure,-6.28318531,6.28318531);
   if(cueFinish>0.5) shutter=clamp(shutter,-0.115,0.115);
   float span=abs(shutter);
   float theta=atan(dWheel.y,dWheel.x+0.000001)+0.5*shutter;
   // Filter the radial tool marks and integrate the uneven finish over
   // the shutter angle so the wheels remain legible at running speed.
   float wear=cos(theta+0.6)*wheelSinc(0.5*span)+0.5*sin(theta*3.0-0.7)*wheelSinc(1.5*span);
   float turned=sin(radiusMM*22.0)*cueFinish*(1.0-smoothstep(0.045,0.15,px));
   diffuseColor.rgb*=1.0+smoothstep(0.18,0.60,ring)*((0.12+0.18*cueFinish)*wear+0.08*turned);
   float delta=abs(mod(theta+3.14159265,6.28318531)-3.14159265);
   float halfMark=clamp((0.22+0.22*cueFinish)/cueRadius,0.021,0.078);
   float halfSpan=max(span*0.5,px/radiusMM*0.55);
   float cover=max(0.0,min(delta+halfSpan,halfMark)-max(delta-halfSpan,-halfMark));
   cover+=max(0.0,delta+halfSpan+halfMark-6.28318531);
   float lengthMM=cueRadius*(0.08+0.058*cueFinish);
   float face=1.0-smoothstep(lengthMM,lengthMM+px,abs(radiusMM-cueRadius*0.75));
   float cueMask=0.83*face*clamp(cover/(2.0*halfSpan),0.0,1.0);`;
 } else {
  const axis=new T.Vector3().fromArray(witness.axis).normalize();
  const u=new T.Vector3(1,0,0).addScaledVector(axis,-axis.x).normalize(),v=new T.Vector3().crossVectors(axis,u).normalize();
  Object.assign(uniforms,{cueCenter:{value:new T.Vector3().fromArray(witness.center)},cueAxis:{value:axis},cueU:{value:u},cueV:{value:v},cueEnd:{value:witness.endProjection},cueRadius:{value:witness.radiusMm}});
  const backMark=witness.kind==='pulley'&&Number.isFinite(witness.backProjection);
  if(backMark)uniforms.cueBack={value:witness.backProjection};
  vertexHeader='varying vec3 vCuePosition; varying vec3 vCueNormal;';
  // Owner-local coordinates: these masks have no time/phase uniform.
  vertexBody='vCuePosition=position; vCueNormal=normal;';
  fragmentHeader='varying vec3 vCuePosition; varying vec3 vCueNormal; uniform vec3 cueCenter; uniform vec3 cueAxis; uniform vec3 cueU; uniform vec3 cueV; uniform float cueEnd; uniform float cueRadius;';
  const shape=witness.kind==='shaft'
   ? 'float cueShape=length(vec2(cueX-cueRadius*0.48,cueY))-cueRadius*0.21;'
   : 'float cueShape=max(abs(cueY)-0.16,max(cueRadius*0.28-cueX,cueX-cueRadius*1.02));';
  mask=`vec3 cueP=vCuePosition-cueCenter;
   // Integrate the owner-local masks over the trailing angle. One full
   // turn already samples every direction. All fragments use the same count.
   float sweep=clamp(cueExposure,-6.28318531,6.28318531);
   int samples=max(1,int(ceil(abs(sweep)*10.0)));
   vec3 cueN=normalize(vCueNormal);
   float cueTotal=0.0;
   for(int k=0;k<samples;++k) {
    float a=sweep*(float(k)+0.5)/float(samples);
    vec3 edgeU=cos(a)*cueU-sin(a)*cueV;
    vec3 edgeV=sin(a)*cueU+cos(a)*cueV;
    float cueX=dot(cueP,edgeU),cueY=dot(cueP,edgeV);
   ${shape}
   float cueAA=max(fwidth(cueShape),0.015);
   float cueMask=(1.0-smoothstep(-cueAA,cueAA,cueShape))*step(0.7,dot(normalize(vCueNormal),cueAxis))*step(abs(dot(cueP,cueAxis)-cueEnd),0.12);`;
  if(backMark){
   fragmentHeader+=' uniform float cueBack;';
   // A small dot on the opposite/lower face remains fixed to the brass surface.
   mask+=`float cueBackShape=length(vec2(cueX-cueRadius*0.72,cueY))-0.22;
    float cueBackAA=max(fwidth(cueBackShape),0.015);
    float cueBackMask=(1.0-smoothstep(-cueBackAA,cueBackAA,cueBackShape))*step(0.7,-dot(normalize(vCueNormal),cueAxis))*step(abs(dot(cueP,cueAxis)-cueBack),0.12);
    cueMask=max(cueMask,cueBackMask);`;
   // The lower flange is seen edge-on in Belt drive: mark its outer rim too.
   mask+=`float cueRimShape=length(vec2(cueY,dot(cueP,cueAxis)-(cueEnd-0.375)))-0.17;
    float cueRimAA=max(fwidth(cueRimShape),0.015);
    float cueRimMask=(1.0-smoothstep(-cueRimAA,cueRimAA,cueRimShape))*step(cueRadius*0.8,cueX)*step(0.7,dot(cueN,edgeU));
    cueMask=max(cueMask,cueRimMask);`;
  }
  mask+=`
    cueTotal+=cueMask;
   }
   float cueMask=cueTotal/float(samples);`;
 }
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,uniforms);
  shader.vertexShader=vertexHeader+'\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+vertexBody);
  shader.fragmentShader='uniform float cueEnabled; uniform float cueExposure;\n'+fragmentHeader+'\n'+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n'+mask+'\ndiffuseColor.rgb=mix(diffuseColor.rgb,'+(hub?'cueInk':'vec3(0.98)')+',cueMask*cueEnabled);');
 };
 material.customProgramCacheKey=()=>`drive-cue-v6-${belt?'belt':hub?'wheel':witness.kind}-${Number.isFinite(witness?.backProjection)}`;
 material.userData.driveCueUniforms=uniforms;
 return material;
}
