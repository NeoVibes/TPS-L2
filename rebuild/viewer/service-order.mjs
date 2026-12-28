// Sony 9-954-823-12, printed pp. 5–6 specifies the exterior sequence
// and two independent board branches. Below those, this is a workable
// order inferred from exploded views 6-1..6-4, edit/parts-ledger.csv and
// the accessible faces of this particular build. Keep fixed chassis
// posts on the chassis. Estimated fasteners are added separately by service-mounts.
// Vectors point out of the assembled player in the viewer's STOP frame.
const front = [0,0,1], rear = [0,0,-1], top = [0,1,0], right = [1,0,0], left = [-1,0,0];
const unit = v => v.map(c => c/Math.hypot(...v));
const list = names => names.split(/\s+/).filter(Boolean);

// The mouth of a split clip must pass its pin before the clip is
// lifted. The opening angles come from radial gaps around each actual
// shaft in the STOP meshes. Travel clears both outside radii by 0.1 mm.
// The two closed nylon retainers and the long lid pin come off axially.
export function clipRelease(id) {
  switch (id) {
    case 'STP-013': case 'STP-018': return [0,3.1,0];
    case 'HDC-023': case 'HDC-032': return [2.15,0,0];
    case 'LCK-003': return [0,0,-2.5];
    case 'SPL-010': return [1.5,-2.6,0];
    case 'LVB-020': return [-2.01,-3.48,0];
    case 'RLC-020': return [1.5,2.6,0];
    case 'FWD-251': return [-2.29*Math.cos(11*Math.PI/180),-2.29*Math.sin(11*Math.PI/180),0];
    case 'FWD-252': return [-2.29,0,0];
    case 'STF-251': case 'CAM-251': case 'DRV-250': case 'DRV-251':
    case 'DRV-256': return [-2.3,0,0];
    default: return [0,0,0];
  }
}

