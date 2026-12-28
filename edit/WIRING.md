# Wiring

This electrical revision follows Sony's New board mounting on printed pages 15–16 and the schematic on pages 17–18. In the viewer, **Parts → Assemblies → Playback wiring** shows the head cable, switches, microphone and both headphone sockets. In Blender, search for a part ID below. The 42 rows of the [wiring map](wiring-map.csv) record endpoints and centreline lengths at STOP in Blender world millimetres. `node tools/wiring-map.mjs` writes the map from the built model and [terminal-ports.json](terminal-ports.json), which gives every wire end a permanent name such as `WIR-PWR-08@SB-001`. [Moving a board](EDITING.md#move-a-board-or-a-part-with-wires) explains how the wires follow. The map includes two insulated links on the main board and one on the servo board. These dimensions describe the model.

| Parts | What they are |
|---|---|
| WIR-PB-01, WIR-PB-02 | Shielded stereo cables: head to the jack board (red sleeves; bends as the head enters PLAY), jack board to the main preamps (blue sleeves). |
| WIR-MIC-01…04 | Microphone leads to the jack board; the orange lead brings its bias from the main board. |
| WIR-OUT-01…03 | Headphone feeds (white left, blue right) and the black sleeve return to main common. |
| WIR-MTR-01…04, WIR-611/612 | Red positive brush feed, black return through Q603, two speed winding leads with unassigned phase, and both L601 winding paths. |
| WIR-PWR-01…09, CAP-901 | DC input, switched battery feed, charge contact, returns, cell link; C901 across the DC jack. |
| WIR-IN-01/02, WIR-TNE-01…04, WIR-AF-01 | Main-board links: the preamp inputs, S301's two tone poles, the right volume input. |
| WIR-901/902 | D901 anode through R609 and separate blue cathode link to common. |
| MB-001, SB-001 | Two insulated main-board links for ripple filtering and the right amplifier input, plus one link between the servo supply sections. |
| RET-101…103, RET-105, RET-106 | Harness dressing: filament tape, foam pad, carrier strap, retaining tab and two motor bands with selectable amber and dark finishes. |

**Switches.** S901 is open in STOP and closed in PLAY, FF and REW. S301 joins brown–violet and blue–white in LOW and opens both in HIGH. S801's bridges join 011/012 and 014/015 at rest, 012/013 and 015/016 pressed. The DC jack's battery contact opens with the shape key **Plug opens battery contact** on `CNJ901 • normally closed spring contact` (JCK-36).

## What the checks cover

After a build, run `npm test -- wiring` in `rebuild/`. The [pin map](../rebuild/tests/reference/electrical-nets.json) uses the model's numbered lands. Both the full export and packed viewer are checked at 0.002 mm contact tolerance.

- The terminal test checks that all 84 wire ends sit at their terminals, touch the named land and point out of the part, that the nets match the pin map, that the 27 bench joints sit on their solder, and that the map is up to date.
- The contact tests check 33 wire assemblies, cable shields and drains, 99 through-hole joints and six volume terminals. The network test compares 258 component connections and 349 distinct reference points, checking each lead at shared joints.
- The 192 combinations cover STOP, PLAY, FF and REW with both tone settings, HOT LINE released or pressed, the headphone plug out or in socket A or B, the adapter out or seated, and both cells present or absent. The checks also follow the two volume wipers through 17 positions each.
- On both J801 sockets, the tip is left, the ring is right and the sleeve is common. R801 and R803 carry the left channel. R802 and R804 carry the right. J801 terminals 1 and 6 meet the deep springs. Terminals 3 and 4 meet the middle springs. The microphone return connects to common.
- CNJ901 connects the positive barrel to the supply and the centre pin to battery negative. S901 switches the return. C901 spans the two jack contacts. With the plug out the normally closed leaf connects the battery. Run `npm test -- plug_fit` for the insertion and seating checks.

## Board mounting

MB-012 passes through the tab near the volume control. MB-013 passes through the split pad on the tone side into the proposed chassis post MEC-002. The common pad at C113 pin 2 clears the supply trace to pin 1 by about 0.435 mm in plan. The copper follows the embedded artwork convention used elsewhere on the board.

The circuit tests cover the electrical parts in their list. A separate check treated the fasteners as conducting. One case connected the board hardware together and the volume nut to its screw. No supply-to-common bridge appeared in 192 simulated circuit states with the hardware installed at STOP. This check cannot establish contact resistance, the condition of the solder mask, clamping pressure or insulation on a physical player.

The bends of WIR-PB-02 and WIR-PWR-06 clear the tab screw with the board installed. Both wires keep their assigned terminals. The straight service lift still crosses the harness. The jack end of WIR-PWR-06 moves separately when the socket comes out. Check the available slack and both ends before changing either route.

## Interpretation

The model uses the service adjustment with C602 link A closed, R610 link B open and the two playback level links open. Where the scan was unclear, copper was separated or bridged and insulated board links were designed to recover the schematic paths. The revised layout is one reconstruction. The DC contact profile, internal actuator, harness placement and component shapes still require physical evidence. The checks compare geometric continuity and isolation. The viewer uses the cell link or seated adapter, CNJ901, S901, servo, L601, Q603 and motor paths to decide whether the motor can run. It assumes a powered adapter and regulated running speed. These tests cannot measure resistance, bias, gain, motor speed or torque, validate a charging system, or certify a physical player.

## Motor wraps

Select **Parts → Assemblies → Motor and headphone wiring**. Use the wrap menu above the model to see two amber strips, an amber pulley end with a dark brush end, or two dark strips. In Blender select MTR-001 and set the **Motor wraps** custom property to 2, 1 or 0 respectively. This appearance choice is independent of the lettering variant.

The brush leads and headphone bundle follow the motor can. Changing the wraps leaves the electrical connections unchanged.

## Internal clearances

WIR-MTR-03 and WIR-MTR-04 pass clear of the PLAY bar and Lever (B) through the bar's 3.7 mm travel. A larger retaining strip follows the main board conductors and solder joints. The wire routes and the heights of their crossings remain estimates.
