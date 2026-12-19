// When the page draws a frame and when it puts the parts at rest (viewer/frame-timing.mjs, used by the frame
// loop in app-core.mjs). The walk-through runs the loop itself in a browser; this checks its arithmetic.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {frameSeconds, frameState, settling} from '../viewer/frame-timing.mjs';

const idle = {now: 5000, settleUntil: 0, dirty: false, moving: false, cameraMoving: false, plugsMoving: false};

test('A slow frame moves the model by the wall time it took; a clock that stood still moves nothing', () => {
  assert.equal(frameSeconds(3200, 750), 2.45, 'a frame 2450 ms after the last advances the model by 2.45 s');
  assert.equal(frameSeconds(750, 750), 0, 'a frozen clock must not move the model');
  assert.equal(frameSeconds(700, 750), 0, 'a clock that ran backwards must not move the model backwards');
  assert.equal(frameSeconds(undefined, 750), 0, 'a frame with no clock time must not move the model');
});

test('Nothing is drawn while nothing changes', () => {
  assert.deepEqual(frameState(idle), {active: false, draw: false}, 'an idle page must not draw');
  for (const change of ['dirty', 'moving', 'cameraMoving', 'plugsMoving'])
    assert.equal(frameState({...idle, [change]: true}).draw, true, 'a page where "' + change + '" is set must draw');
});

test('After a change the page keeps drawing until the deadline, draws one last frame, then stops', () => {
  const settleUntil = 3000;
  assert.deepEqual(frameState({...idle, now: 1000, settleUntil}), {active: true, draw: true}, 'before the deadline the page is still settling');
  // A slow frame can end after the deadline: the last frame is still owed.
  assert.deepEqual(frameState({...idle, now: 4000, settleUntil}), {active: false, draw: true}, 'past the deadline one last frame must still be drawn');
  assert.deepEqual(settling({now: 4000, settleUntil, moving: false, reducedMotion: false}), {final: true, snapPose: true}, 'the last frame puts the parts exactly at rest');
  // The loop clears the deadline after the last frame; then the page is idle.
  assert.equal(frameState({...idle, now: 4100, settleUntil: 0}).draw, false, 'after the last frame nothing more is drawn');
  assert.deepEqual(settling({now: 4100, settleUntil: 0, moving: false, reducedMotion: false}), {final: false, snapPose: false}, 'with no deadline set no frame is the last one');
});

test('A running transport is never snapped to rest', () => {
  assert.deepEqual(settling({now: 1000, settleUntil: 3000, moving: true, reducedMotion: false}), {final: false, snapPose: false}, 'while settling, parts glide');
  assert.deepEqual(settling({now: 3100, settleUntil: 3000, moving: true, reducedMotion: false}), {final: true, snapPose: false}, 'the end of settling must not stop a playing tape');
  assert.equal(frameState({...idle, now: 3350, moving: true}).draw, true, 'a playing tape keeps drawing with no deadline set');
});

test('With reduced motion asked for, every frame puts the parts where they belong', () => {
  assert.equal(settling({now: 1000, settleUntil: 3000, moving: false, reducedMotion: true}).snapPose, true, 'reduced motion must not glide');
  assert.equal(settling({now: 1000, settleUntil: 3000, moving: true, reducedMotion: true}).final, false, 'a moving scene does not end settling early');
});

test('An idle reduced-motion snap still draws its final frame, including after a missed deadline', () => {
  for (const now of [1000,4000]) {
    const frame = {...idle, now, settleUntil:3000, reducedMotion:true};
    assert.equal(frameState(frame).draw,true);
    assert.deepEqual(settling(frame),{final:true,snapPose:true});
    assert.equal(frameState({...frame,settleUntil:0}).draw,false);
  }
  assert.equal(settling({...idle,now:1000,settleUntil:3000,reducedMotion:false}).final,false);
  assert.equal(settling({...idle,now:1000,settleUntil:3000,reducedMotion:true,moving:true}).final,false);
});
