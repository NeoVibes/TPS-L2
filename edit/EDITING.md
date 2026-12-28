# Editing the model

Open `Portable Tape Player.blend` in Blender 5.2 or newer. It contains no scripts, so leave "Auto Run Python Scripts" off. Units are millimetres.

Save your edits, then follow the [rebuild guide](../rebuild/REBUILDING.md) to see them in the folder viewer and the standalone player.

## What is in the file

| Collection | Holds |
|---|---|
| Exterior, Mechanism, Electronics | The parts, grouped as the viewer loads them (`view/geometry/exterior.js` and so on) |
| Cassette | The original cassette parts |
| Motion rig | Controllers, pivots and the hidden objects that carry motion to the parts. No shapes of its own. |
| Helpers | Lights, three demo cameras, belt guides, and a hidden group of construction cutters and datums |

Every part is one object with a `part_id` (for example `CTL-04`). Extra pieces of the same part carry `owner_part_id`. Lettering is ordinary mesh.

The topology check expects one shell per part unless you specify the intended total in `closed_shells` on the main object. For example, count a capacitor and its two separate leads as three. Choose the count from the design. The check cannot tell whether the design is complete. Use `surface_artwork` or the prefix `ART ` (including the space) only for printed or painted surfaces.

The check welds at 0.001 mm within each object, counts shells connected across edges and checks manifold edges and vertices, nonzero face areas, winding and positive volume. Separate objects can touch. The check does not detect general intersections. [master-parts.csv](../view/master-parts.csv) gives the counts and any faults for each part and variant. [TARGETS.md](../view/TARGETS.md) counts a failing part once across all variants. A successful build can report failed checks.

## What moves where

The *Motion rig* controllers and their drivers set the native poses, pivots and nominal speeds. To adjust a driver, find the part by `part_id` and follow its driver to the controller. Keep expressions simple so they work with scripts off. Use arithmetic, comparisons and `a if b else c`.

The detector bend, guide, pin, follower shoe and folded anchor are native solids. The cap has three closed bodies, the rocking wing, the rotating disc and the inset index. The contact strip pivots separately from its folded support, so STF-011 has two closed bodies. Keep each moving child's owner and articulation tag. The FRL-021 Stretch key moves the wire cross sections together. The viewer uses the lever hook to set the weight and rotates the wire about its fixed post.

The shut-off blade uses a 4.12 mm wide arc with a 20 mm radius. The centre of curvature lies outside the solid. In the held pose, the direction in `shutoff.face_x` and `face_y` locates that centre at `shutoff.foot_distance` from the third gear axis. Changing this direction must leave the cam and its phase datum fixed. The 9° swing and circular face are designed to reproduce the 34–40% of a turn off rest seen in running footage. The actual working edge is hidden.

The native check intersects the rib and blade sections 5.15 mm behind the reference plane. The spring eye is the reference point for block travel. The filmed block moves farther and the detector spends longer near full travel. The running gear appears to reach 5.18 mm and the loose gear 5.8–5.9 mm. The model retains a 3.3 mm rib radius and 2.5 mm offset. The nine-tooth pinion advances 40° per pitch. The model allows the rack to engage at 320° or 0° (indices 8 and 0), one pitch beyond the earlier 280°/320° pair. The 280° entry would overlap this shoe by 0.765 mm. The 0.65 mm back edge clears the motor shaft in its separate layer. The stall phase determines which opening comes next.

The profile, engagement teeth and three-pitch stroke are design estimates. The working edge and first engaged tooth are hidden. Two filmed releases on a faulty player show about 95–96° from the finger's halfway point to its return. The simulated slide lasts 120°. These landmarks may represent different events. Shifting both endpoints leaves the duration in degrees unchanged. Recheck both entries through release after any change to the foot, rib, post or rack.

