# Rebuilding the viewer

The kit supports Blender 5.2 or newer and Node 24 or newer. For reproducible release builds use **Blender 5.2.1**, **Node 26.15.0** and the supplied `package-lock.json`. Open a terminal in this folder (`rebuild/`). On an 8 GB Mac, run `export PTP_BLENDER_SERIAL=1` first to keep the native export to one Blender process at a time.

```sh
npm ci            # install the locked build and test dependencies
npm run build     # export the native assembly and rebuild view/
npm test          # checks the result and lists what changed
```

Then open [the folder viewer](../view/index.html). The first install requires internet access unless the locked packages are cached. With a complete cache you can use `npm ci --offline`.

## Build the standalone HTML

After any full or viewer-only build, check the result in `rebuild/` and return to the kit root before running the standalone builder.

```sh
npm run check
cd ..
node publish/build_offline_player.mjs ../TPS-L2.html
```

Choose a destination ending in `.html` in an existing folder outside the kit. The command reads the built viewer, checks the package hashes and embeds the geometry, music, licences and scripts in one file. Open that file by itself in a fresh browser profile with networking disabled. Try playback, the inspection views, the parts CSV and the service bench. Run the builder again whenever you change the viewer.

## Other commands in `rebuild/`

- `npm run build:viewer` rebuilds the page and the lists beside it in a few seconds, without Blender. Use it after changing files in `viewer/`, `../LICENSES.md`, the wording in `config/release.json`, or one of the five editable lists. A changed `.blend`, recording, model configuration, ID registry or native export script requires `npm run build`.
- `npm run accept` records the current build as the accepted state, once you have checked that the listed changes are what you meant. It also ties new assessments to the model.
- `npm test -- name` runs only the tests whose file name contains `name`.
- `npm run test:fast -- transport_continuity` checks all six switches between Play, fast forward and rewind in See transport. It turns the camera through 360° at each switch and compares belt travel, tape position and both reel assemblies on every frame. It covers both cassettes at 0.05×, 1× and 2×, including release of Cue and Review.
- `npm run test:fast` runs all behavioral and build-tool checks without Blender; any skip fails.
- `npm run test:release` runs every suite and rejects skips. It needs current Blender working files.
- `npm run check` verifies committed output integrity and source freshness without rebuilding.

Each supplied test filter must match a discovered test and run at least one test. Filters combine with OR; overlapping tests run once. A typo or an entirely skipped filter fails even when another filter passes. The summary names skipped tests and their prerequisites.

An explicit `BLENDER_BIN` is authoritative: an invalid or outdated executable fails without fallback. Automatic discovery checks `PATH`, then the usual install folders, continuing past broken or outdated candidates. A newer Blender version triggers a note and can produce different output.

## What a build does

1. Blender tries the exterior-version choice at every setting, then exports every part, measures it, packs the geometry, generates the cassette, samples the motion and takes the measurements the targets are checked against. These working files go to `build/`, which is scratch: delete it whenever you like.
2. The data files are written to a staging folder and read back the way a browser would read them. From them and the lists in `../edit/`, the build works out the target checks and confirmation levels and writes `master-parts.csv`, `TARGETS.md` and `assessment-results.json`, then the page.
3. Only then is `view/` replaced, together with `view/build-record.json`. The build moves the old output to a unique sibling backup, promotes the staged output, then deletes the backup. A failed promotion attempts rollback. Failed cleanup after promotion succeeds with a warning naming the leftover backup; the new output is already committed. Failed rollback reports the paths to preserve.

Integrity and freshness are separate. Viewer-only reuse verifies the geometry inventory, lengths and SHA-256 hashes against its existing record, then verifies the staged copy against that same record. It carries those geometry entries forward. Editing viewer source or any of the five editable lists (`edit/service-manual-parts.csv`, `edit/targets.json`, `edit/assessments.json`, `edit/parts-ledger.csv`, `edit/terminal-ports.json`) is expected and permits rebuilding. Model or export-input changes require a full build. Inputs are captured before work and checked again before promotion; changing them during a build fails.

The input guard compares hashes before and after work; it is not an immutable source snapshot and cannot detect an edit restored to identical bytes between checks. Keep sources stable during a build. Git checkouts use LF line endings on every supported contributor platform so source fingerprints remain comparable.

Commit regenerated `view/`, including its record, with source changes before merge. Intermediate development output may be stale. The merge and publication checks reject stale or altered committed output and never rebuild it automatically.

Builds hold one `.ptp-build.lock` directory and use unique hidden staging/backup directories beside the destination. Contention reports the PID, process identity and whether the owner is alive, stale or indeterminate. No lock is taken over automatically. Stop builders, confirm their Blender children have exited, preserve useful output/backups, remove only the named lock directory, then retry. Never remove an active lock.

An external Node supervisor holds the Blender child lifetime to a pipe from the builder. EOF (including a killed builder) terminates Blender with bounded escalation and waits for its exit. SIGKILL can leave the lock and partial staging files. This does not protect against killing the supervisor too, power loss or a filesystem that cannot honor local rename semantics.

After normal lock acquisition, recognized abandoned stages/backups can be deleted only when the live output verifies. Missing or invalid live output with leftovers stops for manual inspection; recovery never deletes the only valid copy. `git restore view/` is an optional manual recovery from committed output; the build never runs it. There is a brief interval between renames when the live path is absent; this is not continuous-read or power-loss durability.

