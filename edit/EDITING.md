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

## What moves where

The *Motion rig* controllers and their drivers set the native poses, pivots and nominal speeds. To adjust a driver, find the part by `part_id` and follow its driver to the controller. Keep expressions simple so they work with scripts off. Use arithmetic, comparisons and `a if b else c`.

The viewer uses those exports to simulate the running mechanism. Check the relevant files in [the viewer source](../rebuild/viewer/) when changing a pulley, gear, key or wire.

| Viewer source | What it controls |
|---|---|
| `belt-fit.mjs` | In the viewer, fits BLT-002 and both grooves to a 3.08 s cam revolution while preserving loop length. Relieves the belt side of the original THR-002 post by about 0.08 mm. Recheck the running clearance if you replace these meshes. |
| `transmission.mjs`, `gear-mesh.mjs`, `spring-motion.mjs` | Motor speed, belt ratios, tooth indexing and winding spring motion |
| `engagement.mjs`, `flywheel.mjs`, `shutoff.mjs` | Key travel, switch timing, acceleration, coast and cam release |
| `tape.mjs`, `tape-path.mjs`, `tape-contact.mjs` | Pack radii, moving tape, guide rollers and pressure pad on the detailed cassette |
| `service-order.mjs`, `service-mounts.mjs`, `service-solder.mjs` | Teardown order, estimated bench fixtures and individual lead releases |

The detailed cassette is generated from `../rebuild/config/model.json`. The Blender file contains the original cassette. The four extra screws in `service-mounts.mjs` illustrate possible mounting positions on the bench only. Leave those ledger rows marked to make until the corresponding parts are modelled in Blender.

After editing a connection, check the [wiring map and test guide](WIRING.md). Update the map separately when routing changes. The build does not regenerate the map.

## If you change a shared dimension

Check the connected parts in the [ledger](parts-ledger.csv). After rebuilding, run the listed [tests](../rebuild/tests/suites.mjs) from `rebuild/`, for example `npm test -- door_motion fit_camera`.