The temporary secondary belt fit is still in the viewer. Blender shows pitch radii of 2.220 and 7.965 mm. The viewer uses 2.729 and 7.525 mm, and the replay turns both pulleys at those fitted rates. Leave BLT-002, MEC-011 and DRV-020 together for the planned drive revision.

The viewer uses those exports to simulate the running mechanism. Check the relevant files in [the viewer source](../rebuild/viewer/) when changing a pulley, gear, key or wire.

| Viewer source | What it controls |
|---|---|
| `belt-fit.mjs` | In the viewer, fits BLT-002 and both grooves to a 3.08 s cam revolution while preserving loop length. The belt passes behind the thin end of THR-002. Recheck that clearance if you replace these meshes. |
| `transmission.mjs`, `gear-mesh.mjs`, `spring-motion.mjs` | Motor speed, belt ratios, tooth indexing and winding spring motion |
| `engagement.mjs`, `flywheel.mjs`, `shutoff.mjs` | Key travel, switch timing, acceleration, coast and cam release |
| `tape.mjs`, `tape-path.mjs`, `tape-contact.mjs` | Pack radii, moving tape, guide rollers and pressure pad on the detailed cassette |
| `service-order.mjs`, `service-mounts.mjs`, `service-solder.mjs` | Teardown order, estimated bench fixtures and individual lead releases (places from `terminal-ports.json`) |

The detailed cassette is generated from `../rebuild/config/model.json`. The Blender file contains the original cassette. The two extra screws (P-0565 and P-0566) in `service-mounts.mjs` illustrate possible mounting positions on the bench only. Leave those ledger rows marked to make until the corresponding parts are modelled in Blender.

### Hardware included in the model

MB-013 clamps the split pad at the tone end. MB-012 sits by the volume fixing. H1 is the projecting battery-end post. MB-011 stays reserved. Keep VOL-060 and its nut with the main board during removal. The two DC foot screws JCK-34 and JCK-41 are separate from the two socket ear screws. Both main-board screws and both foot screws have native threads.

MEC-001 includes the restored slot at the board support and two DC mounting regions. Preserve both areas if you edit the chassis. Check the installed bend in WIR-PWR-06 near the main-board screw and its separate lead motion during jack withdrawal. For STOP and EJECT check both bodies of STP-003, their relation to STP-002 and STP-004, and the cassette and spring motion together.

## Move a board or a part with wires

[terminal-ports.json](terminal-ports.json) lists the 84 wire ends. Each is placed in the coordinates of the part it is soldered to, so it moves with that part. The bench takes its 27 solder places from the same file.

1. Move the board together with the parts mounted on it. To move a terminal on its part, change `at` in the file. Save the Blender file.
2. Let the wires follow. This writes a new file and leaves the open one alone. Replace the old file with it.

   ```sh
   blender --background --factory-startup --disable-autoexec --python-exit-code 1 \
     "edit/Portable Tape Player.blend" --python rebuild/tools/wires.py -- "$PWD/moved.blend"
   ```

3. Build. From `rebuild/`, run `node tools/wiring-map.mjs` to write the [wiring map](WIRING.md), then `npm test -- terminal_ports wiring`.

Each wire keeps its drawn shape, and the move fades out along it. Put the part back and run step 2 again to get the drawn wire back exactly. The tool does not steer round other parts, so look at the route and check its clearance. Use it for corrections of a millimetre or two. Redraw the wire for more.

## Play the transport in Blender

The file opens in **authoring mode**. The original action and 3,569 object drivers still operate the rig. Eight more actions hold the viewer's sampled motion. The disc and index turn on the rocking wing, the contact strip pivots on its support, and the wire stretches as its hook moves. The actions include switch and latch events. Camera moves, shell opacity, audio and evidence colours stay in the viewer.

