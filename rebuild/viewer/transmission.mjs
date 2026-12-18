// The motor shaft is the only speed input. Trace each driven part in
// radians per shaft radian. For the two reels the moving tape supplies
// their exact angles at the current pack radii. All lengths are mm.
import {TAPE, REEL_SIDE} from './tape.mjs';
import {driveNumber} from './drive-numbers.mjs';
import {fitSecondaryBelt} from './belt-fit.mjs';
import config from '../config/model.json' with {type:'json'};

const primaryPinion = driveNumber('gear.primary_pinion.teeth');
const secondaryTeeth = driveNumber('gear.secondary.teeth');
const secondaryPinion = driveNumber('gear.secondary_pinion.teeth');
const thirdTeeth = driveNumber('gear.third.teeth');
const idlerStepRadius = driveNumber('middle_pulley.idler_step_radius');
const referencePackRadius = driveNumber('tape.reference_pack_radius');
const windRetention = 1 - driveNumber('fr_pulley.slip_while_winding') / 100;
const windPinion = driveNumber('gear.fr_pulley_pinion.teeth');
const windBTeeth = driveNumber('gear.fr_gear_b.teeth');
const windATeeth = driveNumber('gear.fr_gear_a.teeth');
const windASmall = driveNumber('gear.fr_gear_a_small_tier.teeth');
const supplyBTeeth = driveNumber('gear.s_gear_b.teeth');
const supplyATeeth = driveNumber('gear.s_gear_a.teeth');
const takeupTeeth = driveNumber('gear.takeup.teeth');
const takeupStep = driveNumber('gear.takeup.step_teeth');
const stepMate = driveNumber('gear.step_mate.teeth');

const modes = ['play','ff','rew'];
const rotor = /^MTR-(004|005|02[0-9])$/;

// Start from fresh part wrappers. Fit the belt before tracing the ratios,
// then use the driven cam speed for shut-off. Keep the native data intact.
export function createDrive(parts) {
  const fitBelt = fitSecondaryBelt(parts);
  const transmission = createTransmission(parts);
  const cam = parts.find(p => p.data.id === config.roles.autoStop.cam);
  if (cam?.spin.play) {
    const rate = transmission.play.rate.get(cam.data.id) ?? 0;
    cam.spin = {...cam.spin, play: {...cam.spin.play, rate}};
  }
  return {transmission, fitBelt, cam};
}

