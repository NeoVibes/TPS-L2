import config from '../config/model.json' with {type:'json'};
import {interpolateSamples} from './model-controls.mjs';
import {tapeKeyWeights} from './tape.mjs';
// Native shape-key displacements in owner coordinates. These are reconstructed
// spring paths; they do not simulate force, compliance or contact pressure.
const clamp = value => Math.max(0, Math.min(1, value));
export function deformationWeights(deformation,{pose='stop',stretch=0,playTravel=0,tone='high',toneTouched=false,view='assembled',batteryRelease=0,stopTravel=0,shutoff=null,tapePosition=0,accessories=false,cells=accessories,plugs=null,cassetteTab=0,doorArm}={}){
 const disconnected=['exploded','catalog','service'].includes(view);
 // Tape keys (the packs, the ribbon's runs) follow the tape position in every view.
 const tape=deformation.targets.some(t=>t.tape)?tapeKeyWeights(deformation.targets,tapePosition):null;
 return deformation.targets.map((target,index)=>{
  let weight;const curve=target.controlCurve;
  if(target.tape)weight=tape[index];
  // A key the plug-in states move (a socket spring, a cord's end) follows its accessory's plug: its state and how far in.
  else if(target.plug){const m=plugs?.[target.plug.accessory];weight=m&&m.shown===target.plug.state?interpolateSamples(target.plug.samples,m.insertion,'weight'):target.initial;}
  else if(curve){
   const values={tone:disconnected||!toneTouched?.5:tone==='low'?0:1,play:disconnected?0:clamp(playTravel),stop:['exploded','catalog'].includes(view)?0:clamp(stopTravel),battery:['exploded','catalog'].includes(view)?0:clamp(batteryRelease),cells:cells?1:0};   // the springs meet the cells when the cells are in
   if(!(curve.channel in values))throw Error('Unknown native control curve '+curve.channel);
   weight=interpolateSamples(curve.samples,values[curve.channel],'weight');
  }else if(config.deformation.channels.transport.includes(deformation.owner))weight=target.weights[disconnected?'stop':pose];
  // A spring on the shut-off lever takes the lever's own mix of poses (its rock on the cam and its shut-off stages).
  else if(config.deformation.channels.shutoff.includes(deformation.owner))weight=['exploded','catalog'].includes(view)?target.weights.stop:(shutoff||[[pose,1]]).reduce((sum,[name,w])=>sum+w*target.weights[name],0);
  else if(deformation.owner===config.deformation.channels.stretch)weight=stretch;
  // The spring behind the door's stop arm follows its head (door-arm.mjs).
  else if(deformation.owner===config.deformation.channels.door)weight=doorArm??target.initial;
  // The spring tab behind the cassette leans back as the cassette turns against it.
  else if(deformation.owner===config.deformation.channels.cassette)weight=cassetteTab;
  else throw Error('Missing native deformation curve for '+deformation.owner);
  if(!Number.isFinite(weight))throw Error('Missing native deformation weight for '+deformation.owner+'/'+target.name);
  return weight-target.initial;
 });
}
export function applyDeformationPositions(base, targets, weights, output = new Float32Array(base.length)) {
  if (targets.length !== weights.length || targets.some(t => t.positions.length !== base.length)) throw new Error('Native deformation topology mismatch');
  for (let i = 0; i < base.length; i++) {
    let value = base[i];
    for (let j = 0; j < weights.length; j++) value += targets[j].positions[i] * weights[j];
    output[i] = value;
  }
  return output;
}