| Dimension | Register entries | Parts to check together | Tests to rerun |
|---|---|---|---|
| Body width | [`body.width`](targets.json#L94), [`body.front_width`](targets.json#L93) | EXT-010, EXT-020, EXT-030, GRL-001 | `owner_geometry`, `door_motion`, `fit_camera` |
| Body depth | [`body.depth`](targets.json#L95), [`body.depth_minimum_from_stack`](targets.json#L179) | EXT-010, EXT-020, EXT-030, EXT-040, MEC-001, MEDIA-001, MEDIA-002, BAT-001 | `door_motion`, `eject_motion`, `battery_attachments`, `fit_camera` |
| Pulleys and belts | [`flywheel.rim_diameter`](targets.json#L148), [`belt.main.inner_diameter`](targets.json#L136), [`tyre.fr_pulley.od`](targets.json#L142), [`capstan.diameter`](targets.json#L105), [`axis.middle_pulley`](targets.json#L160) | MTR-005, MEC-011, BAY-052, DRV-020, DRV-021, DRV-023, BLT-001, BLT-002 | `powered_drive`, `drive_motion`, `cam_shutoff` |
| Battery bay | [`cell.aa_diameter_max`](targets.json#L80), [`bay.cassette_to_chassis_end_battery`](targets.json#L182), [`dc_jack.battery_preload`](targets.json#L216), [`battery_cover.open_angle`](targets.json#L82) | AA-001, AA-002, BAT-001, BAT-010, BAT-011, BAT-020, BAT-021, BAT-060, BAT-061, MEDIA-001, BCL-010, EXT-040, EXT-041, EXT-042, JCK-35, JCK-36 | `battery_attachments`, `battery_handling`, `cell_clearance`, `plug_fit` |
| Switch S901 | [`switch.s901.make_fraction`](targets.json#L211), [`switch.s901.full_throw_fraction`](targets.json#L212) | SWT-002, SWT-003, SWT-004, SWT-005, SWT-007 | `native_deformation`, `wiring_contacts`, `powered_drive` |
| Socket-end depth | Add an entry with evidence before changing this dimension. | JCK-01, JCK-03, JCK-11, JCK-12, JCK-13, JCK-21, JCK-22, JCK-23, JCK-24, JCK-35, JCK-36 | `plug_fit`, `native_deformation`, `wiring_contacts` |
| Motor can diameter | Add an entry with evidence before changing this dimension. | MTR-001, MTR-002, MTR-003, MTR-006, MTR-010, MTR-040, MTR-042, RET-105, RET-106 | `owner_geometry`, `drive_motion` |
| Gear-plate height | Add an entry with evidence before changing this dimension. | DRV-001, DRV-010, DRV-011, DRV-012, DRV-013, DRV-014, DRV-015, DRV-016, DRV-017, DRV-310, DRV-311, DRV-312 | `gear_mesh`, `drive_motion` |

## Accessories and plugs

The headphones' and the adapter's *Move assembly* objects are controllers too. `plug_socket` picks a socket (0 unplugged; headphones 1 socket A, 2 socket B; adapter 1 DC IN) and `plug_insertion` runs from 0, the plug's tip at the socket's mouth, to 1, seated. The plug, the cord's moving end, the socket springs and the battery switch follow them. Save both accessories unplugged and seated (`plug_socket` 0, `plug_insertion` 1). Each cord's moving end is a separate piece, *… · plug end*, whose shape keys hold its route for each state.

## Exterior versions

The *Exterior version* choice on the transport controller switches between Later, Intermediate and Early. Only lettering differs. A piece that only some versions show carries `exterior_versions` and two visibility drivers, both set by `show_in_versions` (below); an untagged piece shows in all three. Save with Later selected. `targets.json` holds the table of what each version shows, and the build stops if the model disagrees with it.

## Part IDs

IDs are issued once and never reused; a removed part's ID stays reserved in `../rebuild/config/part-ids.json`. Renaming an object does not change its ID. The build refuses a part without a row in `parts-ledger.csv`.

In Blender's Python console, load `../rebuild/tools/authoring.py` and use:

| To | Call |
|---|---|
| Give a new object an ID | `assign_part(object, registry_path, prefix='PRT')` |
| Add a piece to an existing part | `attach_geometry(piece, part)` |
| Mark an object or collection as not part of the model | `mark_helper(object_or_collection)` |
| Show a lettering piece only in some exterior versions | `show_in_versions(piece, ['intermediate', 'early'])` |
| Fill in missing viewer settings | `complete_defaults(part)` |
| Give a new part its ledger row | `add_ledger_row(part_id, ledger_path, registry_path)` |

`registry_path` is the path to `part-ids.json`. The helpers do not save; you do. The build refuses a model with a missing or duplicate ID and says which object to fix.

Keep the fictional number 12345 on the battery label BAT-062 and chassis sticker MEC-017 consistent with the scene properties beginning with `release_serial_`. Use only fictional numbers. Keep personal identifiers, reference filenames and private paths out of the model, including embedded file references.

## The tape's music

`music/canon-in-d.mp3` is the recording on the tape, from the start of side A. To use another, replace that file with an MPEG-1 Layer III file that starts with an Info frame and carries no tags (no title, artist or cover art: the build refuses them, since they can hold names). Then run a full build in `../rebuild/`.

## The four lists

For list-only changes, run `npm run build:viewer` in `../rebuild/`. Changes to the native parts or ID registry require a full build.

- `service-manual-parts.csv`: what Sony's manual says exists. `model_part_ids` names the model parts that represent an entry. An entry with none must be for the earlier model, servicing or packing, or be named by a piece still to make. Write `EXT-030/later` when only one state of a part is the manual's part.
- In `targets.json`, omit `role` for a comparison that can support an assessment, use `source` for an active input only, and use `planned` for a proposed value that leaves the model and its checks unchanged.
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

- If a tied part or target changes, the assessment stops counting: review it, delete its `bound_to` block, accept again.
- If the model fails the check, the measurement stays on record and the feature stays at level 1. Fix the model, not the target.
- Two measurements of one feature that cannot both be right stay as two targets; neither counts until one is withdrawn.
- Level 6 needs a `corroborations` entry naming two level 5 assessments from different issues, with `"distinct_people_and_units_verified": true`.
- A feature dropped from a checklist, or any change of level, shows in `npm test` as a change to accept.

Store issue numbers only. Names, serial numbers, photographs and links stay in the issue.