export function createTransmission(parts) {
  const byId = new Map(parts.map(p => [p.data.id,p]));
  const has = (...ids) => ids.every(id => byId.has(id));
  function radius(id) {
    const b = byId.get(id)?.data.authoritativeBounds;
    return b ? (b.max[0]-b.min[0])/2 : 0;
  }
  // A transfer must have a driving member, an actual connection and an
  // installed follower. Neither an isolated axle nor a saved animation
  // speed can drive a missing link.
  function belt(input,id,driver,driven) {
    const b = byId.get(id)?.data.belt;
    if (!input || !has(driver,driven) || b?.driverId !== driver) return 0;
    if (!Number.isFinite(b.mmPerDriverRadian) || !b.contacts?.every(c=>has(c.owner))) return 0;
    const pitch = owner => b.contacts.find(c => c.owner===owner)?.pitch_radius_mm;
    if (!(pitch(driver)>0 && pitch(driven)>0)) return 0;
    return input*Math.abs(b.mmPerDriverRadian)/pitch(driven);
  }
  const through = (input,part,ratio=1) => input && has(part) && Number.isFinite(ratio) ? input*ratio : 0;
  const fly = belt(1,'BLT-001','MTR-005','MEC-011');
  const reverse = belt(1,'BLT-001','MTR-005','DRV-022');
  const middle = belt(fly,'BLT-002','MEC-011','DRV-020');
  const primary = through(middle,'DRV-015');
  const secondary = through(primary,'DRV-016',primaryPinion/secondaryTeeth);
  const cam = through(secondary,'CAM-010',secondaryPinion/thirdTeeth);

  // PLAY has two branches. The capstan meters tape. The smaller step on
  // the middle pulley drives the rubber idler and slipping take-up clutch.
  const capstan = through(fly,'BAY-052');
  const linear = capstan * radius('BAY-052');
  const pinch = through(linear,'BAY-061',1/radius('BAY-061'));
  const forward = through(through(middle,'FWD-020'),'FWD-021',idlerStepRadius/radius('FWD-021'));
  const drum = through(forward,'CLT-030',radius('FWD-021')/radius('CLT-030'));

  // In FF and REW the winding tyre bears on the main-belt flywheel.
  // Running slip is estimated. The other belt still drives the cam.
  const tyre = through(fly,'DRV-023',windRetention*radius('MEC-011')/radius('DRV-023'));
  const windHub = through(tyre,'DRV-021');
  const windB = through(windHub,'DRV-013',windPinion/windBTeeth);
  const windA = through(windB,'DRV-012',windBTeeth/windATeeth);
  const fixed = {
    'MEC-011':fly, 'BAY-052':capstan, 'DRV-022':reverse, 'DRV-020':middle,
    'DRV-015':primary, 'DRV-016':secondary, 'CAM-010':cam
  };
  const drive = {};
  for (const mode of modes) {
    const play=mode==='play', rew=mode==='rew';
    const shaft = has('MTR-020','MTR-021','MTR-022') ? Math.abs(byId.get('MTR-004')?.spin[mode]?.rate ?? 0) : 0;
    const ratio = {...fixed,...(play ?
      {'BAY-061':pinch,'FWD-020':forward,'FWD-021':forward,'CLT-030':drum} :
      {'DRV-023':tyre,'DRV-021':windHub,'DRV-013':windB,'DRV-012':windA})};

    // Propagate each free-running (empty deck) rate and the corresponding
    // loaded gear ratio separately. The passive side gets no free drive.
    const reelRatio = new Map();
    const link = (id,input,relative=1) => {
      const value = through(input,id);
      ratio[id] = value*relative;
      if (has(id)) reelRatio.set(id,relative);
      return value;
    };
    const clutch = has('CLT-031','CLT-032') ? through(drum,'CLT-010') : 0;
    const feed = rew ? through(windA,'DRV-011',windASmall/supplyBTeeth)*supplyBTeeth/supplyATeeth :
      play ? clutch : windA*windATeeth/takeupTeeth;
    const driven = rew ? through(feed,'DRV-010') : through(feed,'DRV-014');
    const spindle = rew ? 'BAY-031' : 'BAY-030';
    const tape = has('MEDIA-003','MEDIA-004','MEDIA-005','MEDIA-006');
    const output = tape && has(spindle,rew?'DRV-100':'DRV-104',rew?'BAY-021':'BAY-020') ? driven : 0;
    // With the take-up path open the model does not feed loose tape.
    const tapePerRad = play ? (pinch && output ? linear/TAPE.speedMmPerS : 0) : output/TAPE.windRadPerS[mode];
    const speed = shaft*tapePerRad;

    // A seated cassette back-drives the far spindle through the tape. Each
    // list follows the actual transfer direction for that mode.
    const supply = rew ? ['DRV-010','DRV-100','BAY-021','BAY-031','MEDIA-003','MEDIA-004']
                       : ['MEDIA-004','MEDIA-003','BAY-031','BAY-021','DRV-100','DRV-010'];
    const takeup = rew ? ['MEDIA-006','MEDIA-005','BAY-030','BAY-020','DRV-104','DRV-014']
                       : ['DRV-014','DRV-104','BAY-020','BAY-030','MEDIA-005','MEDIA-006'];
    function side(chain,input) {
      for (const id of chain) {
        if (!has(id)) break;
        link(id,input);
      }
    }
    side(supply,rew ? feed : 0);
    side(takeup,rew ? 0 : feed);
    if (reelRatio.has('DRV-010')) link('DRV-011',ratio['DRV-010'],supplyATeeth/supplyBTeeth);
    if (reelRatio.has('DRV-014')) {
      link('DRV-017',ratio['DRV-014'],takeupStep/stepMate);
      for (const id of ['CLT-010','CLT-031','CLT-032']) link(id,ratio['DRV-014']);
      if (!play) link('CLT-030',ratio['DRV-014']);
    }
    const rate = new Map(), perRadian = new Map();
    for (const {data,spin} of parts) {
      const id=data.id;
      if (!spin[mode]) continue;
      // Local axes are already oriented for each gear's side of the mesh.
      const sign = Math.sign(spin[mode].rate) || 1;
      const factor = sign*(rotor.test(id) ? 1 : ratio[id] ?? 0);
      perRadian.set(id,factor);
      if (reelRatio.has(id)) reelRatio.set(id,sign*reelRatio.get(id));
      // The reference export quotes speeds at a fixed pack radius. Loaded
      // animation uses the change in actual pack radius instead.
      const nominal = reelRatio.has(id) ? (speed ? play ? linear/referencePackRadius : feed : 0)*reelRatio.get(id) : factor;
      rate.set(id,shaft*nominal);
    }
    drive[mode] = {shaft,speed,rate,perRadian,reelRatio};
  }
  return drive;
}

// All loaded reel followers use the actual change of pack radius. Unknown
// parts stay stationary. A removed cassette leaves only the driven spindle.
export function transmittedAngle(train, id, shaftAngle, turns) {
  const side = REEL_SIDE.get(id);
  if (turns && side && (side !== 'drum' || train.reelRatio.has(id))) {
    const angle = turns[side === 'drum' ? 'takeup' : side];
    return angle*(train.reelRatio.get(id) ?? 0);
  }
  return shaftAngle*(train.perRadian.get(id) ?? 0);
}