1. Install the [locked packages](../rebuild/REBUILDING.md). From `rebuild/`, generate the recording from the supplied viewer with `node tools/motion-export.mjs ../../transport.ndjson`. Use the tested Node version and an unused destination. The command writes beside the kit. Keep the complete recording, including all twelve runs.
2. Open the supplied Blender file with automatic scripts disabled. In the Python Console (Shift F4), run these lines. The helper checks the saved scene and recording against the bake before applying temporary constraints.

   ```python
   import bpy, runpy
   from pathlib import Path
   kit = Path(bpy.data.filepath).resolve().parents[1]
   transport = runpy.run_path(str(kit / "rebuild/tools/transport_preview.py"))
   recording = kit.parent / "transport.ndjson"
   transport["preview"]("side_end", recording)
   ```

3. Return to the 3D Viewport (Shift F5). Scrub the timeline or press Space. For another sequence repeat the last line with `play`, `ff`, `rew`, `stop`, `cue`, `review` or `ff_to_rew`. The `side_end` action plays through auto-stop.
4. **Before saving, editing or exporting**, stop the timeline and run `transport["stop_preview"]()` in the console. This removes the temporary targets, restores the frame range, driver settings and controller values, and returns control to the authoring rig. If you accidentally saved during playback, reopen an untouched copy. Assigning an action directly in the Action Editor omits the child and spring bindings.

### Rebuild the actions after an edit

Work in two separate kit copies called `before` and `after`. Keep the previous good file. Finish all solver, version and geometry edits first. Use absolute paths in the commands below. Run them from the parent folder, replacing `blender` with the path to the tested executable if necessary. Start both copies from the same sources and locked dependencies. Choose new paths for each recording, output model and receipt.

1. In `before/rebuild`, run `npm run build`, then `node tools/motion-export.mjs ../../before.ndjson`. Return to the parent folder. With playback off, bake to a new file.

   ```sh
   blender --background --factory-startup --disable-autoexec --python-exit-code 1 \
     --python before/rebuild/tools/rebake.py -- \
     "$PWD/before/edit/Portable Tape Player.blend" "$PWD/before.ndjson" "$PWD/baked.blend"
   ```

2. Put the new file in `after/edit` under the original model name. In `after/rebuild`, run `npm run build` and `node tools/motion-export.mjs ../../after.ndjson`. Return to the parent folder and generate the receipt.

   ```sh
   python3 after/rebuild/tools/replay_receipt.py before/rebuild after/rebuild \
     before.ndjson after.ndjson new-receipt.json
   ```

