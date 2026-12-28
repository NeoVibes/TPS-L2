# Releasing your own version

The ZIP tool packages the existing `view/` folder. The standalone builder embeds that same viewer in a separate HTML file. Neither command uploads anything. For a website, serve the contents of `view/` with `LICENSE` and `LICENSES.md`. Keep the built files and their sources together in version control.

## Before you share

Test the mesh checker with known good and deliberately broken objects from the kit root. Run `blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python publish/test_solids.py`. Review the topology failures and counts in [the parts list](../view/master-parts.csv) separately from the software test results.

For a separate surface inspection after a full build, run `blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python publish/inspect_surfaces.py -- ../surfaces.csv`. Choose a new CSV path outside the kit. The tool compares triangles without shared vertices inside each native mesh in the saved pose. The last column separately counts pairs of triangles that use the same three vertices in reverse order after welding at 0.001 mm and triangulating. These can arise when neighboring polygons share a diagonal in the triangulation. The tool omits printed surfaces and the generated cassette. Its depth estimates help rank possible crossings, including grazes. It cannot rule out intersections between objects or validate clearance through motion.

1. Follow the [build guide](../rebuild/REBUILDING.md) for the pinned tools and locked packages. Use `npm run build` in `rebuild/` after native edits. Use `npm run build:viewer` for viewer, licence or list-only changes. Inspect every changed fingerprint against the intended edit and a supporting comparison before running `npm run accept`. Normal tests never update the reference files. The accepted model record covers part content, target definitions and outcomes, and assessment levels. Release checks are separate.
2. Check the Blender layout, embedded file paths, custom properties and image names for private information. Keep a reviewed native file unchanged if it is already clean. To reset a layout that remembers private folders, run the following from the kit root on a working copy.

   ```sh
   HOME=/tmp/portable-tape-player blender --background --factory-startup --disable-autoexec --python-exit-code 2 --python publish/clean_blender_file.py
   ```

   Inspect the result and run a full build after changing the native file. `npm test` warns about home or temporary profile paths. Only the neutral folder above and its macOS `/private/tmp/` spelling are exempt.
3. Set the version in `rebuild/config/release.json`, `rebuild/package.json` and `rebuild/package-lock.json`. Refresh the README's pictures in `publish/github/` and `rebuild/viewer/social-preview.png` with `node publish/walkthrough/picture.mjs` when appearance changes. Run `npm run build:viewer` after updating the preview source. Check `README.md` and the external release notes for accuracy.
4. In `rebuild/`, run `npm run check`, `npm run test:fast` and `npm run test:release`. Require zero failures and zero skips. The release suite needs current native working files. From the kit root, run `node publish/walkthrough/run.mjs` for Chrome on disk and HTTP. Check real Safari from disk and HTTP for startup, views, drawers, Actions, transport, audio and full screen. Record unavailable checks as incomplete. Keep logs, screenshots and test evidence in `rebuild/build/` or outside the kit.

   Check System, Light and Dark during loading and after startup, including delayed or failed geometry, live device preference changes, blocked storage and Reset. Verify that switching themes preserves the current selection, camera, transport, tape position and audio, including a pending STOP/EJECT stroke. Check text, controls, keyboard focus, canvas labels and selection highlights at desktop and narrow widths. Use an explicit theme for comparison pictures.
5. From the kit root, build the offline file in an existing folder outside the kit and scan it.

   ```sh
   node publish/build_offline_player.mjs ../TPS-L2.html
   node publish/scan-secrets.mjs ../TPS-L2.html
   node publish/walkthrough/run.mjs --offline=../TPS-L2.html
   ```

   Open the isolated file in a fresh browser profile with networking disabled. Verify audio, the drive and tape close-ups, the four Parts filters, CSV download, and a full teardown. Check a paused operation, undo, same-tab resumption and a fresh teardown on reload. Compare the entire viewer and the standalone HTML byte for byte with a clean build from a second copy of the editable sources, including a fresh native export. Repeat affected checks after any correction.
6. Package the tested kit without rebuilding it.

   ```sh
   node publish/release.mjs
   ```

   The release tool rejects broken rules, stale output, unreviewed model changes and privacy findings. It extracts the ZIP in a temporary folder, compares its full inventory and hashes with the candidate, then writes the ZIP, ZIP checksum, per-file SHA256SUMS and file list beside the kit. To change the destination, pass an external folder as the first argument. An optional second argument names the previous file list for comparison.

Keep the standalone file, its checksum and release notes alongside the ZIP. The ZIP includes the kit sources and the offline builder. Generated working files, installed dependencies, hidden files, backups and archives stay out. Keep all private records and research outside the kit.

## Taking contributions

The README lists three ways to take part. For the second and third:

- **Issue forms.** Copy the two forms in `publish/github/` to `.github/ISSUE_TEMPLATE/` in your repository, and `gitignore.txt` to `.gitignore`. Put the repository's address in `repository` in `rebuild/config/release.json` and run `npm run build:viewer`; the viewer's buttons then open the forms. Left empty, they offer text to copy.
- **A measurement.** `edit/EDITING.md` says how to accept one. When a photo arrives as a link, write one line in the issue saying what it showed, because links die.
- **An edited copy.** Open the linked file with scripts off, Append the changed part into your model, give its mesh to your own part, delete the appended object and rebuild. `npm test` must list only that part as changed.

