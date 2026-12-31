# Targets

Version 0.3.7.2. Written by the build from `edit/targets.json`; edit that file, not this one.

**These are the numbers the model is meant to match, and how the model compares today.** Most come from photographs, videos, Sony's service manual and published standards. A target is not a measurement of a real unit unless its class is `measured`. Where the model fails a target, the model is wrong or the target is in doubt; both are shown rather than hidden.

Of 133 targets, the model passes 102, fails 9 and has no check yet for 22.

A pass means the model agrees with the target, and a target is only as good as what it rests on. The 102 passes by class: 12 standard, 16 documented, 10 reported, 56 photo-measured, 8 designed. A `designed` target is a number the model was built to, so the model passes it by construction. No pass is of class `measured` yet.

## The three exterior versions

The model can be shown as any of three exterior versions. Only lettering differs between them.

| | Early | Intermediate | Later |
|---|---|---|---|
| Serial number, approximate | up to about 30,000 | about 30,000 to 264,000 | serial above about 264,000 |
| Door (`EXT-030`) | STEREO and arrow, pressed into the sheet | STEREO and arrow, pressed into the sheet | SONY, arrow and WALKMAN, pressed into the sheet |
| Upper panel front (`EXT-020`) | SONY and STEREO CASSETTE PLAYER TPS-L2 | SONY and STEREO CASSETTE PLAYER TPS-L2 | blank |
| Headphone sockets (`EXT-020`) | GUYS & DOLLS | A B | A B |
| Back (`EXT-010`) | STEREO printed white | STEREO moulded | STEREO moulded |
| LISTEN, REW/REVIEW, FF/CUE (`GRL-001`) | printed dark | moulded | moulded |
| Play triangle (`GRL-001`) | black | green | black |

Photographs of real units. The serial ranges shown in the viewer are approximate: the split at 264,000 is quoted there from Sony's November 1980 parts list, and Sony's service manual gives other numbers for other markets.

The other shells, the interior and everything else are the same in all three. The door is one pressed sheet for Early and Intermediate and another for Later. Sony lists one mechanical chassis for every version, so drive and chassis targets apply to all. The WM-3 shares the flywheel and capstan sleeve part numbers and is used as evidence for those parts.

Limitations:
- The rear STEREO outline is flat white print on Early and blue relief on Intermediate and Later. Position and size are estimates. The dark Early key legends still sit over moulded letters where the real surface is flat.
- The door lettering is placed from photographs of five doors, to about 1 mm. How far it stands out, 0.2 mm, is an estimate. That STEREO is hollow behind, as the arrow, SONY and WALKMAN are, is assumed: the plate inside the door hides it.
- Other Early and Intermediate lettering is placed and sized by eye.
- Some Intermediate players carried a WALKMAN sticker low on the door. It is not modelled.

Sony's manual also distinguishes these, which the model does not follow:
- Former and new models, split by serial number: different main circuit board (A-3068-050-A former, A-3068-057-A new) and volume control hardware (shaft and two collars on the former model, a VR collar on the new). Service manual exploded view 6-1.
- Marked and non-marked model name: different cassette lid (X-3568-711-2 marked, -0 non-marked), panel assembly (X-3568-707-4, -0) and upper panel (X-3568-704-0 marked, -4 non-marked). Service manual exploded view 6-1.

## Classes

| Class | What it means |
|---|---|
| standard | Fixed by a published standard or stock component. |
| documented | Stated by Sony in the service manual or operating instructions. |
| reported | Measured on a real unit by a third party; instrument not documented. |
| photo-measured | Measured by this project from photos or video against a known scale or by counting; uncertainty stated. |
| designed | Chosen by this project to satisfy the constraints; never presented as observed. |
| measured | Measured on a physical part by a contributor and accepted by a maintainer; the issue number is in edit/assessments.json. |

Tolerance is the uncertainty on the target, not a manufacturing tolerance. Lengths are in mm. Height is the long dimension of the body, width is across the front, depth is front to back.

## Targets

"Model" is what the check measures on the model. For a shaft position it is the distance from the target position.

