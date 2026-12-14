// The guided tour: a timeline of steps, each with a view, a transport mode and a caption.
// It owns where the tour is. Showing a step is done through the views and camera controllers.
import {TOUR_SECONDS, tourLocation, tourMotion} from "./tour-timeline.mjs";


export function createTour({ $, state, parts, getTransmission, steps, views, cam, invalidate }) {
  let rotating;
  let position = 0;   // seconds from the start of the tour

  /** Ends the tour and leaves everything else as it is; the player answers the pointer again. */
  function clear() {
    state.tour = -1;
    if (state.uiMode === "tour") document.body.dataset.mode = state.uiMode = "operate";
    $("tourProgress").textContent = "";
    $("tourPause").hidden = true;
  }

  /** Jumps to a time in the tour: shows that step and puts every turning part where it would be by then. */
  function seek(seconds) {
    const location2 = tourLocation(seconds);
    position = Math.min(TOUR_SECONDS, Math.max(0, seconds));
    if (state.tour !== location2.index) step(location2.index, true);
    rotating ??= parts.filter(p => Object.keys(p.spin).length);
    const motion = tourMotion(position, steps, state, rotating, getTransmission());
    state.tapePosition = motion.tapePosition;
    state.driveSpeed = motion.driveSpeed;
    state.playbackScale = motion.playbackScale;
    state.stroke = motion.stroke;
    state.detectorPull = motion.detectorPull;
    $("tourSeek").value = position;
    $("tourClock").textContent = Math.floor(position) + " / " + TOUR_SECONDS + " s";
    if (location2.ended && !state.paused) {
      state.paused = true;
      views.sync();
    }
    invalidate();
  }
  function step(i, fromSeek = false) {
    if (i >= steps.length) {
      seek(TOUR_SECONDS);
      return;
    }
    const wasPaused = state.paused;
    state.tour = i;
    if (!fromSeek) position = steps.slice(0, i).reduce((sum, s) => sum + s.duration, 0);
    const now = steps[i];
    state.door = now.door || false;
    state.media = now.media || "loaded";
    state.paused = fromSeek ? wasPaused : false;
    state.mode = now.mode;
    state.subsystem = "all";
    $("subsystem").value = "all";
    views.setView(now.view, true);
    views.focusCategory(now.cat, true);
    state.view = now.view;
    state.explode = now.view === "catalog" ? 1 : 0;
    state.radial = now.view === "exploded" ? 1 : 0;
    state.section = now.section || "off";
    state.sectionOffset = 0;
    $("section").value = state.section;
    $("sectionOffset").value = 0;
    $("sectionValue").textContent = "0 mm";
    views.applySection();
    cam.preset(now.view);
    if (now.cat !== "all") views.focusCategory(now.cat, true);
    views.sync();
    $("storyTitle").textContent = now.title;
    $("storyText").textContent = now.text;
    $("tourProgress").textContent = i + 1 + " / " + steps.length;
  }

  return { clear, seek, steps, rewind: () => { position = 0; }, get position() { return position; } };
}
