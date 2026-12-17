// Holds, sliders, a loose cassette and loose cells own a pointer. Ordinary taps share the same pointer
// stream as OrbitControls, so even the lid can be a starting point for a turn.
export function installControlPointers({canvas,hitTest,describe,enabled,value,projectedAxis,activate,inspect,hint,setOrbitEnabled,panMode=()=>false,cassette,cells}) {
 let down = null;
 const suppressed = new Set(), orbitPointers = new Set();
 const stop = event => { event.preventDefault(); event.stopImmediatePropagation(); };
 const pan = event => panMode() || event.shiftKey || event.ctrlKey || event.metaKey;
 const cameraCursor = event => {
  canvas.style.cursor = pan(event) ? 'move' : orbitPointers.size ? 'grabbing' : 'grab';
  hint('');
 };
 function release({keepCapture = false, up} = {}) {
  const old = down;
  down = null;
  if (!old?.owned) return;
  if (old.control.hold) activate(old.hit.partId, 'release');
  setOrbitEnabled(true);
  if (!keepCapture && canvas.hasPointerCapture?.(old.id)) canvas.releasePointerCapture(old.id);
  if (old.cassette) {
   cameraCursor(up || {});
   if (up && enabled() && !pan(up)) old.cassette.release(up, old.moved);
   else old.cassette.cancel();
  } else hint('');
 }
 // A second pointer may land on a button outside the canvas. Browsers can
 // send a separate click even when both pointer events were cancelled.
 const interruptedClicks = new Set();
 function interruptCassette(event) {
  if (!down?.cassette || down.id === event.pointerId) return false;
  interruptedClicks.clear();
  for (const id of [down.id, event.pointerId]) {
   suppressed.add(id);
   interruptedClicks.add(id);
  }
  stop(event);
  release();
  return true;
 }
 canvas.ownerDocument?.addEventListener('pointerdown', event => {
  interruptedClicks.delete(event.pointerId); // New press, possibly a reused mouse ID.
  if (event.target !== canvas) interruptCassette(event);
 }, true);
 canvas.ownerDocument?.addEventListener('click', event => {
  if (interruptedClicks.delete(event.pointerId)) stop(event);
 }, true);
 function endSuppressed(event) {
  if (!suppressed.delete(event.pointerId)) return false;
  stop(event);
  if (canvas.hasPointerCapture?.(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  return true;
 }
 // A drag stays a drag even if the pointer comes back to the starting point.
 function trackTravel(event) {
  if (down.moved) return;
  const beyondTap = point => Math.hypot(point.clientX - down.x, point.clientY - down.y) > 5;
  down.moved = beyondTap(event) || Boolean(event.getCoalescedEvents?.().some(beyondTap));
 }
 canvas.addEventListener('pointerdown', event => {
  if (down?.id === event.pointerId) return;
  if (interruptCassette(event)) return;
  suppressed.delete(event.pointerId);
  if (down || orbitPointers.size || event.button !== 0 || pan(event)) {
   // Orbit never saw a captured hold/drag. Release that control exactly
   // once and consume the remainder of its pointer stream.
   if (down?.owned) suppressed.add(down.id);
   release({keepCapture:true});
   orbitPointers.add(event.pointerId);
   cameraCursor(event);
   return;
  }
  const hit = hitTest(event), control = hit && enabled() ? describe(hit.partId) : null;
  const loose = control?.cassette ? cassette : control?.cells ? cells : null;   // either carries a loose object
  const owned = Boolean(loose || control?.hold || control?.drag);
  down = {id:event.pointerId, x:event.clientX, y:event.clientY, hit, control, owned, moved:false, cassette:loose};
  if (!owned) {
   orbitPointers.add(event.pointerId);
   cameraCursor(event);
   return;
  }
  stop(event);
  setOrbitEnabled(false);
  canvas.setPointerCapture(event.pointerId);
  if (loose) {
   canvas.style.cursor = 'grabbing';
   hint('');
   loose.grab(hit, event);
   return;
  }
  if (control.hold) activate(hit.partId, 'press');
  if (control.drag) {
   down.initial = value(hit.partId);
   down.axis = projectedAxis(hit.partId);
  }
  hint(control.label + (control.cue ? ' · release to resume playback' : control.hold ? ' · release to stop' : ' · drag to adjust'));
 }, true);
 canvas.addEventListener('pointermove', event => {
  if (suppressed.has(event.pointerId)) { stop(event); return; }
  if (!down) {
   if (orbitPointers.size || event.pointerType === 'touch') return;
   if (pan(event) || !enabled()) { cameraCursor(event); return; }
   const hit = hitTest(event), control = hit && describe(hit.partId);
   canvas.style.cursor = control?.drag ? 'ns-resize' : control && !control.cassette && !control.cells ? 'pointer' : 'grab';
   hint(control ? control.label + (control.cassette || control.cells ? ' · drag or click' : control.hold ? ' · press and hold' : control.drag ? ' · drag to adjust' : ' · click') : '');
   return;
  }
  if (down.id !== event.pointerId) return;
  trackTravel(event);
  if (!down.owned) {
   // Small hand movements during a tap should not nudge the view.
   if (!down.moved && (down.control || !enabled())) stop(event);
   return;
  }
  stop(event);
  if (down.cassette) {
   if (down.moved) down.cassette.move(event);
   return;
  }
  // A slight wobble on a tone tap must not drag and then toggle it back.
  if (down.control.drag && down.axis && (!down.control.toggle || down.moved)) {
   const [a,b] = down.axis, dx = b.x-a.x, dy = b.y-a.y, length2 = dx*dx+dy*dy;
   if (length2 > 16) {
    const delta = ((event.clientX-down.x)*dx + (event.clientY-down.y)*dy) / length2;
    activate(down.hit.partId, 'drag', Math.max(0, Math.min(1, down.initial+delta)));
   }
  }
 }, true);
 canvas.addEventListener('pointerup', event => {
  if (endSuppressed(event)) return;
  if (orbitPointers.delete(event.pointerId)) cameraCursor(event);
  if (down?.id !== event.pointerId) return;
  trackTravel(event);
  const old = down;
  if (old.owned) stop(event);
  release({up:event});
  if (old.cassette || old.moved || !old.hit || pan(event)) return;
  if (!old.control) inspect(old.hit.partId);
  else if (!old.control.hold && (!old.control.drag || old.control.toggle)) activate(old.hit.partId, 'click');
 }, true);
 function cancelPointer(event) {
  if (endSuppressed(event)) return;
  if (orbitPointers.delete(event.pointerId)) cameraCursor(event);
  if (down?.id !== event.pointerId) return;
  if (down.owned) stop(event);
  release();
 }
 canvas.addEventListener('pointercancel', cancelPointer, true);
 canvas.addEventListener('lostpointercapture', event => {
  if (down?.id === event.pointerId) release();
 }, true);
 canvas.addEventListener('pointerleave', () => { if (!down) hint(''); });
 // Orbit captures its first pointer, but a later pinch pointer may end outside.
 for (const name of ['pointerup','pointercancel']) canvas.ownerDocument?.addEventListener(name, event => {
  if (event.target !== canvas) cancelPointer(event);
 }, true);
 return {cancel: () => {
  release();
  orbitPointers.clear();
  for (const id of suppressed) if (canvas.hasPointerCapture?.(id)) canvas.releasePointerCapture(id);
  suppressed.clear();
  cameraCursor({});
 }};
}

export function bindHoldButton(button, setActive, enabled = () => true) {
 let owner = null;
 const start = id => { owner = id; setActive(true); };
 function end() {
  if (owner === null) return;
  const id = owner;
  owner = null;
  if (typeof id === 'number' && button.hasPointerCapture?.(id)) button.releasePointerCapture(id);
  setActive(false);
 }
 button.addEventListener('pointerdown', event => {
  if (event.button !== 0 || owner !== null || !enabled()) return;
  event.preventDefault();
  button.setPointerCapture(event.pointerId);
  start(event.pointerId);
 });
 for (const name of ['pointerup','pointercancel','lostpointercapture']) button.addEventListener(name, event => {
  if (owner === event.pointerId) end();
 });
 button.addEventListener('blur', end);
 // A browser shortcut must not start a hold. Releasing the plain key after
 // adding a modifier still ends the original gesture.
 button.addEventListener('keydown', event => {
  if (event.metaKey || event.ctrlKey || event.altKey || !['Space','Enter','NumpadEnter'].includes(event.code)) return;
  if (owner === null && !enabled()) return;
  event.preventDefault();
  if (owner === null && !event.repeat) start(event.code);
 });
 button.addEventListener('keyup', event => {
  if (owner === event.code) { event.preventDefault(); end(); }
 });
 return { cancel: end };
}
