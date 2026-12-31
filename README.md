# Sony TPS-L2

The first Walkman, rebuilt in 3D. Press play and the tape runs. Open it up to follow the belts, gears and levers in motion. Then take it apart, screw by screw, and put it back together.

### [▶ Play it in your browser](https://neovibes.github.io/TPS-L2/)

https://github.com/user-attachments/assets/7bcb9e35-8bab-42a6-90ba-847dc3d54ec1

[CAD files](#cad-files) · [Roadmap](#roadmap) · [How to help](#take-part) · [Open an issue](https://github.com/NeoVibes/TPS-L2/issues/new/choose)

[Tape path](https://neovibes.github.io/TPS-L2/#demo=tape-path) · [Automatic shut-off](https://neovibes.github.io/TPS-L2/#demo=autostop) · [Take apart](https://neovibes.github.io/TPS-L2/#demo=bench) · [Exploded](https://neovibes.github.io/TPS-L2/#demo=exploded)

Each demonstration opens at rest. Choose **Replay demonstration** to start over. For the tape path and automatic shut-off, Replay also presses PLAY. Use **Explore → Display → Shell opacity** to see through the assembled case. Under **Camera** or in a part’s details, **Copy current view link** shares the framing, lettering, cassette, opacity, inspection and selection. Shared views open paused with sound off. On disk, on localhost and in the single file, paste the copied fragment after another copy’s address.

[![The Sony TPS-L2 in its three versions, Early, Intermediate and Later](publish/github/three-versions.png)](https://neovibes.github.io/TPS-L2/)

Sony launched the TPS-L2 in 1979. It has two headphone sockets, so two people could listen together, and an orange **Hot Line** button so they could talk over the music. This model covers the three versions of the lettering, from the first **STEREO** players to the later **WALKMAN** lid.

## Watch it run

[![The motor, both belts, the brass flywheel and the gears, seen from the back](publish/github/drive.jpg)](https://neovibes.github.io/TPS-L2/#context=transport)

Press **▶** and choose **See transport**. The motor turns the first belt, the belt turns the flywheel, and the gears carry the drive to the reels. **Drive close-up** takes you right in. Slow it to **0.10×** under **Explore → Speed** and follow every part.

## Follow the tape

[![The tape running from one reel, past the playback head, to the other](publish/github/tape-path.jpg)](https://neovibes.github.io/TPS-L2/#context=transport)

**Tape path** takes the cassette shell away. The tape leaves one reel, passes the head and winds onto the other at 4.76 cm a second, the real speed. Each reel speeds up or slows down as its pack of tape shrinks or grows.

## Take it apart

[![The service bench, with the motor's leads marked for desoldering](publish/github/take-apart.jpg)](https://neovibes.github.io/TPS-L2/)

**Take apart** opens a service bench with 39 stages, up to 132 operations and 27 solder joints. Undo the screws, lift the boards and look at each part in the tray. **Undo** takes you back a step, and **Reassemble all** puts everything back.

## See how it fits together

[![The player spread out: lid, cassette, mechanism, circuit boards and case](publish/github/exploded.jpg)](https://neovibes.github.io/TPS-L2/)

**Exploded** spreads out the player, and **All parts** lays out every piece. Of the 573 pieces in the current inventory, 566 are here, down to the springs, clips and circuit boards. The other seven entries are screws. Some smaller features and fasteners are still missing from the inventory.

## More to try

- Hold **FF** or **REW** while the tape plays to cue or review.
- Take the batteries out in the middle of a song, from **Actions**.
- Plug in the headphones with **Show accessories**.
- Hold **Hot Line** to mix in the sound of a room.
- Let the tape reach the end and watch the player switch itself off.

## Keep a copy

- **To enjoy it offline,** download [TPS-L2.html](https://github.com/NeoVibes/TPS-L2/releases/latest/download/TPS-L2.html) and open it. It is one file with the music built in.
- **To see how it was made,** open `view/index.html` in this source tree and keep the whole `view/` folder together. Download the [v0.3.7.2 editable kit](https://github.com/NeoVibes/TPS-L2/releases/download/v0.3.7.2/Portable.Tape.Player-v0.3.7.2.zip) to get the Blender model, viewer and rebuild tools together.
- **To open the parts in a CAD program,** use the separate [CAD files](#cad-files).

Use Chrome or Safari. Firefox is untested.

| Folder | What is in it |
|---|---|
| `view` | The player |
| `edit` | The Blender model and parts lists, explained in [EDITING.md](edit/EDITING.md) |
| `rebuild` | The tools that turn the model into the player, explained in [REBUILDING.md](rebuild/REBUILDING.md) |
| `publish` | The tools for sharing your own version, explained in [PUBLISHING.md](publish/PUBLISHING.md) |

### CAD files

**Version 0.3.7.2 adds curved CAD surfaces to 83 electronic parts** — 43 resistors, 38 capacitors and two diodes. The Blender model and player use meshes from those drawings. The dimensions come from the reconstruction and remain estimates.

Download the [v0.3.7.2 CAD ZIP](https://github.com/NeoVibes/TPS-L2/releases/download/v0.3.7.2/Portable.Tape.Player-v0.3.7.2-CAD.zip) for the STEP files, parts list and import guide. There are 567 STEP files for 566 parts because the cassette door comes in two versions. Choose one door and import the parts together in millimetres, keeping their shared origin and orientation.

**189 of 566 parts have true curved surfaces. The other 377 have only flat faces.** A few are meant to be flat. On others, small flat faces approximate a curve. In `parts.csv`, filter the `true curves` column by `yes` to find the curved parts. The list also gives the surface types and flags known issues.

The CAD files are for reference and are **unsuitable for fabrication**.

## Guide

<details>
<summary><b>Follow the drive</b></summary>

- **[See transport](https://neovibes.github.io/TPS-L2/#context=transport)** removes the case, boards and thrust bridge from view. **Fit boards** puts the boards and bridge back. **Lift boards** exposes the gears again. **Show player** closes the cutaway without rewinding the tape.
- **Drive close-up** follows the motor pulley, both belts and the clutch. The first belt turns the flywheel and return wheel. The capstan shares the flywheel shaft. Its smaller pulley drives the second belt, middle pulley and cam train. The centre of the white pulley becomes translucent so you can see the gears behind it.
- **Tape path** hides the cassette shell. With the detailed cassette selected, choose **Head close-up** to watch the spring-backed felt pad, head, moving tape, pinch roller and capstan. **Drive side** returns to the belts.
- Under **Explore**, set **Speed** to **0.10×** before pressing PLAY to watch the key, switch, motor and rollers engage in sequence. At **0.05×** the belt marks and gear teeth are easier to follow. At full speed, a fast wheel can appear stationary or turn backwards between screen refreshes.

In PLAY the forward idler drives the take-up clutch. The capstan pulls the tape at 4.76 cm/s at 1×. Each reel changes speed as its tape pack grows or shrinks. **Explore → Tape position → End** during PLAY shows automatic shut-off. The reels stall, the cam drives the release rack and the key returns to STOP.

The curved follower shoe and the two possible rack entries at 320° and 0° are fitted estimates. Both clear the cam in the model. Available footage hides the first tooth that catches the rack, so the timing on a real player remains uncertain. You can [replay the motion in Blender](edit/EDITING.md#play-the-transport-in-blender) to inspect the contact and the release.

During PLAY, hold **FF** to cue or **REW** to review. Release to resume playback. From STOP, either wind key latches. You can then press the opposite wind key or PLAY directly. The winding tyre takes power from the flywheel rim and the gears select a reel. At the tape limit the reels stop while the motor and belts continue running. Press **■** to stop.

In **See transport**, turn the player from the belts to the cassette while changing speed. The reels slow down as the drive changes and pass through zero when reversing. With the detailed cassette in PLAY, the tape bends around the silver capstan and over the black pinch roller. The small flat where the rubber presses against the tape is an estimate in the viewer. The braking time is also an estimate. The [saved Blender animations](edit/EDITING.md#play-the-transport-in-blender) use the same timing as the viewer for cue, review and changes of winding direction.

In **Assembled**, open the door. Press **■** again to raise the cassette, or tap it to take it out directly. To put it back, tap it, drag it onto the bay or closed door, or Tab to **Insert cassette** and press Enter or Space. The door stays fully open.

</details>

<details>
<summary><b>Power and sound</b></summary>

Open **Actions** and remove the batteries during playback. The key stays engaged as the motor, light and sound switch off. Reinstall the cells or connect the AC-31 adapter to **DC IN** to resume. In **Assembled**, tap the battery cover to open it to 130°, then tap a cell to take the pair out. The lower cell comes out slightly ahead of the upper one so both clear the pads at the opening. They rest beside the player. To put them back, tap them, drag them onto the open case or the closed cover, or Tab to **Insert batteries** and press Enter or Space.

Choose **Show accessories** for the MDR-3L2 headphones and AC-31 adapter. Select a socket in **Actions** or tap socket A, B or DC IN on the model. Tap a plug to pull it out. The DC plug opens the battery contact as it goes in. The viewer assumes a seated adapter supplies power. Separated views show the accessories unplugged.

**Canon in D** starts at the beginning of side A. Motion speed changes the music's speed and pitch. The tape runs silently after the song until the side ends, about 19 minutes at 1×. **Test tone** fills the side. **Mute** silences it. Drag the volume grips, adjust tone or hold **Hot Line** to mix in simulated room sound. The viewer uses no microphone. On narrow screens, look under **More** for controls.

</details>

<details>
<summary><b>Take apart and reassemble</b></summary>

Choose **Take apart** to start with power disconnected and the cassette out. The service bench has 39 stages and up to 132 operations, including two optional adjustments.

1. Choose a numbered marker or list item for a close-up. **Overview** brings the assembly back into view.
2. Press **Unscrew**, drag the selected screw to the right in close-up or use the tool slider. Each turn moves the screw by one thread pitch. The bench also has a nut, clips and a hinge pin.
3. At a board, select a lead and choose **Desolder**. Watch the iron and braid release one of 27 joints. Once the required connections are free, choose **Lift off**. Components mounted on a circuit board stay on it. At the main board, remove both board screws, release the marked joints and lift the board with the volume control. Undo its nut before withdrawing the long screw on the other side.
4. Use **Parts tray** to inspect a removed item in 3D. **Back to work** returns to the next operation. **Undo** reverses one operation, including tightening a screw or resoldering a lead. **Reassemble all** resets the bench.
5. Use **Pause** and **Continue** to interrupt and resume a tool in either direction. **Return to player** restores the stopped player with its previous tape position, accessories and sound settings. Choose **Resume teardown** in the same tab to continue. **Reloading starts a fresh teardown.**

The bench illustrates one possible assembly order. In the main-board lift the board passes through the battery lip, both volume strips cross the raised bracket and some wires pass through other parts. Thread pitches, support posts, wire bends and solder flow are estimates. The simulation omits tool forces, heat damage and some flexible-lead collisions. Use it for study only.

</details>

<details>
<summary><b>Camera, keyboard and appearance</b></summary>

Choose **Assembled**, **Opened up**, **Exploded** or **All parts** above the player. **Explore** offers a guided tour and closer looks. The corner button hides the controls. Press Escape or the × to bring them back.

In **Orbit**, drag to rotate and tap to operate the player. Choose **Pan**, Shift-drag, right-drag or use two fingers to move the view. Scroll or pinch over a detail to zoom. **Fit** frames the current view without interrupting playback.

| With the model in focus | Action |
|---|---|
| Arrow keys, + and − | Rotate and zoom |
| Home, F | Fit the view or frame a selected part |
| Space | Pause or resume motion, or operate the selected tool on the bench |
| 0 | Reset the player. Cmd+0 and Ctrl+0 still control browser zoom. |
| Cmd+Z or Ctrl+Z | Undo on the bench |
| Escape | Back out one step |

Use the sun or moon beside **Explore** to switch themes. **About → Version → Theme → System** follows your device. Lighting, materials, camera, selection and playback stay unchanged. **Reset everything** keeps appearance and sound choices. Without browser storage, theme, label and motion-mark choices last until you reload.

</details>

<details>
<summary><b>Find a part</b></summary>

Open **Parts** and select an object or search by name, ID, Sony reference or part number. Try `8-835-008-11` for the motor. **Assemblies → Motor and headphone wiring** shows the two motor bands in amber, mixed or dark finishes. Under **Cut and filter** you can select a subsystem, switch projection or move a section plane.

**Full parts list** tracks **573 physical pieces in the inventory** and **360 Sony catalogue entries**. Filter by **Modelled**, **To make**, **Not in this unit** or **Not part of the player**. Select a row to see the mounting notes and available drawing references. The **Note** for each modelled row gives its mesh topology result and explains any failure. **Download the list (CSV)** saves the [full list](view/master-parts.csv). Variants and catalogue rows can give several lines for one piece.

Of the 573 pieces, 566 are modelled and seven screws remain to make. The bench illustrates possible positions for two of those screws, P-0565 and P-0566. The [ledger](edit/parts-ledger.csv) records the uncertainties.

In **Parts → Evidence view**, the colour describes individual dimensions. Filter for failing targets, unverified dimensions or mixed evidence. Select a part to see each basis and outcome separately from overall confirmation. **Clear filter** restores the current scope. Closing Parts removes the colours.

Use **Explore → Load tape** or drop an audio file on the stage. The browser plays it locally from the current tape time. It stays off the network, out of links and out of storage. Reloading forgets the file. A short recording leaves silence on the rest of the side. A longer one stops at the end of the side.

**Copy part details** includes the selected variant and the basis for its dimensions. **Copy part link** on a public site shares a link like [this one for the motor label](https://neovibes.github.io/TPS-L2/#part=MTR-051). Local copies offer **Copy part ID** to keep file paths private. Use **Collapse details** for more room on small screens. If 3D fails, the catalogue remains available with a **Reload viewer** control. Even if the model metadata is missing, the embedded full list and CSV still work.

</details>

## Good to know

This model is an estimate. It was worked out from photographs, videos, Sony’s service manual and the Compact Cassette standard, and no part has yet been checked against a real unit. Every part carries a confirmation level, from 1 (modelled, not checked) to 6 (measured on two units by two people); today all are at level 1.

Serial number 12345 was chosen completely arbitrarily for this model and is not taken from any real unit.

This is an unofficial project. Sony has no affiliation with it and has not endorsed it.

<details>
<summary><b>Evidence and limits</b></summary>

A part's level is the lowest level among the features that define it. Dimensions in the parts list describe the assembled model at rest.

| Level | Meaning |
|---|---|
| 0 | Not modelled |
| 1 | Modelled estimate without independent assessment |
| 2 | Based on reference material such as standards, manufacturer specifications, photos or service manuals |
| 3 | Estimated from photographs using a defined measuring reference or system |
| 4 | Measured from a physical part without additional supporting evidence |
| 5 | Measured from a physical part with supporting evidence |
| 6 | Level 5 corroborated by at least two people using two different physical units |

The [target report](view/TARGETS.md) lists the definitions, tolerances and results. Of 133 targets, 102 pass, nine fall outside tolerance and 22 have no check. The model is unsuitable for fabrication.

The player simulates the controls even where physical parts intersect or are missing. These are the main assembly issues in the model.

- **Volume fixing.** The 2.20 mm hole through MB-001 now shares the axis of VOL-060. The two resistor strips, spacer, head and nut seat together in the model. On the bench, lift the board before undoing the nut and withdrawing the long screw. The thread form and clamping force have no physical validation.
- **STOP and EJECT.** The moving tongue, fixed guide, blade and rivet occupy distinct levels. The pivot, return force and latch remain provisional. The cassette contact test measures the overlapping blade and shell faces.
- **Board and socket mounts.** MB-012 and MB-013 fasten the board to the thrust bridge ear and the proposed support post. The DC socket retains two ear screws. JCK-34 and JCK-41 fasten separate feet on a stepped bracket. The hidden seats, threads and wire slack need physical confirmation.
- **Copper at the mounting hole.** A split common pad replaces the metal eyelet at the tone-side mounting hole. The nearby supply land is unchanged. [See the electrical checks and limits](edit/WIRING.md#board-mounting).

The main board still passes through the battery housing during removal. Both volume strips intersect the thrust bridge along the way. The jack wires move aside during service, but their physical slack and some contacts remain unresolved. The service sequence illustrates the assembly. It cannot establish a safe repair procedure.

- The concealed tone opening is 3.3 mm long in the case. Photos suggest about 24 mm. This opening is separate from the outer rail notch.
- Two metal switch prongs remain unmodelled. The switch still works in the simulation.
- Both motor mounting screws and their access openings are missing. The battery-end slot and headphone-end sleeve on the side rail need further study.
- A small hole near the battery end of the main board has copper across it. Its position is uncertain. Each volume grip overlaps its carrier by 0.25 mm at the attachment. The fit is unverified.

- The 130° opening is an estimate from video of one player. Other covers were seen at smaller angles. The sequence used to lift the cells illustrates a path through the model.
- The front measures 85.5 mm, read 3 mm behind its flat face. That fits the 85 mm someone measured on a real player, not the approx. 88 mm in Sony's manual. The depth-to-width ratio and the window's left margin miss their targets. Two photos suggest the real case is about 1.2 mm thinner than the model's 29.7 mm.
- The flywheel face sits 1.44 mm behind the pin flange against a target of 3.34 ± 0.50 mm. Moving it alone would foul the washer and belt stack. The belts follow fitted paths with small running gaps. The viewer fits the second belt and its grooves to the estimated cam speed. This adjustment applies only in the viewer.
- The lock plate and its spring stay at rest. FF and REW travel 4.2 mm and PLAY 3.7 mm, read from photos. The shut-off piece misses the release lever by about 0.12 mm in the tripped pose. The nearest-vertex check reports a larger gap of 0.9787 mm. The animation still releases PLAY. Spring seats, lever clearances, motor run-up, flywheel coast, winding slip and release timing are estimates. The animation does not calculate torque, friction, tape tension or component wear.
- The servo board stands about 1.4 mm too close to the cassette. The FF and REW levers, their retainer and their springs sit up to 1.4 mm too close with it.
- In PLAY the pinch roller, the winding pulley and the head carriage move in step. On a real player each covers its own part of the stroke. In FF and REW the block under the levers also starts at once instead of waiting for its ramp.
- With the detailed cassette in PLAY, the pinch roller overlaps the edge of its window in the shell by about 2 mm. The head and the pinch lever overlap the shell by up to 0.4 mm.
- Heights of the reel caps, the locating pins and the cassette hooks are uncertain by 1 to 2 mm. Sony's small FWD photo and newer photos disagree about the winding gear and pulley in PLAY by about 1 mm. Those targets stay failed until a better view settles them.
- The model omits two prongs beside the power switch, a wire clip seen on one player’s FF and REW retainer, and the strap window, extra screw holes and seam under the ribbed plate. The tone cap's place comes from one low-resolution photo.
- The arm that stops the lid at 58.5° is read from photos of three players, whose lids stand open at 57 to 60°. Its spring's force, the slot's length and the inside of its box are estimates.
- 555 of 566 parts pass the topology check across the exterior and cassette options. With vertices welded within each object at 0.001 mm, RES-203 has two bodies touching at one point, BAY-030 has a zero-volume flap, and EXT-010 and WIR-MIC-01 have pinched vertices. Seven other parts contain 34 triangles whose corners lie on a straight line. See the expected and observed shell counts in [master-parts.csv](view/master-parts.csv).
- A separate surface inspection flagged 64 parts for possible crossings. Some may only touch. A passing topology result cannot rule out self-intersection, missing hardware or fit problems.
- Several reel-panel and capstan-sleeve screws differ in length from Sony's list. Sony's manual does not list the battery catch. Some clips, washers and bay supports are uncertain.
- [Wiring checks](edit/WIRING.md) compare modelled contacts with Sony's New revision schematic using a 0.002 mm allowance. The copper artwork, three insulated links, harness routes, DC contact actuator and feedback phase remain approximate. The checks cannot establish analogue performance, charging behaviour or physical continuity.
- The position and size of the rear STEREO lettering are estimates. Early has a flat white outline. Intermediate and Later have blue relief. The dark Early key legends still sit on moulded letters where the real surface is flat. The door comes in two pressings, STEREO and SONY with WALKMAN. Their letters are placed from photographs, and stand out by an estimated 0.2 mm. The black plate inside the door is read from photographs to 1 or 2 mm. The accessory dimensions, plug locations and cords are estimates. The unplugged headphone coil and adapter wraps bend tighter than three cord widths.

</details>

## Roadmap

In [Take apart](https://neovibes.github.io/TPS-L2/#demo=bench), the main board clips the battery housing as it comes out. **How does it clear the housing and wires on a real player?** That’s the first question for the next release.

There are no fixed dates. New evidence can change the order.

| Planned version | Goal |
|---|---|
| 0.3.7.5 | Fix known faults, starting with board removal and wire clearance. |
| 0.3.8 | Correct the drive, including gear tooth counts, belt grooves and flywheel position. |
| 0.3.9 | Correct the fit and motion of the cassette and battery bays, case, controls, linkages and wiring. |
| 0.4.0–0.4.4 | Model every part as a CAD solid, fit the seven missing screws and check the complete STEP assembly and parts list. |
| 0.5.0 | Give the case and mechanism realistic materials, finishes and lighting. |
| 0.6.0 | Improve the music player and accessories. |
| 0.7.0–0.7.2 | Simulate the electrical system, from motor load to battery discharge, and show where power flows. |
| 0.8.0 | Check every part against the evidence and mark what remains an estimate. |
| 0.9.0 | Fix bugs, improve speed on phones and across browsers, and polish the guides. |
| **1.0.0** | **Complete the TPS-L2 digital twin** after independent review. |

**Further ahead** are the WM-3 (1.1) and, if enough evidence turns up, the WM-3EX (1.2). The longer-term goal for 2.0 is to simulate magnetic tape and the behaviour of the chips.

## Take part

[Browse existing issues](https://github.com/NeoVibes/TPS-L2/issues) or [open an issue](https://github.com/NeoVibes/TPS-L2/issues/new/choose). One topic per issue makes it easier to follow up. Rough notes are welcome.

- **[Send a measurement](https://github.com/NeoVibes/TPS-L2/issues/new?template=confirmation.yml).** Give the part ID, exterior version, endpoints, reading, units and instrument. In the viewer, select a part and choose **Confirm a feature** to fill in its ID.
- **[Report a missing or incorrect part](https://github.com/NeoVibes/TPS-L2/issues/new?template=part.yml).** Explain what looks wrong and how you know. A photo, a manual page or a link is enough. You can also choose **Report a correction** in the viewer.
- **[Report a viewer bug][viewer-bug].** Try the player in Firefox, on a phone, or on Windows or Linux. Include the browser, device and steps that led to the problem.
- **[Offer to help][contribute].** Open an issue before starting a large change so others can coordinate. You could rebuild one faceted STEP part, improve the lighting, check a dimension from several photos or point out a mechanism that couldn’t work. If you edit a part, share a link to your copy and the evidence behind it.

[viewer-bug]: https://github.com/NeoVibes/TPS-L2/issues/new?title=%5BViewer%5D+&body=Device+and+browser%0A%0APlayer+version+and+how+I+opened+it%0A%0ASteps+to+repeat%0A%0AWhat+I+expected%0A%0AWhat+happened
[contribute]: https://github.com/NeoVibes/TPS-L2/issues/new?title=%5BContribution%5D+&body=I+would+like+to+work+on%0A%0AEvidence+or+examples

**Issues are public.** Hide serial numbers, remove names, addresses and location data from photos, and check filenames and links for personal details. The maintainer reviews submissions before changing the model or a part’s confirmation level.

### If you have a TPS-L2

You can help without opening it. Measure the width and depth of the closed case with calipers and show which edges you used. Sony’s manual gives about 88 mm for the width, while one person measured 85 mm. Taking measurements 6 and 7 below on the same player would help explain the difference.

If your player is already open for repair, a video of the main board coming out or a photo of the screws around the control panel, motor board or volume control would be especially useful. **Please don’t take a working player apart just for this.**

### Priority measurements

1. Cassette liner to battery pull ribbon with cells seated.
2. Motor bracket foot to the folded chassis edge.
3. Locating pin flange to flywheel front face.
4. Capstan tip travel between its two axial stops.
5. FF/REW gear A shaft centre to supply gear B shaft centre in REW.
6. Left case edge to the flat front’s right edge.
7. Same left edge to the raised control side, excluding buttons.
8. Closed cassette door to rear case, excluding controls.

Please send flat scans with marked endpoints and an in-plane ruler. Include instrument accuracy if known.

You can also share the player with credit and the [licence notices](LICENSES.md).

## Licences

The project uses the [MIT licence](LICENSE) for its model, recording and code. See [LICENSES.md](LICENSES.md) or **About → Licences and credits** in either viewer for third-party notices and lettering details.