| Target | Value | Tolerance | Unit | Class | Rests on | Applies to | Model | Outcome |
|---|---|---|---|---|---|---|---|---|
| `cassette.width` | 100.4 | ± 0.3 | mm | standard | ECMA-34 Fig. 4 |  | 100.4 | pass |
| `cassette.height` | 63.8 | ± 0.3 | mm | standard | ECMA-34 Fig. 4 |  | 63.8 | pass |
| `cassette.thickness_body` | 8.6 | ± 0.3 | mm | standard | ECMA-34 Fig. 4 |  | 8.6 | pass |
| `cassette.thickness_head_end` | 12 | ± 0.3 | mm | standard | ECMA-34 Fig. 4 | MEDIA-001 MEDIA-002 | 12 | pass |
| `tape.plane_above_carriage_plate` | 6 | ± 1 | mm | photo-measured | photographs of real units; a standard cassette's head band needs 6.0 (ECMA-34 Fig. 4) | MEDIA-004 HDC-001 | 6.15 | pass |
| `cassette.reel_pitch` | 42.5 | ± 0.3 | mm | standard | ECMA-34 Fig. 4 |  | 42.5 | pass |
| `cassette.capstan_pitch` | 48 | ± 0.2 | mm | standard | ECMA-34 Fig. 4 |  | 48 | pass |
| `cassette.capstan_row_to_reel_row` | 31.3 | ± 0.25 | mm | standard | ECMA-34 Fig. 4: reel row 27.9 behind the reference line, capstan row 3.4 ahead of it |  | 31.3 | pass |
| `cassette.capstan_outboard_of_reel` | 2.75 | ± 0.25 | mm | standard | ECMA-34 Fig. 4: (48 - 42.5) / 2 |  | 2.75 | pass |
| `cassette.reference_hole_pitch` | 28 | ± 0.15 | mm | standard | ECMA-34 Fig. 4 |  | 28 | pass |
| `cassette.reference_hole_row_to_reel_row` | 29.7 | ± 0.2 | mm | standard | ECMA-34 Fig. 4: holes 3.6 wide with one edge on the reference line, 27.9 from the hub row |  | 29.7 | pass |
| `cell.aa_diameter_max` | 14.5 | not stated | mm | standard | IEC 60086, R6 cell |  | 14.532 | pass |
| `cell.aa_length_max` | 50.5 | not stated | mm | standard | IEC 60086, R6 cell |  | 48.783 | pass |
| `battery_cover.open_angle` | 130 | ± 12 | deg | photo-measured | Wide opening from closed during cell removal, estimated from two views of one player. The hand may support it. Other players rest at smaller angles. | EXT-040 EXT-041 EXT-042 | 130 | pass |
| `tape.speed` | 47.6 | ± 2 % | mm/s | documented | Sony service manual p.7: a 3 kHz test tape must read 2,940 to 3,060 Hz |  | 47.6 | pass |
| `wind.c60_time` | 150 | ± 15 | s | documented | Sony service manual p.1: approx. 2 min 30 s |  | 139.4469, 161.1387 | pass |
| `motor.speed_while_winding` | 1 | ± 0.02 | of its PLAY speed | documented | Sony service manual pp.11-12, schematic: the motor is held at speed by the CX183 servo from a frequency generator built into the motor, and nothing in the circuit changes with the mode; with no cassette the set draws 100 mA in FWD, 105 in FF and 110 in REW. So the motor runs as fast while winding as in PLAY | MTR-004 MEC-011 | 1 | pass |
| `fr_pulley.slip_while_winding` | 28 | ± 1 | % | designed | not measured. With the motor servo-held and every contact rolling, a C-60 side would wind in 100 s forward and 116 s back; Sony gives approx. 2 min 30 s. The difference is put on the FF/REW tyre slipping on the flywheel's front disc, the friction drive that carries the winding load: 28 per cent gives 139 s and 161 s | DRV-023 MEC-011 | 28 | pass |
| `torque.takeup_play` | 22.5 to 45 |  | g.cm | documented | Sony service manual p.6 |  | 33.835 | pass |
| `torque.fast_wind_min` | 55 | not stated | g.cm | documented | Sony service manual p.6 |  | 59.2766 | pass |
| `torque.back_tension` | 2 to 3.5 |  | g.cm | documented | Sony service manual p.6 |  | 2.7363 | pass |
| `pinch.pressure` | 200 to 300 |  | g | documented | Sony service manual p.6 |  | 240.9453 | pass |
| `motor.never_reverses` | true | not stated |  | documented | Sony service manual p.3: the motor arrow is the same in FWD, FF and REW |  | true | pass |
| `body.height` | 133.5 | ± 0.5 | mm | documented | Sony service manual p.2: approx. 133.5; reported measurements of a real unit agree | EXT-010 EXT-020 EXT-030 GRL-001 | 133.3 | pass |
| `body.front_width` | 85 | ± 0.6 | mm | reported | reported measurements of a real unit | EXT-010 EXT-020 EXT-030 GRL-001 | 85.51 | pass |
| `body.width` | 88 | ± 0.6 | mm | documented | Sony service manual p.2: approx. 88 (w) x 133.5 (h) x 29 (d) mm, not including projecting parts and controls. It disagrees with body.front_width (85.0, a third party's measurement), which is the same width; both stay until a unit is measured | EXT-010 EXT-020 EXT-030 GRL-001 | 85.51 | **fail** |
| `body.depth` | 29.75 | ± 0.75 | mm | reported | reported measurements of a real unit. Sony gives approx. 29, so this target is in doubt |  | 29.68 | pass |
| `body.depth_over_width` | 0.324 | ± 0.005 | ratio | photo-measured | video of a real unit |  | 0.3471 | **fail** |
| `control.listen_key_proud_of_side` | 1.4 | ± 0.3 | mm | photo-measured | video of a real unit |  | 1.4018 | pass |
| `front.silver_strip` | 15.7 | ± 0.7 | mm | photo-measured | photographs of real units |  | 15.306 | pass |
| `front.top_band` | 20.4 | ± 0.7 | mm | photo-measured | photographs of real units | EXT-020 | 20.494 | pass |
| `window.opening_width` | 27.3 | ± 0.6 | mm | photo-measured | photographs of real units | EXT-030 | 27.5 | pass |
| `window.opening_height` | 68.2 | ± 0.4 | mm | photo-measured | photographs of real units | EXT-030 | 68.4 | pass |
| `window.right_edge_to_strip` | 26.75 | ± 0.7 | mm | photo-measured | photographs of real units |  | 26.134 | pass |
| `window.bottom_to_body_bottom` | 23.75 | ± 0.5 | mm | photo-measured | photographs of real units |  | 23.65 | pass |
| `window.left_margin` | 14.9 | ± 0.8 | mm | photo-measured | photographs of real units |  | 16.57 | **fail** |
| `capstan.diameter` | 2 | ± 0.05 | mm | documented | nominal size: Sony service manual exploded view 6-2 puts a 'Washer, plastic 2mm dia.' on the flywheel shaft, which names the shaft's size without measuring it | BAY-052 | 2 | pass |
| `flywheel.rate_play` | 7.58 | ± 2 % | rev/s | designed | tape.speed / (pi x capstan.diameter) | MEC-011 | 7.5758 | pass |
| `shaft.fr_gears` | 1.2 | not stated | mm | documented | Sony service manual exploded view 6-4: FF/REW gears A and B and the secondary gear are held by 'Washer, plastic 1.2mm dia. (t=0.25)'. Gear B's stack also has a 1.6 mm washer under that one, so 1.2 mm is the neck at the shaft's top that the washer seats on, not the shaft | DRV-012 DRV-013 DRV-016 | 1.1996 | pass |
| `shaft.pulleys_third_gear` | 1.6 | not stated | mm | documented | Sony service manual exploded view 6-4: FF/REW pulley, middle pulley and third gear take 'Washer, plastic 1.6mm dia.' | DRV-020 DRV-023 CAM-010 | 1.6012 | pass |
| `shaft.levers` | 2 | not stated | mm | documented | Sony service manual exploded views 6-2 and 6-3: stop lever, release lever and head board posts take the 2 mm washer |  | 2.0008 | pass |
| `gear.module` | 0.3 | not stated | mm | photo-measured | photographs of real units |  | 0.3 | pass |
| `gear.s_gear_b.teeth` | 60 | ± 0 |  | photo-measured | photographs of real units | DRV-011 | 60 | pass |
| `gear.s_gear_a.teeth` | 40 | ± 0 |  | photo-measured | photographs of real units | DRV-010 | 40 | pass |
| `gear.fr_gear_b.teeth` | 33 | ± 0 |  | photo-measured | photographs of real units: complete rims on two installed carriers and a loose gear agree | DRV-013 | 33 | pass |
| `gear.takeup.teeth` | 60 | ± 0 |  | photo-measured | photographs of real units | DRV-014 | 60 | pass |
| `gear.takeup.step_teeth` | 42 | ± 1 |  | photo-measured | photographs of real units; provisional, and supported by the gear it meshes with (gear.takeup.step_mate) | DRV-014 | 42 | pass |
| `gear.takeup.step_mate` | 11.95 | ± 0.4 | mm | photo-measured | what the 42-tooth ring meshes with: the gear beside the take-up spindle (the tape-counter gear of Sony's FWD sequence, p.4); photographs of real units | DRV-017 DRV-014 | 12 | pass |
| `gear.step_mate.teeth` | 38 | ± 1 |  | photo-measured | photographs of real units | DRV-017 | 38 | pass |
| `gear.takeup.tip_diameter` | 18.6 | ± 0.7 | mm | photo-measured | nominal size: 60 teeth at the 0.3 module of S gear B give 18.6; photographs of real units | DRV-014 | 18.597 | pass |
| `clutch.drum.diameter` | 17 | ± 0.6 | mm | photo-measured | photographs of real units | CLT-030 | 16.5 | pass |
| `clutch.felt.outer_diameter` | 15.9 | ± 0.6 | mm | photo-measured | photographs of real units | CLT-010 | 15.9 | pass |
| `cassette.hub.winding_diameter` | 21.3 | ± 0.5 | mm | photo-measured | where the tape winds: photographs of real cassettes (ECMA-34 fixes only the bore) | MEDIA-003 | 21.1 | pass |
| `clutch.spring.outer_diameter` | 7.2 | ± 0.8 | mm | photo-measured | photographs of real units | CLT-031 | 7.197 | pass |
| `clutch.spring.free_length` | 8.3 | not stated | mm | designed | chosen so that the spring as modelled (0.4 mm wire, 6.8 mm mean coil), compressed into its 2.3 mm space, squeezes the felt hard enough for the middle of Sony's PLAY torque; no spring has been measured | CLT-031 |  | no check |
| `clutch.spring.active_coils` | 2.75 | not stated |  | designed | the spring as modelled: 4.25 turns, three quarters of a turn closed at each end | CLT-031 |  | no check |
| `clutch.felt.friction` | 0.3 | not stated |  | designed | assumed coefficient for wool felt on moulded plastic (usual range 0.2 to 0.4); not measured | CLT-010 |  | no check |
| `spring.steel_shear_modulus` | 79300 | not stated | N/mm2 | standard | shear modulus of steel spring wire |  |  | no check |
| `spring.steel_youngs_modulus` | 206000 | not stated | N/mm2 | standard | Young's modulus of steel spring wire (music wire) |  |  | no check |
| `pinch.spring.preload` | 112 | ± 10 | deg | photo-measured | on a bare mechanism, without its head, the spring's free leg lies beside the capstan bush; in a video of an assembled player the same leg is hooked behind the head's mount, about 120 degrees round. At rest in complete players the lever stands 7.5 degrees further round, which leaves 112. As modelled (0.43 mm wire, 3.25 mm mean coil, 4.1 turns) the spring then presses the roller on the capstan within Sony's 200 to 300 g. The wire size is chosen; no spring has been measured | HDC-024 |  | no check |
| `back_tension.spring.free_length` | 4.33 | not stated | mm | designed | chosen so that the back-tension spring as modelled (0.4 mm wire, 3.0 mm mean coil, compressed to 4.03 mm) presses S gear B on its brake felt hard enough for 2.75 g.cm at the supply reel, the middle of Sony's 2 to 3.5; no spring has been measured | SBT-010 |  | no check |
| `back_tension.spring.active_coils` | 4.5 | not stated |  | designed | the spring as modelled: about 6 turns, three quarters of a turn closed at each end | SBT-010 |  | no check |
| `lever_b.spring.free_length` | 7.95 | not stated | mm | designed | chosen so that lever (B)'s spring as modelled (0.22 mm wire, 1.51 mm mean coil, 15 coils, 9.55 mm between its hooks in FF) presses the FF/REW tyre on the flywheel hard enough for 60 g.cm at the take-up, 10 per cent over Sony's least 55; coil size and length are read from photos, and no spring has been measured | FRL-021 |  | no check |
| `lever_b.spring.active_coils` | 15 | not stated |  | designed | the spring as modelled | FRL-021 |  | no check |
| `fr_tyre.friction` | 0.8 | not stated |  | designed | assumed coefficient for rubber on brass; not measured | DRV-023 MEC-011 |  | no check |
| `gear.fr_gear_a.teeth` | 26 | ± 0 |  | photo-measured | photographs of real units | DRV-012 | 26 | pass |
| `gear.fr_pulley_pinion.teeth` | 28 | ± 2 |  | photo-measured | photographs of real units | DRV-021 | 28 | pass |
| `belt.main.inner_diameter` | 44 | not stated | mm | reported | replacement-belt suppliers' listed sizes | BLT-001 |  | no check |
| `belt.main.section` | 0.8 | not stated | mm | reported | replacement-belt suppliers' listed sizes | BLT-001 |  | no check |
| `belt.main.free_length` | 140.7 | not stated | mm | reported | pi x (44.0 + 0.8), from the supplier sizes | BLT-001 | 7.7989 | pass |
| `belt.second.free_length` | 115.9 | not stated | mm | reported | pi x (36.0 + 0.9), from the supplier sizes | BLT-002 | 7.6514 | pass |
| `belt.stretch_range` | 4 to 8 |  | % | designed | usual installed stretch for small square-section drive belts |  |  | no check |
| `ratio.reverse_wheel_to_flywheel` | 2.68 | ± 0.08 |  | photo-measured | video of a real unit | DRV-022 MEC-011 | 2.68 | pass |
| `tyre.fr_pulley.od` | 12 | ± 0.3 | mm | reported | reported measurements of the rubber parts of a real unit | DRV-023 | 12 | pass |
| `tyre.fr_pulley.id` | 7 | not stated | mm | reported | reported measurements of the rubber parts of a real unit | DRV-023 | 6.9918 | pass |
| `tyre.fr_pulley.width` | 2.25 | not stated | mm | reported | reported measurements of the rubber parts of a real unit | DRV-023 | 2.25 | pass |
| `tyre.fwd_pulley.od` | 8 | ± 0.3 | mm | reported | reported measurements of the rubber parts of a real unit | FWD-021 | 8 | pass |
| `pinch_roller.od` | 9 | ± 0.3 | mm | reported | reported measurements of the rubber parts of a real unit | BAY-061 | 9 | pass |
| `pinch_roller.width` | 6.5 | ± 0.2 | mm | reported | reported measurements of the rubber parts of a real unit | BAY-061 | 6.5 | pass |
| `flywheel.rim_diameter` | 25.4 | ± 0.8 | mm | photo-measured | the weighted mean of two readings: video of a real unit of the same part family; and Sony's FF and REW photographs (service manual), which put the FF/REW tyre's axle 19.2 mm from the capstan axis, giving 26.4 with the reported 12.0 mm tyre | MEC-011 | 25.8 | pass |
| `axis.reverse_wheel` | (-5.3, 12.7) | ± 1 | mm | photo-measured | Sony's photographs of the mechanism in each mode (service manual), scaled to the 42.5 mm reel pitch (mean of four readings) | u toward the supply reel, v toward the capstan row, origin on the take-up axis; DRV-022 | 0 off | pass |
| `axis.fr_pulley_engaged` | (6.65, 14.55) | ± 0.7 | mm | photo-measured | Sony's photographs of the mechanism in each mode (service manual), scaled to the 42.5 mm reel pitch (mean of FF and REW) | u toward the supply reel, v toward the capstan row, origin on the take-up axis; in FF, REW; DRV-023 | 0.6161 off, 0.6161 off | pass |
| `axis.fr_pulley_released` | (6.73, 12.83) | ± 0.7 | mm | photo-measured | Sony's photographs of the mechanism in each mode (service manual), scaled to the 42.5 mm reel pitch (FWD) | u toward the supply reel, v toward the capstan row, origin on the take-up axis; in PLAY; DRV-023 | 1.3286 off | **fail** |
| `contact.fr_pulley_to_capstan_axis_engaged` | 19.2 | ± 0.5 | mm | photo-measured | Sony's photographs of the mechanism in each mode (service manual), scaled to the 42.5 mm reel pitch: 19.30 in FF, 19.11 in REW | DRV-023 MEC-011 | 18.9 | pass |
| `contact.fr_pulley_travel` | 1.5 | ± 0.6 | mm | photo-measured | Sony's photographs of the mechanism in each mode (service manual), scaled to the 42.5 mm reel pitch: 20.76 mm from the capstan axis in PLAY against 19.2 engaged | DRV-023 | 0.7574 | **fail** |
| `axis.fr_gear_b` | (15.03, 10.64) | ± 0.8 | mm | photo-measured | Sony's photographs of the mechanism in each mode (service manual), scaled to the 42.5 mm reel pitch (mean of three) | u toward the supply reel, v toward the capstan row, origin on the take-up axis; DRV-013 | 0.6995 off | pass |
| `axis.fr_gear_a_ff` | (13.15, 2.03) | ± 0.7 | mm | photo-measured | Sony's photographs of the mechanism in each mode (service manual), scaled to the 42.5 mm reel pitch | u toward the supply reel, v toward the capstan row, origin on the take-up axis; in FF; DRV-012 | 0.5462 off | pass |
| `axis.fr_gear_a_rew` | (16.75, 2.19) | ± 0.7 | mm | photo-measured | Sony's photographs of the mechanism in each mode (service manual), scaled to the 42.5 mm reel pitch | u toward the supply reel, v toward the capstan row, origin on the take-up axis; in REW; DRV-012 | 0.3191 off | pass |
| `axis.fr_gear_a_play` | (15.81, 1.57) | ± 0.7 | mm | photo-measured | Sony's photographs of the mechanism in each mode (service manual), scaled to the 42.5 mm reel pitch; Sony marks a clearance here in FWD | u toward the supply reel, v toward the capstan row, origin on the take-up axis; in PLAY; DRV-012 | 1.7789 off | **fail** |
| `arm.fr_gear_a_about_fr_gear_b` | 8.85 | ± 0.1 | mm | designed | 0.3 module x (33 + 26) / 2, from the counted teeth | DRV-012 DRV-013 | 8.8499 | pass |
| `axis.fwd_pulley_engaged` | (8.95, -9.3) | ± 0.8 | mm | photo-measured | Sony's FWD photograph (service manual), scaled to the 42.5 mm reel pitch, read twice: (9.23, -9.55) and (8.67, -9.05) from the centre of the dashed circle Sony draws for the pulley; the value is their mean. The place also follows from the tyre touching both the drum and the middle pulley | u toward the supply reel, v toward the capstan row, origin on the take-up axis; in PLAY; FWD-021 | 0.7741 off | pass |
| `axis.middle_pulley` | (4.19, -14.26) | ± 0.6 | mm | photo-measured | Sony's photographs of the mechanism in each mode (service manual), scaled to the 42.5 mm reel pitch: (4.24, -14.29) in FWD, (4.11, -14.26) in FF, (4.22, -14.22) in REW. The axle's end stands above the gears, so the true place may be 0.1 to 0.4 nearer the reel row | u toward the supply reel, v toward the capstan row, origin on the take-up axis; DRV-020 | 0.0608 off | pass |
| `clearance.third_gear_to_motor_pulley` | 0.5 | ± 0.1 | mm | documented | Sony service manual p.7, Caution when installing motor: the gap between the third gear's rim and the end face of the motor pulley is to be just 0.5 mm, or the automatic shut-off may work before the tape ends | CAM-010 MTR-005 | 0.5 | pass |
| `gear.fr_gear_a_small_tier.teeth` | 15 | ± 2 |  | photo-measured | photographs of real units | DRV-012 | 15 | pass |
| `gear.third.teeth` | 44 | ± 1 |  | photo-measured | photographs of real units | CAM-010 | 44 | pass |
| `gear.secondary.teeth` | 30 | ± 1 |  | photo-measured | photographs of real units | DRV-016 | 30 | pass |
| `gear.secondary_pinion.teeth` | 13 | ± 2 |  | photo-measured | photographs of real units; estimated, not counted | DRV-016 | 13 | pass |
| `gear.third_pinion.teeth` | 9 | not stated | teeth | designed | Sony service manual p.3: the shut-off lever's teeth mesh with the teeth of the third gear, so a small pinion under the gear is assumed; 9 teeth of 0.4 module are designed | CAM-010 STF-012 | 9 | pass |
| `axis.third_gear` | (-0.7, -23.5) | ± 0.6 | mm | photo-measured | Sony service manual p.7, square-on photograph scaled by the 60-tooth gear: 9.3 mm from the middle pulley's axis across the body and 4.9 mm along it. The motor is then placed by the 0.5 mm gap | u toward the supply reel, v toward the capstan row, origin on the take-up axis; CAM-010 | 0 off | pass |
| `axis.shutoff_post` | (-0.65, -13.35) | ± 0.8 | mm | photo-measured | photographs of real units | u toward the supply reel, v toward the capstan row, origin on the take-up axis; STF-101 STF-010 | 0 off | pass |
| `flywheel.upper_flange_diameter` | 21.6 | ± 1 | mm | photo-measured | video of a real unit | MEC-011 | 21.6 | pass |
| `flywheel.hub_flange_diameter` | 7.2 | ± 0.4 | mm | photo-measured | video of a real unit | MEC-011 | 7.2 | pass |
| `reel_table.cap_top_above_flange` | 8.86 | ± 0.15 | mm | photo-measured | photographs of real units |  | 7.66 | **fail** |
| `pin.locating_tip_above_reel_cap` | 0 | ± 0.4 | mm | photo-measured | photographs of real units |  | 0 | pass |
| `capstan.tip_above_reel_cap` | -0.45 | ± 0.3 | mm | photo-measured | photographs of real units |  | -0.55 | pass |
| `pin.locating_base_flange_below_reel_cap` | 9.25 | ± 0.5 | mm | photo-measured | photographs of real units |  | 10.7 | **fail** |
| `flywheel.main_disc_thickness` | 4.48 | ± 0.2 | mm | photo-measured | photographs of real units |  | 4.48 | pass |
| `flywheel.groove_width` | 1.83 | ± 0.2 | mm | photo-measured | photographs of real units |  | 1.83 | pass |
| `flywheel.upper_flange_thickness` | 0.96 | ± 0.15 | mm | photo-measured | photographs of real units |  | 0.96 | pass |
| `flywheel.front_face_behind_pin_flange` | 3.34 | ± 0.5 | mm | photo-measured | photographs of real units |  | 1.44 | **fail** |
| `body.depth_minimum_from_stack` | 27.9 | not stated | mm | designed | cassette 10.3 + AA cell 14.5, plus the thinnest conceivable lid, separator and door |  | 29.68 | pass |
| `reverse_wheel.outer_diameter` | 10.1 | ± 0.4 | mm | photo-measured | video of a real unit | DRV-022 | 10.1 | pass |
| `bay.cassette_rear_edge_to_frame_edge` | 3.4 | ± 2.5 | mm | photo-measured | video of a real unit | BAY-010 MEDIA-001 |  | no check |
| `bay.cassette_to_chassis_end_battery` | 6.1 | ± 1 | mm | photo-measured | video of a real unit | MEDIA-001 | 6.3 | pass |
| `bay.hook_far_edge_behind_cassette_rear_edge` | 0.7 | ± 0.8 | mm | photo-measured | photographs of real units |  |  | no check |
| `bay.hook_height_above_cassette_top_face` | 3.1 | ± 0.8 | mm | photo-measured | photographs of real units |  |  | no check |
| `bay.top_rail_outer_edge_beyond_cassette_end` | 5.7 | ± 0.5 | mm | photo-measured | two photographs of real units with a cassette for scale: 5.7 and 5.6. An earlier reading was 6.2 |  | 5.571 | pass |
| `bay.top_rail_top_above_cassette_top_face` | 1.5 | ± 0.6 | mm | photo-measured | photographs of real units |  | 1.603 | pass |
| `bay.battery_end_block_inner_face_beyond_cassette_end` | 0.85 | ± 0.02 | mm | designed | from four photos of the stepped block; the cassette's own end is a standard size | MEDIA-001 BAY-071 | 0.85 | pass |
| `cover.control_side_face_width` | 27.6 | ± 0.6 | mm | photo-measured | photographs of real units |  | 27.28 | pass |
| `lid.window_centre_fraction_of_lid_width` | 0.426 | ± 0.01 | ratio | photo-measured | photographs of real units |  | 0.4319 | pass |
| `lid.height_over_width` | 1.62 | ± 0.05 | ratio | photo-measured | photographs of real units |  | 1.6039 | pass |
| `lid.flap_depth` | 1.42 | ± 0.02 | mm | designed | chosen; the top-end rail it once rested on is gone | EXT-030 | 1.4199 | pass |
| `lid.bottom_flap_depth` | 6.42 | ± 0.02 | mm | designed | the original model fold is retained to close the bottom against the rear cabinet return; the depth has not been physically verified | EXT-030 | 6.4241 | pass |
| `belt.length_ratio_main_to_second` | 1.2 | ± 0.05 | ratio | photo-measured | photographs of real units; listed replacement belt sizes give 1.21 |  | 1.2156 | pass |
| `wiring.playback_cables` | 2 | ± 0 | parts | documented | Sony TPS-L2 service manual, New mounting diagram, printed pages 15-16: head to jack board and jack board to main. Count cable assemblies, not individual cores. | WIR-PB-01 WIR-PB-02 | 2 | pass |
| `wiring.external_motor_leads` | 4 | ± 0 | parts | documented | Sony TPS-L2 service manual, New mounting diagram, printed pages 15-16: two drive leads and two feedback leads enter M901. | WIR-MTR-01 WIR-MTR-02 WIR-MTR-03 WIR-MTR-04 | 4 | pass |
| `accessory.headphone_driver_diameter` | 23 | not stated | mm | documented | Sony MDR-3L2 specification: 23 mm dynamic driver | MDR-L-05 MDR-R-05 |  | no check |
| `accessory.headphone_pad_outside_diameter` | 38.1 | not stated | mm | reported | A replacement-pad maker's stated size (1.5 in); not checked on an original pad | MDR-L-07 MDR-R-07 |  | no check |
| `accessory.adapter_blade_spacing` | 12.7 | not stated | mm | standard | NEMA 1-15 plug: blade centres 0.500 in apart | AC31-005 AC31-006 |  | no check |
| `accessory.adapter_input` | 120 | not stated | V AC, 60 Hz, 5 W | reported | The AC-31's rating label | AC31-003 |  | no check |
| `accessory.adapter_output` | 3 | not stated | V DC, 300 mA, centre negative | reported | The AC-31's rating label | AC31-003 |  | no check |
| `lid.open_angle` | 58.5 | ± 1.5 | deg | photo-measured | Three players' lids standing open on their own, from one photo each: 59.5, 57.2 and 59.6. The stop arm holds them there. | EXT-030 DSA-010 | 58.5 | pass |

## Active sources (33)

The current model uses these inputs. Only targets above contribute to the comparison totals.

| ID | Value | Unit | Class | Basis | Applies to and specification | Tolerance | Error | Required accuracy |
|---|---|---|---|---|---|---|---|---|
| `gear.primary_pinion.teeth` | 12 | teeth | designed | the part as modelled | DRV-015 |  |  |  |
| `middle_pulley.idler_step_radius` | 3.1 | mm | designed | the part as modelled | in PLAY · DRV-020 FWD-021 |  |  |  |
| `tape.reference_pack_radius` | 17 | mm | designed | Reel axis to tape surface for nominal PLAY rates only | in PLAY · MEDIA-004 MEDIA-006 |  |  |  |
| `gear.wind.index_onset` | 0.95 | mm | designed | Extra centre distance above the engaged pose where winding gear indexing starts | in FF, REW · DRV-012 DRV-014 DRV-011 |  |  |  |
| `gear.wind.index_blend_width` | 0.34 | mm | designed | Decrease in centre distance from the start of indexing to full tooth alignment | in FF, REW · DRV-012 DRV-014 DRV-011 |  |  |  |
| `engagement.pinch_contact` | 0.963 | fraction | designed | Fraction of PLAY travel when the pinch roller reaches the capstan | in PLAY · BAY-061 BAY-052 |  |  |  |
| `engagement.idler_contact` | 0.954 | fraction | designed | Fraction of PLAY travel when the idler drives the clutch drum from the middle pulley | in PLAY · FWD-021 DRV-020 CLT-030 |  |  |  |
| `engagement.wind_tyre_contact` | 0.94 | fraction | designed | Combined FF and REW travel when the winding tyre touches the flywheel | in FF, REW · DRV-023 MEC-011 |  |  |  |
| `engagement.wind_gear_mesh` | 0.84 | fraction | designed | Travel toward the selected winding pose when gear A reaches its mate, including a reversal | in FF, REW · DRV-012 DRV-014 DRV-011 |  |  |  |
| `switch.s901.make_fraction` | 0.98826 | fraction | designed | S901 leaf travel at first contact of the two buttons | SWT-002 SWT-004 SWT-005 SWT-003 |  |  |  |
| `switch.s901.full_throw_fraction` | 0.5 | fraction | designed | Estimated fraction of combined key travel needed for full S901 deflection | SWT-007 SWT-002 SWT-003 |  |  |  |
| `flywheel.run_up` | 0.145 | s | designed | Estimated motor and flywheel time from rest to governed speed | MTR-004 MEC-011 |  |  |  |
| `flywheel.coast` | 0.34 | s | designed | Estimated motor and flywheel time from governed speed to rest after switch opening | MTR-004 MEC-011 |  |  |  |
| `fr_pulley.loaded_pickup` | 0.09 | s | designed | Estimated full-speed shaft time for loaded reels to reach winding speed from rest | in FF, REW · DRV-023 MEC-011 DRV-014 DRV-010 |  |  |  |
| `dc_jack.battery_preload` | 0.0875 | fraction | designed | Fraction of CNJ901 leaf deflection before the tab leaves the lug | JCK-36 JCK-35 |  |  |  |
| `shutoff.detector_travel` | 7 | deg | designed | Forward take-up shaft rotation from released to fully pulled detector | in PLAY, FF · DRV-104 CLT-040 CLT-042 |  |  |  |
| `shutoff.rack_travel` | 3 | pitches | designed | Pinion travel from rack engagement to release | CAM-010 STF-012 |  |  |  |
| `shutoff.entry_sixteenths` | 3 | sixteenths of a pitch | designed | Half-width of the engagement window around a permitted tooth phase | CAM-010 STF-012 |  |  |  |
| `shutoff.first_entry_tooth` | 8 | tooth index | designed | Designed rack entry option for the revised follower. The 280° entry intersects the rib. The actual tooth index is unresolved. | Zero-based pitch index in the direction of cam rotation · CAM-010 STF-012 |  |  |  |
| `shutoff.second_entry_tooth` | 0 | tooth index | designed | Designed rack entry option for the revised follower. The 280° entry intersects the rib. The actual tooth index is unresolved. | Zero-based pitch index in the direction of cam rotation · CAM-010 STF-012 |  |  |  |
| `shutoff.rack_lift` | 0.075 | s | designed | Estimated time from motor release until the rack clears the pinion | STF-012 STF-030 |  |  |  |
| `shutoff.rack_retract` | 0.105 | s | designed | Estimated return time from tooth clearance to the rack rest position | STF-012 STF-030 |  |  |  |
| `shutoff.detector_drop_limit` | 0.16 | s | designed | Maximum modelled time from a stall to detector drop, limited by the time to engagement | CLT-040 |  |  |  |
| `shutoff.face_x` | 0.087155742748 | ratio | designed | X component of the designed 85° held contact normal, based on lever motion in the running video | Cam centre at the origin, x and y in the plane of the modelled gear · CAM-010 STF-010 |  |  |  |
| `shutoff.pivot_x` | 10.15 | mm | designed | Signed x displacement from the cam centre to the shutoff lever pivot | Cam centre at the origin, x and y in the plane of the modelled gear · CAM-010 STF-101 STF-010 |  |  |  |
| `shutoff.face_y` | 0.996194698092 | ratio | designed | Y component of the designed 85° held contact normal, based on lever motion in the running video | Cam centre at the origin, x and y in the plane of the modelled gear · CAM-010 STF-010 |  |  |  |
| `shutoff.pivot_y` | -0.05 | mm | designed | Signed y displacement from the cam centre to the shutoff lever pivot | Cam centre at the origin, x and y in the plane of the modelled gear · CAM-010 STF-101 STF-010 |  |  |  |
| `shutoff.foot_distance` | 24.226567048 | mm | designed | Distance to the centre of curvature of the circular blade face. Only the working arc is present. A 20 mm radius gives 36% off rest at 9° swing. | CAM-010 STF-010 |  |  |  |
| `shutoff.follower_angle` | -9 | deg | designed | Designed swing retained within the 8–12° estimate from the running lever. The circular face is fitted to time off rest. | About the shutoff pivot, positive from cam x toward y · STF-010 STF-011 STF-101 |  |  |  |
| `shutoff.cam_offset` | 2.5 | mm | designed | Fitted distance from the gear axis to the centre of its eccentric rib | CAM-010 |  |  |  |
| `shutoff.rib_radius` | 3.3 | mm | designed | Fitted radius from the eccentric rib centre to its contact surface | CAM-010 |  |  |  |
| `belt.second.flywheel_pitch_radius` | 2.729000575 | mm | designed | From the flywheel axis to the belt pitch line, fitted jointly to the loop length and cam rate | BLT-002 MEC-011 |  |  |  |
| `belt.second.middle_pitch_radius` | 7.525443425 | mm | designed | From the middle pulley axis to the belt pitch line, fitted jointly to the loop length and cam rate | BLT-002 DRV-020 |  |  |  |

## Planned (49)

These values await implementation. They have no effect on the current model or its assessments.

| ID | Value | Unit | Class | Basis | Applies to and specification | Tolerance | Error | Required accuracy |
|---|---|---|---|---|---|---|---|---|
| `planned.hardware.precision.m1_4.nominal` | 1.4 | mm | documented | Sony service manual, p. 26, precision P1.4 and K1.4 rows | Nominal d across the screw thread |  |  |  |
| `planned.hardware.precision.m2.nominal` | 2 | mm | documented | Sony service manual, pp. 20 and 26, precision P2 type 1 | JCK-31 JCK-32 · Nominal d across the DC jack screw thread |  |  |  |
| `planned.hardware.precision.p14.type1.l1_6` | 1.6 | mm | documented | Sony service manual, pp. 6 and 19 and p. 26, P1.4 × 1.6 type 1 | BAY-040 BAY-041 BAY-042 BAY-043 · Pan, bearing face to tip · Reel panel |  |  |  |
| `planned.hardware.precision.p14.type1.l2_5` | 2.5 | mm | documented | Sony service manual, p. 21 and p. 26, P1.4 × 2.5 type 1 | SWT-006 · Pan, bearing face to tip · Power switch |  |  |  |
| `planned.hardware.precision.p14.type1.l4` | 4 | mm | documented | Sony service manual, pp. 5 and 19 and p. 26, P1.4 × 4 type 1 | SCR-R01 SCR-R02 · Pan, bearing face to tip · Panel assembly, rear pair |  |  |  |
| `planned.hardware.precision.p14.type3.l1_6` | 1.6 | mm | documented | Sony service manual, p. 22 and p. 26, P1.4 × 1.6 type 3 | DRV-310 DRV-311 DRV-312 · Pan, bearing face to tip · Bearing assembly |  |  |  |
| `planned.hardware.precision.p14.type3.l2` | 2 | mm | documented | Sony service manual, pp. 19–21 and p. 26, P1.4 × 2 type 3 | BAT-051 LCK-011 THR-010 THR-011 JCK-34 HDC-041 STP-016 STP-017 MTR-050 · Pan, bearing face to tip · Battery, counter, thrust, DC retainer, head support, control bracket and motor |  |  |  |
| `planned.hardware.precision.p14.type3.l2_5` | 2.5 | mm | documented | Sony service manual, pp. 5–6 and 19 and p. 26, P1.4 × 2.5 type 3 | BAT-050 SCR-F01 SCR-F02 · Pan, bearing face to tip · Battery, grille and board callouts |  |  |  |
| `planned.hardware.precision.p14.type3.l3` | 3 | mm | documented | Sony service manual, pp. 19–20 and p. 26, P1.4 × 3 type 3 | BAS-013 FCR-011 JCK-14 · Pan, bearing face to tip · Control base and lever retainer |  |  |  |
| `planned.hardware.precision.p14.type3.l3_5` | 3.5 | mm | documented | Sony service manual, pp. 5 and 19–20 and p. 26, P1.4 × 3.5 type 3 | SCR-T01 SCR-T02 SCR-T03 MEC-014 MEC-015 MEC-016 · Pan, bearing face to tip · Ornamental strip and capstan sleeve |  |  |  |
| `planned.hardware.precision.p14.type3.l5` | 5 | mm | documented | Sony service manual, p. 20 and p. 26, P1.4 × 5 type 3 | FCL-010 · Pan, bearing face to tip · Forward lever with SW1.4 |  |  |  |
| `planned.hardware.precision.p2.type1.l4` | 4 | mm | documented | Sony service manual, p. 20 and p. 26, P2 × 4 type 1 | JCK-31 JCK-32 · Pan, bearing face to tip · DC input jack |  |  |  |
| `planned.hardware.precision.k14.type1.l1_6` | 1.6 | mm | documented | Sony service manual, p. 21 and p. 26, K1.4 × 1.6 type 1 | STP-015 · Flat countersunk, cone neck to tip · Eject lever |  |  |  |
| `planned.hardware.precision.k14.type1.l3` | 3 | mm | documented | Sony service manual, p. 22 and p. 26, K1.4 × 3 type 1 | Flat countersunk, cone neck to tip · Chassis underside, receiver unresolved |  |  |  |
| `planned.hardware.precision.k14.type1.l3_5` | 3.5 | mm | documented | Sony service manual, pp. 5 and 19 and p. 26, K1.4 × 3.5 type 1 | Flat countersunk, cone neck to tip · End of panel assembly, receiver unresolved |  |  |  |
| `planned.hardware.tap.p2.nominal` | 2 | mm | documented | Sony service manual, pp. 6 and 19, TA P2 type 2 | JCK-15 · Tapping screw nominal d |  |  |  |
| `planned.hardware.tap.p2.l4` | 4 | mm | documented | Sony service manual, pp. 6 and 19, TA P2 × 4 type 2 | JCK-15 · Jack board, marked length |  |  |  |
| `planned.hardware.tap.p2.l5` | 5 | mm | documented | Sony service manual, p. 19, TA P2 × 5 type 2 | Battery retainer, marked length |  |  |  |
| `planned.hardware.head_mount.p2.nominal` | 2 | mm | documented | Sony service manual, p. 21, P2 × 4 pair | HDC-010 HDC-011 · Head mount and azimuth screw nominal d |  |  |  |
| `planned.hardware.head_mount.p2.l4` | 4 | mm | documented | Sony service manual, pp. 10 and 21, P2 × 4 pair | HDC-010 HDC-011 · Head mount and azimuth screw, marked length |  |  |  |
| `planned.hardware.volume.p2.nominal` | 2 | mm | documented | Sony service manual, p. 19, new model inset P2 × 10 | VOL-060 · Volume fixing screw nominal d |  |  |  |
| `planned.hardware.volume.p2.l10` | 10 | mm | documented | Sony service manual, p. 19, new model inset P2 × 10 | VOL-060 · Volume fixing screw, marked length |  |  |  |
| `planned.hardware.volume.n2.nominal` | 2 | mm | documented | Sony service manual, p. 19, new model inset N-2 on P2 × 10 | VOL-061 · Nut nominal mating size |  |  |  |
| `planned.hardware.washer.battery.nominal` | 1.4 | mm | documented | Sony service manual, p. 19, 6-1 A2, 3-557-565-00 | BAT-052 · Washer diameter designation only |  |  |  |
| `planned.hardware.washer.flywheel.thickness` | 0.13 | mm | documented | Sony service manual, p. 20, 6-2 A4/B4, 3-545-715-00 | MEC-012 · Plastic washer face-to-face thickness t |  |  |  |
| `planned.hardware.washer.plastic_2.nominal` | 2 | mm | documented | Sony service manual, pp. 20–21, 6-2 and 6-3, 3-701-437-01 | MEC-013 RLC-010 HDC-004 STP-012 · Washer diameter designation only |  |  |  |
| `planned.hardware.washer.plastic_2.thickness` | 0.13 | mm | documented | Sony service manual, pp. 20–21, 6-2 and 6-3, 3-701-437-01 | MEC-013 RLC-010 HDC-004 STP-012 · Plastic washer face-to-face thickness t |  |  |  |
| `planned.hardware.washer.plastic_1_6.nominal` | 1.6 | mm | documented | Sony service manual, p. 22, 6-4 D and LB, 3-701-436-01 | CAM-201 CAM-202 DRV-203 DRV-206 DRV-207 DRV-216 DRV-218 FWD-202 FWD-203 STF-201 · Washer diameter designation only |  |  |  |
| `planned.hardware.washer.plastic_1_6.thickness` | 0.13 | mm | documented | Sony service manual, p. 22, 6-4 D and LB, 3-701-436-01 | CAM-201 CAM-202 DRV-203 DRV-206 DRV-207 DRV-216 DRV-218 FWD-202 FWD-203 STF-201 · Plastic washer face-to-face thickness t |  |  |  |
| `planned.hardware.washer.plastic_1_2.nominal` | 1.2 | mm | documented | Sony service manual, p. 22, 6-4 B and LA, 3-559-408-00 | DRV-202 DRV-205 DRV-213 DRV-217 FWD-201 · Washer diameter designation only |  |  |  |
| `planned.hardware.washer.plastic_1_2.thickness` | 0.25 | mm | documented | Sony service manual, p. 22, 6-4 B and LA, 3-559-408-00 | DRV-202 DRV-205 DRV-213 DRV-217 FWD-201 · Plastic washer face-to-face thickness t |  |  |  |
| `planned.hardware.washer.sw1_4.nominal` | 1.4 | mm | documented | Sony service manual, p. 20, 6-2 B2/C2, SW1.4 | FCL-011 · Spring washer nominal screw size |  |  |  |
| `planned.hardware.ring.e1_2.nominal` | 1.2 | mm | documented | Sony service manual, pp. 20 and 22, 6-2 and 6-4, E1.2 | LCK-003 STF-251 DRV-256 FWD-251 FWD-252 · E-ring size designation only |  |  |  |
| `planned.hardware.ring.e1_5.nominal` | 1.5 | mm | documented | Sony service manual, pp. 20–21, 6-2 and 6-3, E1.5 | RLC-020 SPL-010 HDC-023 HDC-032 STP-013 · E-ring size designation only |  |  |  |
| `planned.hardware.ring.e2.nominal` | 2 | mm | documented | Sony service manual, p. 20, 6-2 C2, E2 | LVB-020 · E-ring size designation only |  |  |  |
| `planned.hardware.precision.m1_4.pitch` | 0.3 | mm | standard | JCIS 10-70, section 7 and attached table 1, M1.4 | Precision P types 1 and 3, K type 1 · axial thread pitch reference |  |  |  |
| `planned.hardware.precision.m2.pitch` | 0.4 | mm | standard | JCIS 10-70, section 7 and attached table 1, M2 | Precision P type 1 · axial thread pitch reference |  |  |  |
| `planned.hardware.precision.p14.type1.head_diameter` | 2 | mm | standard | JCIS 10-70, attached table 1, M1.4 pan type 1 | D across head · standard reference for the matching precision family |  |  |  |
| `planned.hardware.precision.p14.type1.head_height` | 0.5 | mm | standard | JCIS 10-70, attached table 1, M1.4 pan type 1 | H along head axis · standard reference for the matching precision family |  |  |  |
| `planned.hardware.precision.p14.type3.head_diameter` | 2.5 | mm | standard | JCIS 10-70, attached table 1, M1.4 pan type 3 | D across head · standard reference for the matching precision family |  |  |  |
| `planned.hardware.precision.p14.type3.head_height` | 0.8 | mm | standard | JCIS 10-70, attached table 1, M1.4 pan type 3 | H along head axis · standard reference for the matching precision family |  |  |  |
| `planned.hardware.precision.k14.type1.head_diameter` | 2 | mm | standard | JCIS 10-70, attached table 2, M1.4 flat countersunk type 1 | D across head · standard reference for the matching precision family |  |  |  |
| `planned.hardware.precision.k14.type1.head_height` | 0.45 | mm | standard | JCIS 10-70, attached table 2, M1.4 flat countersunk type 1 | H along head axis · standard reference for the matching precision family |  |  |  |
| `planned.hardware.precision.p2.type1.head_diameter` | 3 | mm | standard | JCIS 10-70, attached table 1, M2 pan type 1 | D across head · standard reference for the matching precision family |  |  |  |
| `planned.hardware.precision.p2.type1.head_height` | 0.6 | mm | standard | JCIS 10-70, attached table 1, M2 pan type 1 | H along head axis · standard reference for the matching precision family |  |  |  |
| `planned.gear.step_mate.teeth` | 36 | teeth | photo-measured | Proposed correction to gear.step_mate.teeth. Loose rim count supported by two exposed sectors beside the take-up spindle. | DRV-017 · Counter gear · full rim, mating layer unresolved |  |  |  |
| `planned.gear.secondary.teeth` | 31 | teeth | photo-measured | Proposed correction to gear.secondary.teeth. Complete loose rim counted by tips and gaps, with an installed arc check. | DRV-016 · Secondary drive gear · outer rim |  |  |  |
| `planned.gear.secondary_pinion.teeth` | 11 | teeth | photo-measured | Proposed correction to gear.secondary_pinion.teeth. Raised teeth counted separately from the rim and checked by angular repetition. | DRV-016 · Secondary drive gear · raised pinion |  |  |  |
| `planned.gear.fr_pulley_pinion.teeth` | 27 | teeth | photo-measured | Proposed correction to gear.fr_pulley_pinion.teeth. One loose wheel counted around both faces and checked against the exposed silhouette. | DRV-021 · FF and REW pulley · pinion beneath the tyre |  |  |  |

## Other checks

Checks that have no target of their own: they test that the model is consistent with itself or with several targets at once.

| Check | Group | Model | Allowed | Outcome | Note |
|---|---|---|---|---|---|
| `solids.single_closed_shell` | solids | 11 parts | 0 to 0 | **fail** | 555 of 566 parts pass the topology check in every version, including both cassettes and accessories. Check BAY-030, CTL-03, CTL-04, CTL-06, DRV-001, EXT-010, MB-001, RES-203, VOL-010, VOL-020, WIR-MIC-01 in master-parts.csv. Each object is welded at 0.001 mm. Printed artwork is excluded. Each declared shell must have faces connected by edges, manifold vertices and edges, nonzero face areas, consistent winding and positive volume. This does not test for intersections or verify the design counts. |
| `cassette.head_band_clears_the_carriage_plate` | envelope | 0.15 mm | 0.05 to … | pass | Gap between the back of the cassette's head band and the head-carriage plate under it, at rest. |
| `cassette.left_wall_room_at_registered_width` | envelope | 3.31 mm | 2 to … | pass | Room left of the cassette if the width surplus is removed from the left side. Needs a wall plus clearance; 2 mm is a working minimum. |
| `flywheel_on_capstan_axis` | axes | 0 mm | -0.05 to 0.05 | pass | Centre of the part against the axis it turns on; both faces of the chassis must share it. |
| `capstan_shaft_on_axis` | axes | 0 mm | -0.05 to 0.05 | pass | Centre of the part against the axis it turns on; both faces of the chassis must share it. |
| `s_gear_a_on_supply_axis` | axes | 0 mm | -0.05 to 0.05 | pass | Centre of the part against the axis it turns on; both faces of the chassis must share it. |
| `takeup_gear_on_takeup_axis` | axes | 0 mm | -0.05 to 0.05 | pass | Centre of the part against the axis it turns on; both faces of the chassis must share it. |
| `supply_hub_on_supply_axis` | axes | 0 mm | -0.05 to 0.05 | pass | Centre of the part against the axis it turns on; both faces of the chassis must share it. |
| `takeup_hub_on_takeup_axis` | axes | 0 mm | -0.05 to 0.05 | pass | Centre of the part against the axis it turns on; both faces of the chassis must share it. |
| `cassette_hub_pivots_match_reel_pivots` | axes | 0 mm | -0.05 to 0.05 | pass |  |
| `cassette_hub_pivots_match_reel_pivots_takeup` | axes | 0 mm | -0.05 to 0.05 | pass |  |
| `reel.takeup_rate_matches_tape` | motion | 2.8 rad/s | 1.8667 to 4.3273 | pass | A reel must turn at tape speed over its pack radius, between an empty hub (about 11 mm) and a full C-90 pack (about 25.5 mm). |
| `reel.supply_rate_matches_tape` | motion | 2.8 rad/s | 1.8667 to 4.3273 | pass | A reel must turn at tape speed over its pack radius, between an empty hub (about 11 mm) and a full C-90 pack (about 25.5 mm). |
| `clutch.pressed_parts_turn_with_reel` | motion | 0 parts | 0 to 0 | pass | Parts pressed on the take-up shaft that the motion rig does not turn with the reel. |
| `clutch.drum_outruns_reel_in_play` | motion | 4.9852 rad/s | 4.3273 to … | pass | The drum the FWD pulley drives must turn faster than the reel ever needs (tape speed over an empty hub of about 11 mm), in the same direction, so the felt always slips. |
| `clutch.drive_rolls_without_slipping` | motion | 0 % | 0 to 1 | pass | Largest difference between the surface speeds of the middle pulley, the FWD tyre and the drum in PLAY. |
| `fwd_pulley.presses_drum_in_play` | motion | -0.0996 mm | -0.3 to 0 | pass | Gap from the FWD tyre to the drum in PLAY; a friction drive needs slight compression. |
| `fwd_pulley.presses_middle_pulley_in_play` | motion | -0.0505 mm | -0.3 to 0 | pass | Gap from the FWD tyre to the middle pulley in PLAY. |
| `fwd_pulley.clear_of_drum_in_stop` | motion | 0.3046 mm | 0.2 to … | pass | Gap from the FWD tyre to the drum in STOP; Sony marks a clearance. |
| `fwd_pulley.clear_of_drum_in_ff` | motion | 0.3046 mm | 0.2 to … | pass | Gap from the FWD tyre to the drum in FF; Sony marks a clearance. |
| `fwd_pulley.clear_of_drum_in_rew` | motion | 0.3046 mm | 0.2 to … | pass | Gap from the FWD tyre to the drum in REW; Sony marks a clearance. |
| `clutch.felt_is_squeezed` | motion | 0.03 mm | 0.01 to 0.1 | pass | How far the drum's face stands into the felt: the friction faces must bear on each other, not stand apart. |
| `clutch.spring_bears_on_its_seat` | motion | 0.004 mm | 0.001 to 0.05 | pass | How far the spring's end coil stands into the brass seat it presses on; its other end stands the same way in the drum's well. |
| `clutch.pressed_parts_grip_the_shaft` | motion | 0.004 mm | 0.001 to 0.02 | pass | Least interference between the shaft and the bores pressed on it (reel table, gear, spring seat). The drum must be free on the shaft instead. |
| `takeup.shaft_endplay` | motion | 0.1 mm | 0.05 to 0.2 | pass | Room for the shaft to move along its axis: the space between the reel table and the gear, less the bush and the two thrust washers that stand in it. |
| `torque.fast_wind_needs_tyre_force` | motion | 53.4731 g |  | info | Info: the force with which the FF/REW tyre must be pressed on the flywheel to pass Sony's least fast-wind torque in FF, taking rubber on brass at 0.8. Lever (B)'s spring is modelled and checked by torque.fast_wind_min; this figure is the required tyre force, not a separate spring check. |
| `gear.step_mate_meshes_with_the_42_tooth_ring` | motion | 0.0002 % | 0 to 0.1 | pass | Larger of two mismatches: tooth speed of the gear against the ring that drives it, and its distance from the take-up axis against where their teeth mesh. |
| `gear.third_train_moves_tooth_for_tooth` | motion | 0 % | 0 to 0.1 | pass | Largest mismatch of tooth speed in the two meshes: the pulley's pinion with the second gear's wheel, the second gear's pinion with the third gear. |
| `gear.third_train_stands_in_mesh` | motion | 0 mm | 0 to 0.05 | pass | Largest departure of the two centre distances from where the counted teeth mesh. |
| `shutoff.clear_while_reel_turns` | motion | 0.3334 mm | 0.1 to … | pass | Smallest gap between the toothed piece and the tips of the pinion under the third gear in normal running: held back by the detection lever, at the rib's push, and at rest in STOP. If they touched it would trip with tape left. |
| `shutoff.meshes_when_reel_stalls` | motion | 0.5912 mm | 0.4 to 0.8 | pass | How deep the toothed piece stands among the pinion's teeth once the detection lever has fallen back (it must then be unswung). A tooth of the pinion is 2.25 modules deep. |
| `shutoff.gear_carries_lever` | motion | 3 teeth | 2 to 4 | pass | How far the pinion drives the meshed toothed piece along the lever before it lets go, in teeth of the pinion. |
| `shutoff.release_lever_turns_only_when_tripped` | motion | 6 deg | 3 to … | pass | Turn of release lever C when the toothed piece has been driven along; it must not move at any earlier stage. |
| `shutoff.piece_pushes_release_lever` | motion | 0.9787 mm | 0 to 0.15 | **fail** | Nearest vertices of the toothed piece and release lever C in the tripped pose. This estimate can exceed the actual surface gap. The animation alone cannot demonstrate contact. |
| `shutoff.release_lever_untouched_before_the_drive` | motion | 1.3898 mm | 0.3 to … | pass | Smallest vertex distance between the toothed piece and release lever C at rest, held back, pushed out by the rib and in mesh. |
| `shutoff.rib_rocks_the_lever` | motion | 36.3643 % | 34 to 40 | pass | Share of a turn off rest, measured at the common depth of the blade and rib. Running footage gives 34–40%. Stroke is 1.5734 mm. The spring eye moves 0.5548 mm against 0.86 mm at the filmed block. |
| `shutoff.pushed_out_by_the_rib` | motion | 0 mm | 0 to 0.05 | pass | The lever's pushed-out stage against the rib's reach: the blade's foot should just meet the rib there. |
| `ffrew.ff_lever_drives_lever_a` | motion | 0.02 mm | 0 to 0.05 | pass | Gap between the FF lever's cam and its post on Lever (A) with FF pressed: the ramp must be what has slid the bar (0.02 designed). |
| `ffrew.rew_lever_drives_lever_a` | motion | 0.02 mm | 0 to 0.05 | pass | Gap between the REW lever's cam and its post on Lever (A) with REW pressed (0.02 designed). |
| `ffrew.cams_clear_otherwise` | motion | 0.12 mm | 0.08 to … | pass | Smallest gap between either cam and either post at rest and with the other button pressed: a lever must not move the bar unless its own button is pressed. |
| `ffrew.selector_pin_rides_in_its_slot` | motion | 0.0295 mm | 0.02 to 0.08 | pass | Smallest gap between the post on gear A's arm and the walls of Lever (A)'s fork, at rest, in FF and in REW: the post stays in the fork as the bar slides and the arm swings. |
| `ffrew.lever_a_slides_opposite_ways` | motion | 179.9991 deg | 179 to … | pass | FF slides it 1.062 mm, REW 1.704 mm, opposite ways along its length. |
| `cassette.rests_on_locating_pins` | axes | 0 mm | 0 to 0.05 | pass | Gap between the cassette's head band and the locating pins' base flanges at rest: the standard supports a cassette on rings round its reference holes (ECMA-34 Fig. 5), and the depth stack puts the flanges at the band. 0.01 is shown. |
| `tape.runs_within_roller_capstan_head_and_guide` | motion | 0.5 mm | 0.05 to … | pass | Least overlap, at either edge of the 3.81 mm tape, of the pinch roller, the capstan, the head face and the tape guide: the tape must lie wholly on each. |
| `gear.s_gear_b_ratio` | motion | 0.6667  | 0.666 to 0.6673 | pass | Speed against S gear A; tooth ratio 40/60. Motion rig: -u*(40/60) |
| `gear.fr_train_moves_tooth_for_tooth` | motion | 0 % | 0 to 0.1 | pass | Largest mismatch of tooth speed among the gears in mesh: the FR pulley with FR gear B and FR gear B with FR gear A in FF and REW, FR gear A with the clutch gear in FF, FR gear A with S gear B in REW. |
| `gear.fr_gear_a_meets_clutch_gear_in_ff` | motion | 12.8999 mm | 12.85 to 12.95 | pass | Distance from FR gear A to the clutch gear in FF, against the distance at which their teeth mesh. |
| `gear.fr_gear_a_meets_s_gear_b_in_rew` | motion | 11.2505 mm | 11.2 to 11.3 | pass | Distance from FR gear A to S gear B in REW, against the distance at which their teeth mesh. |
| `ratio.FR_gear_A` | motion | 0  |  | info | Motion rig: u*(40/15) if m==3 else -t*(60/26) if m==2 else 0. No target yet. |
| `ratio.secondary_gear` | motion | -0.1115  |  | info | Motion rig: -a*(0.278719486567)*(12/30). No target yet. |
| `ratio.third_gear_cam` | motion | 0.0329  |  | info | Motion rig: a*(0.278719486567)*(12/30)*(13/44). No target yet. |
| `ratio.middle_pulley_and_primary_pinion` | motion | 0.2787  |  | info | Motion rig: a*(0.278719486567). No target yet. |
| `ratio.FR_pulley_and_tyre` | motion | 0  |  | info | Motion rig: -t*(60/28) if m==2 else u*(40/15)*(26/28) if m==3 else 0. No target yet. |
| `ratio.motor_rotor_and_pulley` | motion | -4.8667  |  | info | Motion rig: a*(-4.866666667). No target yet. |
| `fr_pulley.touches_flywheel_in_ff` | motion | -0.08 mm | -0.3 to 0 | pass | Gap from the flywheel rim to a tyre of the target size; friction drive needs slight compression. |
| `fr_pulley.touches_flywheel_in_rew` | motion | -0.08 mm | -0.3 to 0 | pass | Gap from the flywheel rim to a tyre of the target size; friction drive needs slight compression. |
| `fr_pulley.moves_between_modes` | motion | 1.1054 mm | 0.2 to … | pass | Largest shift from STOP in PLAY; this axis is carried on a lever and has to move. |
| `fr_gear_a.moves_between_modes` | motion | 2.3904 mm | 0.2 to … | pass | Largest shift from STOP in FF/REW; this axis is carried on a lever and has to move. |
| `fwd_pulley.moves_between_modes` | motion | 0.6 mm | 0.2 to … | pass | Largest shift from STOP in PLAY; this axis is carried on a lever and has to move. |
| `pinch_roller.moves_between_modes` | motion | 3.1029 mm | 0.2 to … | pass | Largest shift from STOP in PLAY; this axis is carried on a lever and has to move. |
| `fr_gear_a.swings_between_ff_and_rew` | motion | 3.8197 mm | 0.5 to … | pass | FF sends drive to the take-up side, REW to the supply side, by swinging this gear. |
| `pinch_roller.meets_capstan_in_play` | motion | -0.0995 mm | -0.5 to 0 | pass | Roller-to-capstan gap in PLAY at the target roller and capstan sizes. |

Totals by group: wiring 2 pass, 0 fail; solids 0 pass, 1 fail; envelope 27 pass, 3 fail; axes 30 pass, 5 fail; motion 81 pass, 2 fail, 7 for information; parts 12 pass, 0 fail; size 5 pass, 0 fail.
