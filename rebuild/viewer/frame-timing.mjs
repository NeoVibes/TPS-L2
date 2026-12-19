// When a frame is drawn and when the parts are put at rest. The page draws only while something changes. After a
// change it keeps drawing until a deadline ("settleUntil", a clock time; 0 when none is set), draws one last frame
// with every part exactly at rest, and then stops until the next change.

/** Seconds of wall time since the last frame. A clock that stood still or ran backwards gives 0. */
export const frameSeconds = (now, lastTime) => Math.max(0, (now - lastTime) / 1e3 || 0);

/** active: something is moving or still settling. draw: this frame must be drawn (the last frame of settling is drawn even past its deadline). */
export function frameState({now, settleUntil, dirty, moving, cameraMoving, plugsMoving}) {
  const active = moving || cameraMoving || now < settleUntil || plugsMoving;
  return {active, draw: dirty || active || settleUntil > 0};
}

/** final: this is the last frame of settling. snapPose: put the parts exactly at rest, which a running transport never does. */
export function settling({now, settleUntil, moving, reducedMotion}) {
  const final = settleUntil > 0 && (now >= settleUntil || (reducedMotion && !moving));
  return {final, snapPose: reducedMotion || (final && !moving)};
}