## Your identity

If you publish with git, use a public name and a no-reply address: every commit carries both. Publishing needs no git if the repository holds only the README, the picture and the forms, with the ZIP attached to a Release.

Before every push, run `node publish/scan-secrets.mjs --git-new` in the repository: it checks the commits GitHub does not have yet, their author addresses and every file in them (`--git` checks the whole history). On GitHub, turn on secret scanning with push protection for the repository, and in your account's e-mail settings keep your address private and block pushes that would expose it. A key that was ever pushed counts as public: revoke it, then remove it.

## Checking that the kit still works

Validate the candidate before packaging. Use disposable copies for rebuild and edit experiments.

- Run the [saved transport test](../rebuild/REBUILDING.md#verify-the-saved-replay) after the final full build. Saving the file again or changing inputs can invalidate the actions. Regenerate the actions and their receipt together using the [editing guide](../edit/EDITING.md#rebuild-the-actions-after-an-edit).

- double-click the candidate's `view/index.html` in Chrome and Safari
- run the Chrome walkthrough against the folder viewer from disk and a hosted subfolder. Software rendering can take much longer than local hardware acceleration.

  ```sh
  node publish/walkthrough/run.mjs
  ```

  The walkthrough checks loading, layout, navigation, controls, sound, parts, the service bench, the three exterior versions, both themes and graphics fallback. It exercises the cassette and batteries on the model and through Actions. The hosted checks also simulate missing and delayed files.

  Install the packages with `npm ci` in `rebuild/` and set `CHROME_BIN` if Chrome is in an unusual location. The command above runs both modes. To reproduce one CI job, add `--file` for disk or `--hosted` for the local server, and `--part=N` for one of the seven parts listed in `walkthrough/parts.mjs`. Use `--only=sound,parts` to focus on specific checks.

  Each run replaces `rebuild/build/walkthrough/summary.json`. During a run, `running` names the current check and `results` lists finished checks. For a release, require both `complete` and `passed` to be true on each unfiltered run, or on all seven parts of a mode. Save each summary before starting the next mode in the same folder.
- in `rebuild/`: `npm ci`, `npm run build`, `npm test`
- `node rebuild/tools/compare.mjs "../Previous kit" . --report ../comparison.json` compares the two viewers and writes a private report. Full-resolution and native motion comparisons require working files in both copies. Check for a truncated difference list.
- try real edits on throwaway copies:

  ```sh
  node publish/acceptance-copy.mjs "../Scenario B"      # then, inside the copy:
  blender --background --factory-startup --disable-autoexec --python-exit-code 2 --python publish/acceptance_edit.py -- B
  cd rebuild && npm run build && node ../publish/verify_edit.mjs "/path/to/the unzipped kit" B
  ```

  `B` reshapes a screw; `D` changes a speed and a travel; `C1-missing`, `C1-create`, `C1-attach`, `C1-rename`, `C1-remove` (in order, in one copy) add, extend, rename and remove a part; `C2-duplicate` must fail and `C2-roles` must change nothing.
- `node publish/verify_build_rules.mjs "../Rules scratch"` proves the build's rules and the release tool on a throwaway copy, without Blender.
- `node publish/walkthrough/picture.mjs` remakes the README's five pictures and the sharing image.
- `publish/test_wires.py` (run inside Blender) moves a board and checks that its wires follow and come back.
- `publish/test_authoring.py` (run inside Blender) checks the editing helpers; `publish/rig_probe.py` records where every object sits in each control state.

## A live copy on the web

`view/` is a complete static site and works from any web host or subfolder. Serve `LICENSE` and `LICENSES.md` alongside it. Copy `publish/github/validate.yml` and `publish/github/pages.yml` to `.github/workflows/` in your repository.

The validation workflow checks integrity, freshness and fast tests on macOS, Linux and Windows. Ordinary pull requests also run one Chrome visit from disk. It checks startup, tape path replay, transport and reset. Reproduce it with `node publish/walkthrough/run.mjs --file --only=quickVisit` and look for the report in `quick-visit-results`.

Pushes to `main` and `release/**`, and pull requests with a release branch on either side, run all 14 Chromium jobs. Review the seven disk reports and seven hosted reports. Their names run from `chromium-disk-1-results` through `chromium-hosted-7-results`. The job limit is 30 minutes. If a job takes longer than about 25 minutes with software WebGL, move a check to a shorter part in `walkthrough/parts.mjs`. Assign each check explicitly to one part. If the job stops before uploading a report, look for the last `start` line in its log.

The manually triggered Pages workflow validates the committed files and includes both license notices without rebuilding. Native release checks run where the supported Blender executable and the checked-in `.blend` source are available. The build recreates working files locally and excludes them from the release.

Release checks include D1–D7 regression coverage, integrity and freshness, software and native suites without skips, the browser and appearance checks above, byte comparison and ZIP verification. The dark-mode requirements are recorded in `FOLLOW_UPS.md`. Further publication automation and new collision calibration remain separate tracks.

Do not publish Chrome network logs, build logs or anything from your home folder.
