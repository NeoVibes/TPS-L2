import './test_setup.mjs';
import assert from 'node:assert/strict';
import { createOperatingState, dispatchOperating, advanceOperating, resetOperating, isTapeMoving, OPERATING_POLICY } from '../viewer/operating-state.mjs';
import { createAudioEngine, generateTestSignal } from '../viewer/audio.mjs';
import {beginStroke, playLatchMotion, KEY_TIME} from '../viewer/engagement.mjs';
import { SIDE_SECONDS } from '../viewer/tape.mjs';

const act = (state, type, values = {}) => dispatchOperating(state, { type, ...values });
const approx = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} != ${expected}`);

// The cap stays down through a cue or review, including a STOP press.
for (const mode of ['ff','rew']) for (const speed of [.05, 1]) {
  const s = createOperatingState({mode:'play', speed, tapePosition:.5});
  let cap = 0;
  const step = fraction => {
    const dt = KEY_TIME * fraction / speed;
    beginStroke(s, dt);
    advanceOperating(s, dt);
    const {held,alpha} = playLatchMotion(s);
    assert(alpha >= 0 && alpha <= 1);
    cap += (Number(held)-cap)*alpha;
    return cap;
  };
  approx(step(.5), .5);
  act(s,'cue-start',{mode});
  approx(step(.25), .84375);
  act(s,'cue-end',{mode});
  approx(step(0), .84375);
  approx(step(.25), 1);
  act(s,'cue-start',{mode});
  approx(step(1), 1);
  act(s,'stop-eject'); act(s,'cue-end',{mode});
  approx(step(.5), 1);
  approx(step(.5), 1);
  assert.equal(s.mode, 'stop');
  approx(step(.5), .5);
  act(s,'pause'); approx(step(1), .5); act(s,'pause');
  approx(step(.5), 0);
  act(s,'transport',{mode});
  approx(step(1), 0);
}

// Time comes from elapsed seconds, not rendered frames: a low-frame-rate tour
// or transport yields the same tape location as many small updates.
const smooth = createOperatingState({ speed: .8 }), slow = createOperatingState({ speed: .8 });
act(smooth, 'transport', { mode: 'play' }); act(slow, 'transport', { mode: 'play' });
for (let frame = 0; frame < 600; frame++) advanceOperating(smooth, 1 / 60);
for (let frame = 0; frame < 10; frame++) advanceOperating(slow, 1);
approx(smooth.tapePosition, slow.tapePosition);
approx(slow.tapePosition, 8 / SIDE_SECONDS);
act(slow, 'pause'); advanceOperating(slow, 60); approx(slow.tapePosition, 8 / SIDE_SECONDS);
act(slow, 'seek', { position: .7 }); advanceOperating(slow, 60); approx(slow.tapePosition, .7);
act(slow, 'pause'); act(slow, 'transport', { mode: 'rew' }); advanceOperating(slow, 120);
assert.equal(slow.mode, 'rew'); assert.equal(slow.tapePosition, 0);
assert.equal(isTapeMoving(slow), false);
act(slow, 'stop-eject'); advanceOperating(slow, 1); assert.equal(slow.mode, 'stop');
act(slow, 'transport', { mode: 'ff' }); advanceOperating(slow, 140);   // a whole side winds in about 104 s at speed 1
assert.equal(slow.mode, 'ff'); assert.equal(slow.tapePosition, 1);
assert.equal(isTapeMoving(slow), false);

// Cue and review are momentary while PLAY is down. A stale pointer-up
// must neither release a latched wind key nor restart playback after STOP.
for (const mode of ['ff', 'rew']) {
  const hold = createOperatingState({tapePosition: .5, speed: 1});
  act(hold, 'cue-start', {mode});
  assert.equal(hold.mode, 'stop');
  act(hold, 'transport', {mode: 'play'});
  act(hold, 'cue-start', {mode});
  assert.equal(hold.cue, mode);
  assert.equal(hold.mode, mode);
  advanceOperating(hold, 1);
  assert.ok(mode === 'ff' ? hold.tapePosition > .5 : hold.tapePosition < .5);
  act(hold, 'cue-end', {mode: mode === 'ff' ? 'rew' : 'ff'});
  assert.equal(hold.cue, mode);
  const position = hold.tapePosition;
  act(hold, 'cue-end', {mode});
  assert.equal(hold.cue, null);
  assert.equal(hold.mode, 'play');
  advanceOperating(hold, 1);
  approx(hold.tapePosition, position + 1 / SIDE_SECONDS);
  act(hold, 'cue-start', {mode});
  act(hold, 'stop-eject');
  act(hold, 'cue-end', {mode});
  assert.equal(hold.cue, null);
  advanceOperating(hold, 1);
  assert.equal(hold.mode, 'stop');
  act(hold, 'transport', {mode});
  act(hold, 'cue-end', {mode});
  assert.equal(hold.mode, mode);

  // Holding to a limit leaves the pressed key alone. Returning to PLAY
  // at the start of the side moves tape, at its end it starts shut-off.
  const limit = createOperatingState({mode: 'play', tapePosition: .5, speed: 1});
  act(limit, 'cue-start', {mode});
  advanceOperating(limit, 600);
  assert.equal(limit.cue, mode);
  assert.equal(limit.tapePosition, mode === 'ff' ? 1 : 0);
  assert.equal(limit.autoStop, null);
  act(limit, 'cue-end', {mode});
  advanceOperating(limit, .05);
  assert.equal(limit.mode, 'play');
  assert.equal(Boolean(limit.autoStop), mode === 'ff');
  if (mode === 'rew') approx(limit.tapePosition, .05 / SIDE_SECONDS);
}

const state = createOperatingState({ tapePosition: .35 });
act(state, 'transport', { mode: 'play' }); act(state, 'stop-eject');
assert.equal(state.mode,'play','Button must travel before transport release'); advanceOperating(state,2);
assert.equal(state.mode, 'stop'); assert.equal(state.door, false); assert.equal(state.media, 'loaded');
act(state, 'stop-eject'); advanceOperating(state,2);assert.equal(state.door,false);assert.equal(state.media,'loaded');assert.equal(state.ejectNeedsOpenCover,true);
act(state,'door');act(state,'stop-eject');advanceOperating(state,2);assert.equal(state.door,true);assert.equal(state.media,'ejected');
act(state, 'transport', { mode: 'play' }); assert.equal(state.mode, 'play');
act(state, 'cassette'); assert.equal(state.media, 'removed');
act(state, 'door'); act(state, 'cassette'); assert.equal(state.media, 'removed', 'Cannot load through closed cover');
act(state, 'door'); act(state, 'cassette'); act(state, 'door'); act(state, 'transport', { mode: 'play' });
assert.equal(state.mode, 'play'); approx(state.tapePosition, .35+.18/SIDE_SECONDS);
act(state, 'door'); assert.equal(state.mode, 'play');
act(state, 'volume', { channel: 'left', value: 0 }); assert.equal(state.volumeLeft, 0); assert.equal(state.volumeRight, .5);
state.view = 'service'; state.explode = .7; resetOperating(state);
assert.equal(state.view, 'service'); assert.equal(state.explode, .7); assert.equal(state.audioEnabled, false);
assert.equal(OPERATING_POLICY.confidence, 'illustrative');

// Reproduce interleavings that previously allowed independently mutated UI and
// transport state to disagree. Invalid numerical input must not poison a frame.
const mixed = createOperatingState();
let seed = 123456;
const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const actions = [
  () => act(mixed, 'transport', { mode: ['play', 'ff', 'rew'][Math.floor(random() * 3)] }),
  () => act(mixed, 'stop-eject'), () => act(mixed, 'door'), () => act(mixed, 'cassette'),
  () => act(mixed, 'pause'), () => act(mixed, 'seek', { position: random() * 3 - 1 }),
  () => act(mixed, 'volume', { channel: random() < .5 ? 'left' : 'right', value: random() * 3 - 1 }),
  () => act(mixed, 'speed', { value: random() * 3 }), () => act(mixed, 'tone', { value: random() < .5 ? 'high' : 'low' }),
  () => act(mixed, 'hotline'), () => act(mixed, 'mute'), () => act(mixed, 'audio-enable'),
];
for (let i = 0; i < 2000; i++) {
  actions[Math.floor(random() * actions.length)](); advanceOperating(mixed, random() * 5);
  assert.ok(mixed.tapePosition >= 0 && mixed.tapePosition <= 1);
  assert.ok(mixed.volumeLeft >= 0 && mixed.volumeLeft <= 1 && mixed.volumeRight >= 0 && mixed.volumeRight <= 1);
  assert.ok(['stop','play','ff','rew'].includes(mixed.mode));
}
act(mixed, 'seek', { position: NaN }); act(mixed, 'speed', { value: Infinity }); advanceOperating(mixed, NaN);
assert.ok(Number.isFinite(mixed.tapePosition)); assert.ok(Number.isFinite(mixed.speed));

class Param {
  constructor(value = 1) { this.value = value; }
  cancelScheduledValues() {}
  setTargetAtTime(value) { this.value = value; }
}
class Node {
  constructor(owner) { this.owner = owner; this.gain = new Param(); this.frequency = new Param(); this.Q = new Param(); this.playbackRate = new Param(); this.connections = []; }
  connect(...args) { this.connections.push(args); }
  disconnect() { this.connections = []; }
  start(when = 0, offset = 0) { this.offset = offset; this.started = true; this.owner.active.add(this); }
  stop() { this.stopped = true; this.owner.active.delete(this); }
}
class MockContext {
  static instances = [];
  static rejectNext = false;
  constructor() { this.sampleRate = 12000; this.currentTime = 0; this.state = 'suspended'; this.active = new Set(); this.destination = {}; this.nodes = []; MockContext.instances.push(this); }
  node() { const node = new Node(this); this.nodes.push(node); return node; }
  createGain() { return this.node(); }
  createBiquadFilter() { return this.node(); }
  createChannelSplitter() { return this.node(); }
  createChannelMerger() { return this.node(); }
  createBufferSource() { return this.node(); }
  createBuffer(channels, frames, sampleRate) {
    const data = Array.from({ length: channels }, () => new Float32Array(frames));
    return { duration: frames / sampleRate, getChannelData: i => data[i] };
  }
  async resume() { if (MockContext.rejectNext) { MockContext.rejectNext = false; throw new Error('Autoplay blocked'); } this.state = 'running'; this.onstatechange?.(); }
  async close() { this.state = 'closed'; this.active.clear(); }
}

const soundState = createOperatingState({ mode: 'play', tapePosition: .3, speed: .7, audioSource: 'tone' });   // the generated test signal (music: test_music.mjs)
const statuses = [], audio = createAudioEngine({ AudioContextClass: MockContext, onStatus: s => statuses.push(s.state) });
audio.sync(soundState); assert.equal(MockContext.instances.length, 0, 'sync must not initialize audio before gesture');
MockContext.rejectNext = true; await audio.enable(soundState);
const context = MockContext.instances.at(-1);
assert.equal(audio.status.state, 'blocked'); assert.equal(context.active.size, 0);
await audio.enable(soundState); assert.equal(MockContext.instances.length, 1, 'Retry must reuse the existing context');
assert.equal(audio.status.state, 'playing'); assert.equal(context.active.size, 2);
const firstSource = [...context.active][0]; approx(firstSource.playbackRate.value, .7); approx(firstSource.offset, (.3 * SIDE_SECONDS) % 4);   // tape time, round the 4 s tone
const signal = generateTestSignal(context, 1);
assert.notDeepEqual(signal.getChannelData(0), signal.getChannelData(1), 'Stereo channels carry distinct generated tones');
assert.ok(signal.getChannelData(0).every(sample => Number.isFinite(sample) && Math.abs(sample) <= .15));
act(soundState, 'volume', { channel: 'left', value: 0 }); act(soundState, 'volume', { channel: 'right', value: 1 });
act(soundState, 'hotline', { active: true }); act(soundState, 'tone', { value: 'low' }); audio.sync(soundState);
assert.equal(audio.status.state, 'playing'); assert.match(audio.status.message, /no microphone/);
const [direct, filter, filtered, duck, room, , left, right] = context.nodes;
assert.equal(direct.gain.value, 0); assert.equal(filtered.gain.value, 1); assert.equal(filter.frequency.value, 2400);
assert.equal(duck.gain.value, .16); assert.equal(room.gain.value, 1); assert.equal(left.gain.value, 0); assert.equal(right.gain.value, 1);
act(soundState, 'seek', { position: .325 }); audio.sync(soundState);
assert.equal(firstSource.stopped, true); approx([...context.active][0].offset, (.325 * SIDE_SECONDS) % 4);
act(soundState, 'pause'); audio.sync(soundState); assert.equal(context.active.size, 0); assert.equal(audio.status.state, 'ready');
act(soundState, 'pause'); audio.sync(soundState); assert.equal(context.active.size, 2);
await audio.setVisibility(false); assert.equal(context.active.size, 0); assert.equal(audio.status.state, 'background');
context.state = 'suspended'; MockContext.rejectNext = true;
await audio.setVisibility(true); assert.equal(audio.status.state, 'blocked');
await audio.enable(soundState); assert.equal(context.active.size, 2);
act(soundState, 'mute'); audio.sync(soundState); assert.equal(audio.status.state, 'muted'); assert.equal(context.active.size, 0);
act(soundState, 'mute'); act(soundState, 'transport', { mode: 'ff' }); audio.sync(soundState); assert.equal(context.active.size, 0);
act(soundState, 'transport', { mode: 'play' }); audio.sync(soundState); assert.equal(context.active.size, 2);
act(soundState, 'door'); audio.sync(soundState); assert.equal(context.active.size, 2, 'Opening a cover does not silence engaged tape');
act(soundState, 'cassette'); audio.sync(soundState); assert.equal(context.active.size, 0, 'Empty transport has no tape program');
assert.equal(soundState.mode,'play');
resetOperating(soundState); audio.sync(soundState); assert.equal(audio.status.state, 'off');
await audio.dispose(); assert.equal(context.state, 'closed');
assert.ok(statuses.includes('background') && statuses.includes('blocked') && statuses.includes('playing'));

const unavailable = createAudioEngine({ AudioContextClass: null });
const unavailableState = createOperatingState();
await unavailable.enable(unavailableState); unavailable.sync(unavailableState);
assert.equal(unavailable.status.state, 'unavailable'); await unavailable.dispose();

class FailedInitContext extends MockContext {
  static fail = true;
  createBuffer(...args) { if (FailedInitContext.fail) { FailedInitContext.fail = false; throw new Error('Temporary buffer initialization failure'); } return super.createBuffer(...args); }
}
const retryInitState = createOperatingState({ mode: 'play', audioSource: 'tone' }), retryInit = createAudioEngine({ AudioContextClass: FailedInitContext });
await retryInit.enable(retryInitState); assert.equal(retryInit.status.state, 'unavailable');
assert.equal(MockContext.instances.at(-1).state, 'closed', 'Failed initialization must release its context');
await retryInit.enable(retryInitState); assert.equal(retryInit.status.state, 'playing'); await retryInit.dispose();

// An enable promise may settle after a stop/reset/visibility action. It must
// use the latest state, rather than revive the stale PLAY request.
let releaseResume;
class DelayedContext extends MockContext { resume() { return new Promise(resolve => { releaseResume = () => { this.state = 'running'; resolve(); }; }); } }
const pendingState = createOperatingState({ mode: 'play' });
const delayedAudio = createAudioEngine({ AudioContextClass: DelayedContext });
const pendingEnable = delayedAudio.enable(pendingState);
resetOperating(pendingState); delayedAudio.sync(pendingState); releaseResume(); await pendingEnable;
assert.equal(delayedAudio.status.state, 'off'); assert.equal(MockContext.instances.at(-1).active.size, 0); await delayedAudio.dispose();

// The viewer requests insertion only once the cassette is back on the shafts.
// Exercise the real transport and audio engine either side of that handoff.
for (const [mode, paused, cells, position] of [
  ['stop',false,true,.31], ['play',false,true,.31], ['play',true,true,.31],
  ['ff',false,true,.31], ['rew',false,true,.31], ['play',false,false,.31],
  ['ff',false,true,1], ['rew',false,true,0], ['play',false,true,1]
]) {
  const s = createOperatingState({mode, paused, cells, view:'assembled', door:true, tapePosition:position,
    cassetteVariant:'original', audioSource:'tone', volumeLeft:.2, volumeRight:.65});
  const engine = createAudioEngine({AudioContextClass:MockContext});
  await engine.enable(s);
  act(s,'cassette',{inserted:false});
  engine.sync(s);
  advanceOperating(s,4);
  assert.equal(s.tapePosition,position);
  assert.equal(isTapeMoving(s),false);
  assert.equal(MockContext.instances.at(-1).active.size,0);
  assert.equal(s.autoStop,null);
  act(s,'cassette',{inserted:true});
  assert.deepEqual([s.mode,s.paused,s.cells,s.volumeLeft,s.volumeRight,s.cassetteVariant,s.audioSource],
    [mode,paused,cells,.2,.65,'original','tone']);
  advanceOperating(s,.05); engine.sync(s);
  const moving = mode!=='stop' && cells && !paused && position===.31;
  assert.equal(s.tapePosition!==position,moving);
  assert.equal(engine.status.state==='playing',moving && mode==='play');
  if(position===1 && mode==='play') {
    assert(s.autoStop); advanceOperating(s,10); assert.equal(s.mode,'stop');
  } else assert.equal(s.mode,mode);
  await engine.dispose();
}
console.log('Operating state, generated audio, cassette removal and playback on insertion passed.');