export function serviceOrder(parts) {
  const data = parts.map(p => p.data ?? p);
  const present = new Set(data.map(p => p.id));
  const assembly = name => data.filter(p => p.assembly === name).map(p => p.id);
  const family = prefix => data.filter(p => p.id.startsWith(prefix+'-')).map(p => p.id);
  const steps = [];
  function add(id,title,hint,direction,items,options = {}) {
    const members = a => [...new Set((Array.isArray(a) ? a : list(a || '')).filter(k => present.has(k)))];
    const screws = members(options.screws), clips = members(options.clips);
    // An untouched adjuster travels with its own assembly. A removed
    // adjuster stays in the tray until the user explicitly replaces it.
    const adjustments = members(options.adjustments);
    const ids = members(items).filter(k => !screws.includes(k) && !clips.includes(k));
    if (!ids.length && !screws.length && !clips.length) return;
    const camera = unit(options.camera || direction);
    steps.push({id,title,hint,ids,screws,clips,adjustments,direction:unit(direction),camera});
  }

  // The cassette and both cells have already been removed. Rear screws
  // carry front-grille assembly tags in the export but retain the cabinet.
  add('trim','Tone side plate','Release the three screws along the tone switch side.',left,
    [...assembly('tone-trim'),'CTL-08'],{screws:'SCR-T01 SCR-T02 SCR-T03',camera:[-1,.04,.27]});
  add('cabinet','Rear cabinet','Take out both rear screws. The battery door and catch stay with the shell.',rear,
    ['EXT-010',...assembly('battery-door'),...family('BCL')],
    {screws:'SCR-R01 SCR-R02',camera:[.12,.05,-1]});
  add('stop-arm','Door stop arm','Undo the small screw in the battery bay. Lift out the retainer, then the spring and the arm.',rear,
    'DSA-030 DSA-020 DSA-010',{screws:'DSA-040',camera:[-.12,-.35,-1]});
  add('lid','Cassette lid','Slide out the hinge shaft and lift the window and frame together.',front,
    assembly('lid'),{clips:'HINGE-010',camera:[-.28,-.45,1]});
  add('upper','Upper panel','Slide the top cover clear of the sockets and indicator lens.',top,
    'EXT-020',{camera:[-.22,.85,.7]});
  add('grille','Front grille','Undo the two front screws and ease the grille away from the sliders.',right,
    'GRL-001 GRL-657 GRL-716 GRL-717 CTL-05 CTL-06',
    {screws:'SCR-F01 SCR-F02',camera:[.32,.04,1]});
  add('liner','Cassette liner','Lift the liner straight over the two reel spindles. The spring tab stays riveted to the chassis.',front,
    'BAY-010 BAY-011',{screws:'BAY-040 BAY-041 BAY-042 BAY-043'});

  // Release the harness before lifting either board. Internal jumpers
  // and L601 stay with their own boards. Inter-board leads are tracked
  // separately at their actual terminals by the soldering controller.
  add('retainers','Harness tape and pads','Peel back the wire restraints and the foam over the servo pads.',rear,
    [...family('RET'),'SB-101','SB-102','SB-103']);
  add('main','Main amplifier board','Remove the tab and tone-side screws. Release the marked leads and lift the board with the volume control attached.',rear,
    assembly('main-board').filter(k => !/^(?:CTL-0[56]|VOL-0[45]1|RET-)/.test(k)),
    {screws:'MB-012 MB-013',camera:[.16,-.05,-1]});
  // With the board on the bench the long screw can leave from the cassette side.
  add('volume','Volume fixing on the lifted board','Undo the nut on the back. Turn the board over to withdraw the long screw.',rear,
    [],{screws:'VOL-061 VOL-060',camera:[.16,-.05,-1]});
  add('jack','Headphone jack board','Free the headphone and microphone connections. Lift both sockets with the board.',front,
    assembly('jack-board').filter(k => !/^(BAS|RET)-/.test(k)),
    {screws:'JCK-15',camera:[.14,.16,1]});
  add('microphone','Hot Line microphone','Ease the microphone capsule out with its cushion.',right,
    family('MIC'),{camera:[.64,.25,1]});
  add('base','Control base','Release the screw in the top edge of the control base, the silver one in its well and the black one in its far foot.',front,
    'BAS-001',{screws:'BAS-013 JCK-14',camera:[.1,1,.3]});
  add('indicator','Operation indicator','Free both LED leads before lifting the lens.',top,
    'EXT-061',{camera:[-.12,1,.45]});
  add('servo','Motor servo board','Undo the screw under the foam and free the motor leads. The speed trimmer stays on the board.',rear,
    [...assembly('servo-board').filter(k => !/^SB-10[123]$/.test(k)),'IND-601','IND-602','WIR-611','WIR-612']);
  add('dc','DC input jack','Undo both ear screws and free the leads. Draw the red wire out from under the bridge, then lift the jack and capacitor.',[0.0, 0.0, -1.0],
    'JCK-03 JCK-13 JCK-35 JCK-36 JCK-37 JCK-38 JCK-39 JCK-40 CAP-901',
    {screws:'JCK-31 JCK-32',camera:[.31,-.15,-1]});
  add('dc-bracket','DC jack bracket','Undo both dark screws. Slide the bracket out through the socket side and let the loose leads return.',[0.9701425001453319, 0.0, -0.24253562503633297],
    'JCK-33',{screws:'JCK-34 JCK-41',camera:[-.16,-.12,-1]});
  add('battery','Battery case','Reach the screws from the cassette side. Keep the small washer and pull ribbon with the case.',rear,
    [...family('BAT'),'BAY-071','WIR-PWR-09'],{screws:'BAT-050 BAT-051',camera:[-.12,-.12,1]});

  // Tape-side subassemblies. Leave azimuth and capstan end play alone
  // during routine teardown. Both settings are still operable separately.
  add('head','Playback head and carriage','Release the guides and pinch arm. Leave the azimuth setting in place for a routine strip.',front,
    [...family('HDC'),'BAY-060','BAY-061'],
    {screws:'HDC-011 HDC-041',clips:'HDC-023 HDC-032',adjustments:'HDC-010',camera:[.18,.08,1]});
  add('stop','Stop and eject levers','Free the guide clips. Keep the spring and washer with the levers.',front,
    'STP-002 STP-003 STP-004 STP-012 STP-020 CTL-04',
    {clips:'STP-013 STP-018'});
  add('control','Control bracket','Release the two small plates under the stop and eject levers.',front,
    'STP-001 STP-030 STP-033',{screws:'STP-015 STP-032 STP-016 STP-017'});
  add('power','Power switch','Lift the switch carrier with both contact leaves.',front,
    family('SWT'),{screws:'SWT-006'});

  // Rear drive. The secondary belt passes over the main drive and
  // has to clear the small step of the flywheel first.
  add('thrust','Capstan thrust bridge','Release the bridge screws. Leave the slotted end-play adjuster in the bridge.',rear,
    'THR-001 THR-003',{screws:'THR-010 THR-011',adjustments:'THR-003',camera:[.12,.12,-1]});
  add('secondary-belt','Secondary belt','Slip the belt off the small flywheel step and the white pulley.',rear,'BLT-002');
  add('main-belt','Motor belt','Lift the pale cap off the pulley shaft. Then lift the main loop clear of the motor pulley, guide and flywheel.',rear,'THR-002 BLT-001');
  add('flywheel','Flywheel and capstan','Pull the brass flywheel and shaft straight out. Keep the two washers in order.',rear,
    'MEC-011 MEC-012 MEC-013 BAY-052',{camera:[.23,-.12,-1]});
  add('sleeve','Capstan sleeve','Remove the three screws under the flywheel.',rear,
    'MEC-010 BAY-053',{screws:'MEC-014 MEC-015 MEC-016'});
  add('middle','Middle pulley','Release the small clip over the washer, then lift the pulley and its pinion.',rear,
    'DRV-020 DRV-206 DRV-015 DRV-216',{clips:'DRV-256'});
  add('motor','Drive motor','Reach the mounting screw from the pulley end. Lift the motor with its cradle.',rear,
    family('MTR'),{screws:'MTR-050',camera:[.22,-1,-.32]});
  add('wind','Fast-wind keys','Undo the shared retainer. Unhook the two return springs, then lift the lead holder and both levers.',rear,
    'CTL-01 CTL-02 FCR-001 FCR-002 FCR-010 FCR-020 FCR-030 FCR-031 FCR-040',{screws:'FCR-011 FCR-012'});
  add('play','Play key and linkage','Keep the spring washer with the long lever and joint arm. Lever (B) lies over the lock plate, so it comes off now.',rear,
    ['CTL-03','FCL-001','FCL-011',...family('JNT'),'LVB-001','LVB-002','LVB-010'],{screws:'FCL-010',clips:'LVB-020'});
  add('lock','Lock plate','Remove the bracket screw and the ring at the end of the lock shaft.',rear,
    family('LCK'),{screws:'LCK-011',clips:'LCK-003',camera:[-.15,-.28,-1]});
  add('release','Release levers','Release the two post clips. Keep the washer with release lever C.',rear,
    'SPL-001 SPL-002 RLC-001 RLC-010',{clips:'SPL-010 RLC-020'});
  add('clutch','Take-up clutch','Lift the detector, wire spring and clutch stack from the take-up shaft.',rear,
    'CLT-010 CLT-030 CLT-031 CLT-032 CLT-040 CLT-041 CLT-042');
  add('idler','Forward idler','Release both pivot clips and retain the spring with the idler arm.',rear,
    family('FWD').filter(k => k!=='FWD-101'),{clips:'FWD-252 FWD-251'});
  add('shutoff','Automatic shutoff','Free the follower and cam clips. Keep the hooked spring with the lever.',rear,
    'STF-010 STF-011 STF-012 STF-030 STF-201 CAM-010 CAM-201 CAM-202 DRV-016 DRV-205',
    {clips:'STF-251 CAM-251'});
  add('winding','Winding gears','Free the nylon retainers and lift the winding gears and selector.',rear,
    [...list('DRV-012 DRV-013 DRV-021 DRV-022 DRV-023 DRV-107 DRV-108 DRV-202 DRV-203 DRV-207 DRV-218 THR-020'),
      ...family('FRL').filter(k => k!=='FRL-002' && k!=='FRL-011')],{clips:'DRV-213 DRV-217'});
  add('supply','Supply gears','Remove both retaining clips. Keep the back-tension spring and felt with the gears.',rear,
    'DRV-010 DRV-011 DRV-200 DRV-201 SBT-010 SBT-011',{clips:'DRV-250 DRV-251'});
  add('carrier','Reel bearing plate','Release the three carrier screws to separate the reel assembly from the chassis.',rear,
    'DRV-001 DRV-014 DRV-017 DRV-100 DRV-101 DRV-102 FRL-002 FRL-011 DRV-103 DRV-104 DRV-105 DRV-106 DRV-109 DRV-204 BAY-020 BAY-021 BAY-030 BAY-031 CLT-020 CLT-021 SRL-021 CAM-101 STF-101 FWD-101',
    {screws:'DRV-310 DRV-311 DRV-312'});
  return steps;
}