## Reproduce a build

Extract a fresh copy of the editable kit. Use the same operating system, CPU architecture, Blender and Node versions for both builds. Keep at least 10 GB free. On an 8 GB Mac, run one Blender process at a time, close idle viewers and check swap with `sysctl vm.swapusage`.

Install the locked packages and run `npm run build` in the fresh copy's `rebuild/` folder. Repeat the standalone command with a different output path. Compare the complete `view/` file list and every file byte for byte, including `build-record.json`. Compare both standalone files the same way. For example, from the parent folder on macOS or Linux, use `diff -qr first/view second/view` and `cmp first.html second.html` with your own folder and file names.

## What the tests mean

- **Rules** hold for any valid kit: every part has a registered ID, the files in `view/` match the build record, the lists in `../edit/` are sound.
- **Tests** check the viewer's own logic.
- **Reference tests** (`tests/reference/`) hold numbers of the shipped model. They step aside once you have changed the model.
- **Changed since the accepted state** is a report, not a failure: each changed part and what changed, each target redefined or with a new outcome, each change of level.

A fresh download has no `build/` folder. Geometry tests report that prerequisite, while the entire fast suite still runs. Suite membership and prerequisites are explicit in `tests/suites.mjs`.

Contributor targets are macOS, Linux and Windows. Local validation has been performed on macOS; Linux and Windows CI coverage is configured but has not been validated locally. The Windows job includes open-file rename denial, where an editor or browser can keep a file handle open and cause rollback.

## Where things are

| Folder | Holds |
|---|---|
| `viewer/` | The viewer's source. `app.js` wires the page's buttons; `app-core.mjs` holds the scene and creates the controllers (`app-camera.mjs`, `app-views.mjs` and so on), each given what it uses. `page.html.in` and `page.css` are the source template and styles. Opening `page.html` takes you to the built player in `view/index.html`. |
| `tools/` | The build. `build.mjs` runs it; the `.py` files run inside Blender. `targets.mjs` holds the target checks, `confirmation.mjs` the levels and the lists. |
| `config/` | Viewer settings, the list of issued part IDs, the release wording. |
| `tests/` | The tests. |
| `accepted.json` | The accepted state: one line per part, each target's definition and outcome, and any level above 1. |

The detailed cassette is generated by `tools/export_cassette.py` from the `cassette` section of `config/model.json`, not from the Blender file.

## If something goes wrong

- **Blender not found:** install it or set `BLENDER_BIN`.
- **"Out of date":** the message names the changed files and the command to run.
- **A part has no ID, or two share one:** see "Part IDs" in `../edit/EDITING.md`.
- **The page says a geometry file is missing:** keep `index.html` and `geometry/` together.
- **No 3D view:** the browser has no WebGL2. Search and part information still work.

## Record mechanical motion

After building the viewer, run `node tools/motion-export.mjs ../../transport.ndjson` from this folder. Use a new output file. Append one or more run names to select a subset. The default includes `play`, `ff`, `rew`, `cue`, `review`, `ff_to_rew`, `stop`, `side_end`, `wind_end`, `power_lost`, `original` and `detailed`.

Each run begins with a JSON header naming the owners, joint frames and rotating children. The first sample includes all owners. Apply each subsequent `changes` entry as a replacement for that owner's previous sample. A command can have two samples at the same time. Keep both for event order. The clock is wall time in seconds at 60 steps per second. Events during a step appear at its end.

Positions are millimetres in viewer axes. Owner transforms are relative to the assembled player. The quaternion already includes the displayed rotation. Use the continuous `angle` in radians to recover turns between samples. The separate `drive` angle precedes tooth indexing. Each moving child has a stable key under its owner and a column-major local matrix. The wire rotates about the fixed post and its weight extends the spring. The cassette runs include the physical lift and seating, holding the media clear of the shafts during the lateral display movement. The recording leaves out the camera, drag and resting layout.

## Verify the saved replay

For playback alone, use the [Blender console instructions](../edit/EDITING.md#play-the-transport-in-blender). To check the complete bake, use the tested tool versions, run a full build and generate a fresh recording of all twelve runs. From the kit root, after creating `../transport.ndjson` as described above, run

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 1 \
  --python publish/verify_replay.py -- ../transport.ndjson
```

The test opens the saved model without scripts. It checks the input hashes, eight actions, independent child motion, unwrapped turns, spring deformation and switch timing. It samples evaluated poses at events, neighbouring frames and intermediate times. The limits are 0.004 mm for position or deformation, 0.0002 radians for rotation and 0.00002 for scale or weight. The test also rejects a changed solver, a stale recording and a frozen disc. It does not save the model.

The recording is tied to this kit's sources and packed geometry. After changes, follow [Rebuild the actions](../edit/EDITING.md#rebuild-the-actions-after-an-edit). Use the recording from the second build for the saved file check.

Two additional checks run from the kit root. The first tests changed frames and invalid receipts with small synthetic inputs. The second rebakes the complete recording in memory. It compares the key values, interpolation, slot order and playback recipe, checks that the authoring action survives and leaves the saved file untouched.

```sh
python3 publish/test_replay_receipt.py
blender --background --factory-startup --disable-autoexec --python-exit-code 1 \
  --python publish/test_rebake.py -- ../transport.ndjson
```