3. Saving the actions changes the file hash. The receipt checks the two exports and recordings, allowing only the new source and derived hashes. Any other change needs investigation. Keep the generated `new-receipt.json` in the second copy as `after/rebuild/tools/replay-receipt.json`. Run the [saved replay check](../rebuild/REBUILDING.md#verify-the-saved-replay) and inspect the result before adopting that copy. Never update a hash by hand.

## If you change a shared dimension

Check the connected parts in the [ledger](parts-ledger.csv). After rebuilding, run the listed [tests](../rebuild/tests/suites.mjs) from `rebuild/`, for example `npm test -- door_motion fit_camera`.

| Dimension | Register entries | Parts to check together | Tests to rerun |
|---|---|---|---|
| Body width | [`body.width`](targets.json#L95), [`body.front_width`](targets.json#L94) | EXT-010, EXT-020, EXT-030, GRL-001 | `owner_geometry`, `door_motion`, `fit_camera` |
| Body depth | [`body.depth`](targets.json#L96), [`body.depth_minimum_from_stack`](targets.json#L180) | EXT-010, EXT-020, EXT-030, EXT-040, MEC-001, MEDIA-001, MEDIA-002, BAT-001 | `door_motion`, `eject_motion`, `battery_attachments`, `fit_camera` |
| Pulleys and belts | [`flywheel.rim_diameter`](targets.json#L149), [`belt.main.inner_diameter`](targets.json#L137), [`tyre.fr_pulley.od`](targets.json#L143), [`capstan.diameter`](targets.json#L106), [`axis.middle_pulley`](targets.json#L161) | MTR-005, MEC-011, BAY-052, DRV-020, DRV-021, DRV-023, BLT-001, BLT-002 | `powered_drive`, `drive_motion`, `cam_shutoff` |
| Battery bay | [`cell.aa_diameter_max`](targets.json#L81), [`bay.cassette_to_chassis_end_battery`](targets.json#L183), [`dc_jack.battery_preload`](targets.json#L216), [`battery_cover.open_angle`](targets.json#L83) | AA-001, AA-002, BAT-001, BAT-010, BAT-011, BAT-020, BAT-021, BAT-060, BAT-061, MEDIA-001, BCL-010, EXT-040, EXT-041, EXT-042, JCK-35, JCK-36 | `battery_attachments`, `battery_handling`, `cell_clearance`, `plug_fit` |
| Switch S901 | [`switch.s901.make_fraction`](targets.json#L211), [`switch.s901.full_throw_fraction`](targets.json#L212) | SWT-002, SWT-003, SWT-004, SWT-005, SWT-007 | `native_deformation`, `wiring_contacts`, `powered_drive` |
| Socket-end depth | Add an entry with evidence before changing this dimension. | JCK-01, JCK-03, JCK-11, JCK-12, JCK-13, JCK-21, JCK-22, JCK-23, JCK-24, JCK-35, JCK-36 | `plug_fit`, `native_deformation`, `wiring_contacts` |
| Motor can diameter | Add an entry with evidence before changing this dimension. | MTR-001, MTR-002, MTR-003, MTR-006, MTR-010, MTR-040, MTR-042, RET-105, RET-106 | `owner_geometry`, `drive_motion` |
| Gear-plate height | Add an entry with evidence before changing this dimension. | DRV-001, DRV-010, DRV-011, DRV-012, DRV-013, DRV-014, DRV-015, DRV-016, DRV-017, DRV-310, DRV-311, DRV-312 | `gear_mesh`, `drive_motion` |

## Accessories and plugs

The headphones' and the adapter's *Move assembly* objects are controllers too. `plug_socket` picks a socket (0 unplugged; headphones 1 socket A, 2 socket B; adapter 1 DC IN) and `plug_insertion` runs from 0, the plug's tip at the socket's mouth, to 1, seated. The plug, the cord's moving end, the socket springs and the battery switch follow them. Save both accessories unplugged and seated (`plug_socket` 0, `plug_insertion` 1). Each cord's moving end is a separate piece, *… · plug end*, whose shape keys hold its route for each state.

## Exterior versions

The *Exterior version* choice on the transport controller switches between Later, Intermediate and Early. Only lettering differs, and with it the door, whose lettering is pressed through the sheet: `EXT-030` is the Later door, and an attached body marked `version_body` is the STEREO door. A piece that only some versions show carries `exterior_versions` and two visibility drivers, both set by `show_in_versions` (below); an untagged piece shows in all three. Save with Later selected. `targets.json` holds the table of what each version shows, and the build stops if the model disagrees with it.

## Part IDs

IDs are issued once and never reused; a removed part's ID stays reserved in `../rebuild/config/part-ids.json`. Renaming an object does not change its ID. The build refuses a part without a row in `parts-ledger.csv`.

In Blender's Python console, load `../rebuild/tools/authoring.py` and use:

| To | Call |
|---|---|
| Give a new object an ID | `assign_part(object, registry_path, prefix='PRT')` |
| Add a piece to an existing part | `attach_geometry(piece, part)` |
| Mark an object or collection as not part of the model | `mark_helper(object_or_collection)` |
| Show an attached piece only in some exterior versions | `show_in_versions(piece, ['intermediate', 'early'])` |
| Fill in missing viewer settings | `complete_defaults(part)` |
| Give a new part its ledger row | `add_ledger_row(part_id, ledger_path, registry_path)` |

`registry_path` is the path to `part-ids.json`. The helpers do not save; you do. The build refuses a model with a missing or duplicate ID and says which object to fix.

Keep the fictional number 12345 on the battery label BAT-062 and chassis sticker MEC-017 consistent with the scene properties beginning with `release_serial_`. Use only fictional numbers. Keep personal identifiers, reference filenames and private paths out of the model, including embedded file references.

## The tape's music

`music/canon-in-d.mp3` is the recording on the tape, from the start of side A. To use another, replace that file with an MPEG-1 Layer III file that starts with an Info frame and carries no tags (no title, artist or cover art: the build refuses them, since they can hold names). Then run a full build in `../rebuild/`.

## The five lists

For list-only changes, run `npm run build:viewer` in `../rebuild/`. Changes to the native parts or ID registry require a full build.

- `service-manual-parts.csv`: what Sony's manual says exists. `model_part_ids` names the model parts that represent an entry. An entry with none must be for the earlier model, servicing or packing, or be named by a piece still to make. Write `EXT-030/later` when only one state of a part is the manual's part.
- In `targets.json`, omit `role` for a comparison that can support an assessment, use `source` for an active input only, and use `planned` for a proposed value that leaves the model and its checks unchanged.
- `terminal-ports.json`: every wire end, its land, net and direction, and the bench's solder places.
- `assessments.json`: accepted confirmations. This is what raises a part's level.
- `parts-ledger.csv`: one row per physical piece. A row naming model parts in `part_ids` is modelled; a row naming none is still to make and needs a `name`, a `basis`, and a Sony entry, a photograph or Sony's view and grid cell. Piece numbers are never reused: `last_piece` in `../rebuild/config/part-ids.json` is the highest issued, and only rises.

When modelling an existing piece, preserve its piece number, evidence classification, mounting references and Sony relationship. Move the display name to the model and use the service catalogue for any Sony link. A photograph supporting a piece's existence does not establish its dimensions. For example, the battery label P-0573 is represented by BAT-062 and retains its two-unit photo basis.

## Accepting a confirmation

A part's level (see `../README.md`) is the lowest level among its required features. A feature is one measurable thing: a diameter, a thickness, a position, a travel.

1. **Add the measurement to `targets.json`** as its own target, class `measured`. It needs a check, or it cannot raise a level:
   - `"measure": {"size_of": "BAY-052", "along": "width"}` checks the part's size along a model axis (`width`, `depth`, `height`) or its `longest` length. Use an axis only for a part that sits square to the model.
   - anything else needs a check in `../rebuild/tools/targets.mjs`, with a test.
2. **Add the assessment.** Levels 3 to 5 need a target. A part with several rows in the master list (a cassette part, or one whose lettering differs between exterior versions) also needs its `"variant"` as the list shows it.

   ```json
   {"id": "A-0001", "part": "BAY-052", "feature": "diameter", "level": 4, "target": "capstan.diameter.measured", "issues": [12]}
   ```

3. **Give the part a checklist** of what defines it: `"checklists": {"BAY-052": {"features": ["diameter", "length", "axis position"], "reviewed": "issue 12"}}`. Without one, its only feature is the placeholder "overall geometry", which stays at level 1.
4. `npm run build:viewer`, read the result, then `npm run accept`, which ties the assessment to the parts' current shape, position and motion and to the target's definition (its `bound_to` block).

The build then enforces:

- If a tied part or target changes, the assessment stops counting: review it, delete its `bound_to` block, accept again. If accepting fails, the assessments, `view/` and the accepted state stay as they were.
- If the model fails the check, the measurement stays on record and the feature stays at level 1. Fix the model, not the target.
- Two measurements of one feature that cannot both be right stay as two targets; neither counts until one is withdrawn.
- Level 6 needs a `corroborations` entry naming two level 5 assessments from different issues, with `"distinct_people_and_units_verified": true`.
- A feature dropped from a checklist, or any change of level, shows in `npm test` as a change to accept.

Store issue numbers only. Names, serial numbers, photographs and links stay in the issue.
