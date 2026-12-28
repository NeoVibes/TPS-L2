// node publish/walkthrough/run.mjs [--file | --hosted | --offline=PATH] [--only=name,name | --part=N]
//
// --part=N runs one of the parts in parts.mjs, as one GitHub job does.
// Uses the built viewer in a headless Chrome the way a visitor does, and says plainly what is wrong. Opened from
// disk it runs the shared checks. Served from a web-host style subfolder on this computer (hosted), it also
// checks delayed and missing files. It needs Chrome (set CHROME_BIN if it is somewhere unusual) and the
// packages from `npm ci` in rebuild/ (axe-core). Results and a few pictures go to rebuild/build/walkthrough/.
// Wait for the reported page state. With software WebGL, one frame can take seconds.
import {readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, existsSync, createReadStream, statSync, realpathSync, renameSync} from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {visitorChecks} from './visitor.mjs';
import {openBrowser} from './chrome.mjs';
import {checksInPart} from './parts.mjs';
import {parseMasterList} from '../../rebuild/viewer/app-master-list.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), kit = path.resolve(here, '../..');
const view = path.join(kit, 'view'), out = path.join(kit, 'rebuild/build/walkthrough');
const config = JSON.parse(readFileSync(path.join(kit, 'rebuild/config/model.json'), 'utf8'));
const axeSource = readFileSync(path.join(kit, 'rebuild/node_modules/axe-core/axe.min.js'), 'utf8');
const args = process.argv.slice(2), only = args.find(a => a.startsWith('--only='))?.slice(7).split(',');
const offline = args.find(a => a.startsWith('--offline='))?.slice(10);
const part = args.find(a => a.startsWith('--part='))?.slice(7);
if (part !== undefined && only) throw Error('Use --only or --part, not both.');
if (args.includes('--offline') || offline === '') throw Error('Supply the standalone HTML file with --offline=PATH.');
const protocols = offline ? ['offline'] : args.includes('--file') ? ['file'] : args.includes('--hosted') ? ['hosted'] : ['file', 'hosted'];
mkdirSync(out, {recursive: true});
const summaryPath = path.join(out, 'summary.json');
rmSync(summaryPath, {force: true}); // A failed browser launch must not leave a previous pass behind.

// A small read-only server on this computer only, so the page can be tried the way a web host serves it.
const root = realpathSync(view), prefix = '/demo/player/';
const server = http.createServer((req, res) => {
  try {
    const name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);   // throws on a broken %: answered 404 like any other bad address
    const file = path.resolve(root, name.startsWith(prefix) ? name.slice(prefix.length) || 'index.html' : '\0');
    if (!file.startsWith(root + path.sep) || !statSync(file).isFile()) throw 0; res.writeHead(200, {'Content-Type': file.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript'}); createReadStream(file).pipe(res);
  } catch { res.writeHead(404).end(); }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const urls = {offline: offline && pathToFileURL(offline).href, file: pathToFileURL(path.join(view, 'index.html')).href, hosted: 'http://127.0.0.1:' + server.address().port + prefix};
const browser = await openBrowser(), sleep = browser.sleep;

// ---- helpers

const expect = (ok, what) => { if (!ok) throw Error(what); };
const near = (a, b, tolerance) => Math.abs(a - b) <= tolerance;
const contexts = new Set();   // every page a check opens; closed after the check, whatever happened
/** Opens the page in a fresh browser context, in front (a page behind others stops animating), and waits until it
 *  is ready or has given up on 3D. */
async function open(url, {width = 1280, height = 800, scheme = 'light', reducedMotion = 'reduce', init = [], before, until = 'load'} = {}) {
  const context = await browser.context();
  contexts.add(context);
  const page = await context.page({width, height, colorScheme: scheme, reducedMotion, init});
  page.done = () => { contexts.delete(context); return context.close(); };
  await page.send('Page.bringToFront');
  if (offline) {
    await page.send('Network.emulateNetworkConditions', {offline:true, downloadThroughput:0, uploadThroughput:0, latency:0});
    const close = page.done;
    page.done = async () => {
      const requests = page.log.requests.filter(u => !/^(blob|data):/.test(u));
      expect(requests.length && requests.every(u => u.split('#')[0] === urls.offline), 'standalone requested another file or network resource');
      await close();
    };
  }
  if (before) await before(page);
  await page.goto(url, {until});
  await page.waitFor(`document.getElementById('shell').getAttribute('aria-busy')==='false'||window.portableTapePlayerError`, 240);
  return page;
}
/** What the viewer reports about itself. */
const look = page => page.evaluate(`(()=>{const s=window.portableTapePlayer.snapshot(),r=JSON.parse(document.getElementById('stage').dataset.test||'null');
  return {state:s.state,bench:s.bench,audio:s.audio,loaded:s.loaded,lettering:s.lettering,controls:s.controls,diagnostics:s.diagnostics,packageErrors:s.packageErrors,
    visible:s.parts.filter(p=>p.visible).length,phase:s.parts.find(p=>p.id==='MEC-011')?.phase,render:r,drawer:document.body.dataset.drawer,solo:document.body.classList.contains('solo')}})()`);
/** Waits until the viewer's state passes test (a function of look()), or fails with what. */
async function until(page, test, what, seconds = 90) {
  const start = Date.now();
  for (;;) {
    const now = await look(page);
    if (test(now)) return now;
    if (Date.now() - start > seconds * 1000) {
      const {state, audio} = now;
      const playback = {powerSource: state.powerSource, tapeSeconds: state.tapePosition * state.tapeDuration,
        audio: audio.state, musicPlaying: audio.music.playing, musicSeconds: audio.music.duration};
      throw Error(what + ' (playback: ' + JSON.stringify(playback) + ', state: ' + JSON.stringify(state).slice(0, 300) + ')');
    }
    await sleep(100);
  }
}
/** Waits until a script expression on the page is true, or fails with what. */
const waitFor = (page, expression, what, seconds = 90) => page.waitFor(expression, seconds).catch(() => { throw Error(what); });
/** Lets the page draw two more frames, so what it shows and answers matches its state. */
const frames = page => page.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
/** Waits until the camera and the parts have come to rest. */
async function settle(page) { await until(page, s => s.render?.settled, 'the model never comes to rest'); await frames(page); }
const shown = (page, selector) => page.visible(selector);
/** Sets an input as a person would, with its input event. */
const setInput = (page, id, value) => page.call((id, value) => { const e = document.getElementById(id); e.value = value; e.dispatchEvent(new Event('input', {bubbles: true})); return true; }, id, String(value));
const text = (page, id) => page.evaluate(`document.getElementById(${JSON.stringify(id)})?.textContent.trim()`);
/** The full list and its download also work in the catalogue-only fallback. */
async function checkPartsList(page) {
  const csv = readFileSync(path.join(view, 'master-parts.csv')), rows = parseMasterList(csv.toString('utf8'));
  if (!await page.evaluate('document.getElementById("masterList").open')) await page.press('#masterList > summary');
  const pieces = new Set(rows.filter(r => r.status === 'modelled').map(r => r.piece));
  const count = status => rows.filter(r => r.status === status).length;
  const summary = await text(page, 'masterSummary');
  expect(summary.startsWith(pieces.size + ' pieces modelled and ' + count('to make') + ' still to make.'), 'Parts counts rows instead of physical pieces');
  for (const status of ['modelled', 'not in this unit', 'not part of the player', 'to make']) {
    await page.select('#masterStatus', status);
    expect(await text(page, 'masterCount') === 'Showing ' + Math.min(60, count(status)) + ' of ' + count(status) + ' rows', status + ' count differs from the CSV');
  }
  await page.select('#masterLevel', '0');
  await page.fill('#masterSearch', 'P-0578');
  await page.press('#masterResults button', {text: 'P-0578'});
  const detail = await text(page, 'masterDetail');
  for (const value of ['Confirmation level 0', 'Sony view 6-1 B4', 'holds GRL-716 to GRL-001'])
    expect(detail.includes(value), 'P-0578 is missing ' + value);
  // Download with the filters still applied. The file must include every row.
  const folder = mkdtempSync(path.join(out, 'csv-')), file = path.join(folder, 'master-parts.csv');
  try {
    await page.send('Page.setDownloadBehavior', {behavior: 'allow', downloadPath: folder});
    await page.press('#masterDownload');
    for (let i = 0; i < 150 && !existsSync(file); ++i) await sleep(100);
    expect(existsSync(file) && readFileSync(file).equals(csv), 'CSV download is missing or differs from master-parts.csv');
  } finally {
    rmSync(folder, {recursive: true, force: true});
  }
  await page.press('#masterClear');
  expect(!await shown(page, '#masterDetail'), 'a stale part remains visible after clearing the filters');
  await page.press('#masterList > summary');
}
/** Where a point of the model (mm) is on the screen now. */
const toScreen = (page, point) => page.call(p => {
  const c = window.portableTapePlayer.snapshot({appearance: true}).appearanceInvariant.camera, [qx, qy, qz, qw] = c.quaternion;
  const v = [p[0] - c.position[0], p[1] - c.position[1], p[2] - c.position[2]];
  // rotate by the camera's inverse quaternion, then project
  const x = -qx, y = -qy, z = -qz, w = qw, ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
  const e = [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x], m = c.projectionMatrix;
  const X = m[0] * e[0] + m[4] * e[1] + m[8] * e[2] + m[12], Y = m[1] * e[0] + m[5] * e[1] + m[9] * e[2] + m[13], W = m[3] * e[0] + m[7] * e[1] + m[11] * e[2] + m[15];
  const r = document.getElementById('canvas').getBoundingClientRect();
  return {x: r.left + (X / W + 1) / 2 * r.width, y: r.top + (1 - Y / W) / 2 * r.height};
}, point);
const mouse = (page, type, {x, y}, held = false) => page.send('Input.dispatchMouseEvent', {type, x, y, button: 'left', buttons: held ? 1 : 0, clickCount: 1});
// Keep the pointer down until the wind actually engages. A click alone ends
// Cue or Review before a slow renderer necessarily draws the pressed key.
async function checkWindHold(page, mode, point) {
  const at = point || await page.call(mode => {
    const r = document.querySelector('button[data-mode=' + mode + ']').getBoundingClientRect();
    return {x: r.left + r.width/2, y: r.top + r.height/2};
  }, mode);
  await mouse(page, 'mouseMoved', at);
  await mouse(page, 'mousePressed', at, true);
  try {
    const held = s => s.state.mode === mode && s.state.cue === mode;
    const a = await until(page, held, mode + ' did not engage while held');
    await until(page, s => held(s) && (mode === 'ff' ? s.state.tapePosition > a.state.tapePosition : s.state.tapePosition < a.state.tapePosition), mode + ' did not wind the tape');
  } finally {
    await mouse(page, 'mouseReleased', at);
  }
  const a = await until(page, s => s.state.mode === 'play' && !s.state.cue, mode + ' did not release to PLAY');
  await until(page, s => s.state.mode === 'play' && s.state.tapePosition > a.state.tapePosition, 'playback did not resume after ' + mode);
}
async function clickAt(page, p) { await mouse(page, 'mouseMoved', p); await mouse(page, 'mousePressed', p, true); await mouse(page, 'mouseReleased', p); await frames(page); }
/** The words the model shows under the pointer at p. */
async function hintAt(page, p) { await mouse(page, 'mouseMoved', p); await frames(page); return page.evaluate(`document.getElementById('controlHint').hidden?'':document.getElementById('controlHint').textContent`); }
/** Waits until the model offers what pattern describes under the pointer at p: the part may still be on its way there. */
async function offers(page, p, pattern, what, seconds = 90) {
  for (let i = 0, start = Date.now(); !pattern.test(await hintAt(page, {x: p.x + i % 2, y: p.y})); i++) if (Date.now() - start > seconds * 1000) throw Error(what);
}
/** A place where the player offers the open lid. The middle of its box can lie beside it when it stands edge-on. */
async function lidSpot(page) {
  const {x, y} = (await look(page)).controls['EXT-030'];
  for (const dy of [0, 40, -40, 80, -80, 100]) for (const dx of [0, -4, 4, -8, 8, -12, 12]) {
    const p = {x: x + dx, y: y + dy};
    if (/Cassette cover/.test(await hintAt(page, p))) return p;
  }
  throw Error('no place on the open lid can be clicked');
}
async function drag(page, a, b) {
  await mouse(page, 'mouseMoved', a); await mouse(page, 'mousePressed', a, true);
  for (let i = 1; i <= 8; i++) await mouse(page, 'mouseMoved', {x: a.x + (b.x - a.x) * i / 8, y: a.y + (b.y - a.y) * i / 8}, true);
  await mouse(page, 'mouseReleased', b); await frames(page);
}
// Chrome touch emulation sends real pointer streams through the model's hit test.
const touch = (page, type, ...points) => page.send('Input.dispatchTouchEvent', {
  type, touchPoints: points.map(({x,y}, id) => ({x,y,id}))
});
const cameraPose = page => page.call(() => {
  const c = portableTapePlayer.snapshot({appearance:true}).appearanceInvariant.camera;
  return [...c.position, ...c.target, ...c.quaternion, c.zoom].map(n => +n.toFixed(5)).join();
});
const resting = s => s.state.media === 'removed' && s.render?.cassettePhase === 'resting' && !s.render.cassetteTarget;
const atRest = page => until(page, resting, 'the cassette did not come to rest beside the player');
async function openBay(page, {waitForDetail = true} = {}) {
  await until(page, s => (!waitForDetail || s.loaded.includes('cassette')) && s.controls['EXT-030']?.inFrustum, 'the cover never appeared');
  await frames(page);
  await clickAt(page, (await look(page)).controls['EXT-030']);
  await until(page, s => s.render?.doorOpen && s.loaded.includes('mechanism'), 'the lid did not open on the model');
  await frames(page);
}
async function takeOut(page) {
  const at = (await look(page)).controls['MEDIA-001'];
  expect(at?.inFrustum && !await shown(page, '#actionsMenu'), 'cannot reach the cassette directly');
  await clickAt(page, at);
  return atRest(page);
}
async function seated(page) {
  const s = await until(page, s => s.state.media === 'loaded' && s.render?.media === 'loaded' && s.render.doorOpen,
    'the cassette did not seat with the door fully open');
  expect(!s.render.cassetteTarget && !await shown(page, '#insertCassette'), 'insertion left the target or button visible');
  return s;
}
// A state-only check passes even if the entire cassette disappears. Compare all
// six displayed owner transforms with the seated ones, then pick the actual shell.
async function checkCassette(page, label) {
  await frames(page);
  const s = await atRest(page);
  expect(await shown(page, '#insertCassette') && !await page.disabled('#insertCassette'), label + ': insertion button unavailable');
  expect(await page.call(offset => {
    const {parts,controls} = portableTapePlayer.snapshot(), media = parts.filter(p => p.id.startsWith('MEDIA-'));
    return media.length === 6 && media.every(p => {
      const stop = portableTapePlayerData.model.meta.parts.find(m => m.id === p.id).poses.stop[0];
      return p.visible && controls[p.id]?.inFrustum && p.position.every((v,i) => Math.abs(v - stop[i] - offset[i]) < .001);
    });
  }, s.render.cassetteOffset), label + ': missing, separated or offscreen cassette parts');
  expect(/cassette/i.test(await hintAt(page, s.controls['MEDIA-001'])), label + ': cannot pick the resting shell');
  await mouse(page, 'mouseMoved', {x:5, y:110});
}
async function dragToBay(page, finger = false) {
  const s = await atRest(page), from = s.controls['MEDIA-001'];
  const to = await toScreen(page, [-8,-7,s.state.door ? 5 : 15]);
  if (finger) {
    await touch(page, 'touchStart', from);
    await touch(page, 'touchMove', to);
  } else {
    await mouse(page, 'mousePressed', from, true);
    await mouse(page, 'mouseMoved', to, true);
  }
  await frames(page);
  const now = await look(page);
  expect(now.render.cassettePhase === 'dragging' && now.render.cassetteTarget && now.state.media === 'removed' &&
    await shown(page, '#cassetteOutline'),
    (finger ? 'touch' : 'mouse') + ' drag did not highlight the ' + (s.state.door ? 'open bay' : 'closed lid'));
  const point = now.controls['MEDIA-001'];
  expect(Math.hypot(point.x - to.x, point.y - to.y) < 8, 'drag failed to carry the cassette with the pointer');
  return to;
}
/** Where a plug's tip sits in a socket and at its mouth, and where its grip sits when plugged in: the mouth of the
 *  socket lies between the first two, and the grip is what to click to pull the plug out. */
const plugPoints = (page, key, socket) => page.call((assembly, socket) => {
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const moving = window.portableTapePlayerData.model.meta.parts.filter(p => p.assembly === assembly && p.plugPoses?.[socket])
    .map(p => p.plugPoses[socket]).filter(([mouth, seated]) => d(mouth[0], seated[0]) > .01);
  const tip = moving.reduce((a, b) => Math.hypot(...b[1][0]) < Math.hypot(...a[1][0]) ? b : a), seated = tip[1][0];
  const grip = moving.map(p => p[1][0]).filter(p => d(p, seated) < 25).reduce((a, b) => d(b, seated) > d(a, seated) ? b : a);
  return {seated, mouth: tip[0][0], grip};
}, config.accessories.plugs[key].assembly, socket);
const cellAssembly = config.accessories.assemblies.find(a => !Object.values(config.accessories.plugs).some(p => p.assembly === a));
const cellPoint = page => page.call(assembly => {
  const b = window.portableTapePlayerData.model.meta.parts.find(p => p.assembly === assembly).authoritativeBounds;
  return b.min.map((v, i) => (v + b.max[i]) / 2);
}, cellAssembly);
const cellsResting = s => !s.state.cells && s.render?.cellsPhase === 'resting' && !s.render.cellsTarget;
const cellsSeated = (page, what) => until(page, s => s.state.cells && s.state.powerSource === 'AA' && s.render?.cellsPhase === 'idle' &&
  !s.render.cellsTarget && s.render.cellsOffset.every(v => v === 0), what);
/** The loose cells: both drawn beside the player at one offset, on screen, pickable, with the button ready. Returns where to grab them. */
async function checkCells(page, label) {
  await frames(page);
  const s = await until(page, cellsResting, label + ': the batteries did not come to rest beside the player');
  expect(await shown(page, '#insertCells') && !await page.disabled('#insertCells'), label + ': Insert batteries unavailable');
  expect(await page.call((offset, assembly) => {
    const meta = portableTapePlayerData.model.meta.parts, cells = portableTapePlayer.snapshot().parts.filter(p => meta.find(m => m.id === p.id).assembly === assembly);
    return cells.length === 2 && cells.every(p => {
      const stop = meta.find(m => m.id === p.id).poses.stop[0];
      return p.visible && p.position.every((v, i) => Math.abs(v - stop[i] - offset[i]) < .001);
    });
  }, s.render.cellsOffset, cellAssembly), label + ': missing or separated cells');
  const centre = await cellPoint(page), at = await toScreen(page, centre.map((v, i) => v + s.render.cellsOffset[i]));
  const size = await page.call(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; });
  expect(at.x > size[0] && at.x < size[2] && at.y > size[1] && at.y < size[3], label + ': the resting batteries are off screen');
  await offers(page, at, /Insert batteries/, label + ': cannot pick the resting batteries');
  await mouse(page, 'mouseMoved', {x:5, y:110});
  return at;
}
/** Runs axe's colour-contrast rule on the page as it is now. */
async function contrast(page, label) {
  if (!await page.evaluate('Boolean(window.axe)')) await page.evaluate(axeSource + ';true');   // through the debugging connection: no network, no CSP change
  const bad = await page.evaluate(`window.axe.run(document,{runOnly:{type:'rule',values:['color-contrast']}}).then(r=>r.violations.flatMap(v=>v.nodes.map(n=>n.target.join(' ')+': '+n.failureSummary.split('\\n').pop().trim())))`);
  expect(!bad.length, label + ': text too faint to read: ' + bad.slice(0, 4).join('; '));
}

/** Pressed buttons whose text and own background are too close. axe cannot judge a button that lies over the 3D view. */
const faintPressed = page => page.evaluate(`[...document.querySelectorAll('button[aria-pressed=true]')].filter(b=>b.getClientRects().length).flatMap(b=>{
  const light=c=>c.match(/[\\d.]+/g).slice(0,3).map(v=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],.05);
  const style=getComputedStyle(b),pair=[light(style.color),light(style.backgroundColor)],ratio=Math.max(...pair)/Math.min(...pair);
  return ratio<4.5?[b.textContent.trim()+' '+ratio.toFixed(2)]:[];})`);

// ---- the checks. Each opens its own page; file: true runs from disk, hosted: true from the web-style server.

// Shell opacity belongs to Explore. Only a live bench job may use the tool slider.
async function checkToolSlider(page, active) {
  expect(await page.call(enabled => {
    const ranges = document.querySelectorAll('input[type=range]');
    const tool = document.querySelector('#bench > #benchAction > input#benchTravel');
    const shell = document.querySelector('#displayControls input#shellOpacity');
    return ranges.length === 2 && [...ranges].includes(tool) && [...ranges].includes(shell) &&
      (!enabled || !shell.getClientRects().length) && tool.disabled === !enabled &&
      Boolean(tool.getClientRects().length) === enabled;
  }, active), 'unexpected range control or tool slider available outside its job');
}
const visitors = visitorChecks({open,out,sleep,toScreen});
const CHECKS = {
  async quickVisit(url) { await visitors.quickVisit(url); },
  async demonstrations(url) { await visitors.demonstrations(url); },
  async viewLinks(url) { await visitors.viewLinks(url); },
  async displayCycle(url) { await visitors.displayCycle(url); },
  async evidenceFilters(url) { await visitors.evidenceFilters(url); },
  async studio(url) { await visitors.studio(url); },
  async rearScrew(url) { await visitors.rearScrew(url); },
  async headAndSockets(url) { await visitors.headAndSockets(url); },
  async readout(url) { await visitors.readout(url); },
  async localAudio(url) { await visitors.localAudio(url); },
  async delayedViews(url) { await visitors.delayedViews(url); },
  async bench(url) {
    const page = await open(url);
    await checkToolSlider(page, false);
    const enter = async () => {
      await page.press('#takeApart');
      await waitFor(page, 'window.portableTapePlayer.snapshot().bench?.step==="trim"', 'bench did not open');
      await checkToolSlider(page, true);
    };
    const job = () => page.evaluate('window.portableTapePlayer.snapshot().bench');
    await enter();
    await setInput(page, 'benchTravel', 1000);
    await page.press('#benchTray');
    await checkToolSlider(page, false);
    await page.press('#benchReturn');
    await checkToolSlider(page, true);
    await setInput(page, 'benchTravel', 400);
    const suspended = await job();
    expect(suspended.completed.length === 1 && suspended.progress === .4, 'the manual tool did not move');
    await page.press('#benchExit');
    await checkToolSlider(page, false);
    await enter();
    expect(JSON.stringify(await job()) === JSON.stringify(suspended), 'the teardown did not resume');
    // The bench exit also resets the player. It must keep the incoming link and the suspended tool.
    await page.evaluate("location.hash='part=EXT-010&exterior=early'");
    await until(page, s => !s.bench && s.state.selectedId === 'EXT-010' && s.state.exterior === 'early', 'leaving teardown lost the incoming part link');
    await checkToolSlider(page, false);
    await page.click('#closeDrawer');
    await enter();
    expect(JSON.stringify(await job()) === JSON.stringify(suspended), 'a part link erased the suspended job');
    // Transport links set the camera's focus part and leave the Parts drawer closed.
    await page.evaluate("location.hash='context=transport&part=MEC-011&exterior=early'");
    await until(page, s => !s.bench && s.state.contextKey === 'transport' && s.state.exterior === 'early', 'leaving teardown lost the incoming context');
    await waitFor(page, "new URLSearchParams(location.hash.slice(1)).get('part')==='MEC-011'", 'transport link lost its focus part');
    await enter();
    expect(JSON.stringify(await job()) === JSON.stringify(suspended), 'a context link erased the suspended job');
    await page.reload({until: 'load'});
    await waitFor(page, 'window.portableTapePlayer?.snapshot().ready && !window.portableTapePlayer.snapshot().bench', 'reload did not return to the player');
    await enter();
    const fresh = await job();
    expect(!fresh.completed.length && !fresh.progress, 'reload kept the teardown');
    await page.done();
  },
  async opens(url, protocol) {
    const page = await open(url);
    await until(page, s => s.render?.draws > 0 && s.render.triangles > 0, 'the model is never drawn');
    await page.press('button[data-drawer=parts]');   // Parts reads every part, so every geometry file loads
    const s = await until(page, s => ['exterior', 'cassette', 'mechanism', 'electronics'].every(n => s.loaded.includes(n)), 'not every geometry file loads', 240);
    expect(!s.packageErrors.length, 'a geometry file failed: ' + s.packageErrors.join('; '));
    expect(!page.log.errors.length, 'the page threw: ' + page.log.errors[0]?.split('\n')[0]);
    expect(!page.log.console.some(l => l.startsWith('error')), 'the console shows an error: ' + page.log.console.find(l => l.startsWith('error')));
    expect(!page.log.failed.length, 'a request failed: ' + JSON.stringify(page.log.failed[0]));
    const origin = protocol === 'hosted' ? new URL(url).origin : 'file:', outside = page.log.requests.filter(u => !/^(blob|data):/.test(u) && !u.startsWith(origin));
    expect(!outside.length, 'the page reached outside its own folder: ' + outside[0]);
    expect(!s.diagnostics.violations.length && !s.diagnostics.errors.length, 'the page broke its own content rules: ' + JSON.stringify([...s.diagnostics.violations, ...s.diagnostics.errors][0]));
    expect(Array.isArray(s.diagnostics.integrityNotChecked), 'the page does not say whether it checked its geometry files');
    expect(!s.diagnostics.integrityNotChecked.length, 'a geometry file was loaded without its integrity check: ' + s.diagnostics.integrityNotChecked.join(', '));
    await page.press('#closeDrawer');
    if (protocol === 'file') await page.screenshot(path.join(out, 'desktop.png'));
    await page.done();
  },
  async rows(url) {
    const page = await open(url);
    const measure = () => page.evaluate(`(()=>{const line=bar=>{const items=[],walk=el=>{for(const c of el.children){const st=getComputedStyle(c);if(st.display==='contents'){walk(c);continue}if(st.position!=='absolute'&&c.getClientRects().length)items.push(c)}};walk(bar);
      const mids=items.map(c=>{const r=c.getBoundingClientRect();return r.top+r.height/2});return {spread:Math.max(...mids)-Math.min(...mids),overflow:bar.scrollWidth-bar.clientWidth}};
      return {top:line(document.querySelector('header')),bottom:line(document.querySelector('footer')),page:document.documentElement.scrollWidth-innerWidth,stage:document.getElementById('stage').offsetHeight/innerHeight}})()`);
    for (const [w, h] of [[1440, 900], [1180, 760], [1000, 720], [939, 700], [900, 700], [768, 1024], [640, 800], [520, 800], [390, 844], [320, 640]]) {
      await page.viewport(w, h); await frames(page);
      const m = await measure();
      for (const row of ['top', 'bottom']) expect(m[row].spread < 4 && m[row].overflow <= 1, `${w} px wide: the ${row} row does not fit on one line`);
      expect(m.page <= 1, `${w} px wide: the page scrolls sideways`);
      expect(m.stage > .5, `${w} px wide: the model has only ${Math.round(m.stage * 100)}% of the height`);
      if (w < 940) {   // the sound, volume and tone are in the More menu
        await page.press('#moreControls');
        expect(await shown(page, '#volumeLeft') && await shown(page, '#tone') && await shown(page, '#audioSource') && await shown(page, '#exteriorVersion'), `${w} px wide: the More menu does not hold the sound, volume, tone and version`);
        await page.press('#moreControls');
      }
      if (w === 390) await page.screenshot(path.join(out, 'phone.png'));
    }
    await page.done();
  },
  async views(url) {
    const page = await open(url);
    for (const v of ['service', 'exploded', 'catalog', 'assembled']) {
      await page.press(`button[data-view=${v}]`);
      await until(page, s => s.state.view === v && s.render?.view === v && s.render.settled, 'the ' + v + ' view does not show', 180);
      expect(await page.disabled('button[data-mode=play]') === ['exploded', 'catalog'].includes(v), v + ': play should work only while the player is together');
      if (v === 'exploded') { expect(await shown(page, '#toggleLabels'), 'the exploded view has no Labels switch'); await page.screenshot(path.join(out, 'exploded.png')); }
    }
    await page.viewport(800, 800); await frames(page);   // in a narrow window the views are a menu
    await page.select('#viewMenu', 'exploded'); await until(page, s => s.state.view === 'exploded', 'the view menu does not change the view');
    await page.done();
  },
  async links(url, protocol) {
    // Addresses a visitor might be sent. None may break the page: the first is opened afresh, the rest are typed into the open page.
    const odd = ['context=constructor', 'context=__proto__', 'context=toString&part=NONE-000', 'context=hasOwnProperty', 'part=toString', 'part=__proto__', 'exterior=constructor', 'context=%&part=%E0%A4%A', 'context=cassette&part=constructor'];
    const page = await open(url + '#' + odd[0]);
    for (const [i, hash] of odd.entries()) {
      if (i) { await page.call(h => { location.hash = h; return true; }, hash); await frames(page); }
      const s = await look(page), last = hash === odd.at(-1);
      expect(!page.log.errors.length, 'the link #' + hash + ' makes the page throw: ' + page.log.errors[0]?.split('\n')[0]);
      expect(!s.diagnostics.errors.length, 'the link #' + hash + ' leaves an error: ' + JSON.stringify(s.diagnostics.errors[0]));
      if (!last) expect(s.state.uiMode === 'operate' && !s.state.paused && !s.state.contextKey, 'the link #' + hash + ' names nothing in the model, yet it changes the page (mode ' + s.state.uiMode + (s.state.paused ? ', paused' : '') + ')');
    }
    await until(page, s => s.state.contextKey === 'cassette', 'a real link (#context=cassette) no longer opens its group of parts');
    await page.press('#clearContext');
    await page.press('button[data-drawer=parts]');   // closes Parts, so a click works the player again
    await page.press('button[data-mode=play]'); await until(page, s => s.state.mode === 'play', 'after odd links, play does not start');
    await page.done();
    if (protocol === 'hosted') {   // the little server here must answer a malformed address, not stop
      const answer = await fetch(new URL('%E0%A4%A', url)).then(r => r.status, error => String(error.cause?.code || error));
      expect(answer === 404, 'an address with a broken % stops the walk-through\'s server (' + answer + ')');
    }
  },
  async keys(url) {
    // Keys that belong to the browser (Cmd or Ctrl with 0, minus, plus, space) must not work the viewer.
    const page = await open(url);
    await settle(page);
    await setInput(page, 'speed', .5);
    expect((await look(page)).state.speed === .5, 'the speed menu does not set the speed');
    for (const combo of ['Control+0', 'Meta+0']) { await page.key(combo); expect((await look(page)).state.speed === .5, combo.replace('Meta', 'Cmd').replace('Control', 'Ctrl') + ' resets the viewer; that key belongs to the browser'); }
    for (const combo of ['Control+Space', 'Meta+Space']) { await page.key(combo); expect(!(await look(page)).state.paused, combo.replace('Meta', 'Cmd').replace('Control', 'Ctrl') + ' pauses the viewer; that key belongs to the browser'); }
    await page.key('Space'); expect((await look(page)).state.paused, 'Space does not pause');
    await page.key('Space'); expect(!(await look(page)).state.paused, 'Space does not resume');
    await page.key('0'); expect((await look(page)).state.speed === 1, 'the 0 key does not reset the viewer');
    await settle(page);
    const cameraAt = () => page.evaluate(`JSON.stringify(window.portableTapePlayer.snapshot({appearance:true}).appearanceInvariant.camera.position.map(v=>+v.toFixed(3)))`);
    await page.focus('#canvas');
    const before = await cameraAt();
    for (const combo of ['Meta+Minus', 'Control+Minus', 'Meta+Shift+Equal', 'Meta+ArrowLeft', 'Alt+ArrowLeft']) await page.key(combo);
    await frames(page);
    expect(await cameraAt() === before, 'Cmd, Ctrl or Alt with minus, plus or an arrow moves the camera; those keys belong to the browser');
    await page.key('Minus'); await frames(page);
    expect(await cameraAt() !== before, 'the minus key on the model does not zoom out');
    // A held button: the state is read while the key is still down, since a press and release in one go would hide a brief change.
    await page.press('#actionsButton'); await page.focus('#hotline');
    const hold = async (code, key, modifiers) => {
      const k = {key, code, windowsVirtualKeyCode: code === 'Space' ? 32 : 13, modifiers};
      await page.send('Input.dispatchKeyEvent', {type: 'rawKeyDown', ...k});
      const held = (await look(page)).state.hotline;
      await page.send('Input.dispatchKeyEvent', {type: 'keyUp', ...k});
      return held;
    };
    for (const [code, key] of [['Space', ' '], ['Enter', 'Enter']]) {
      for (const [modifiers, name] of [[1, 'Alt'], [2, 'Ctrl'], [4, 'Cmd']]) expect(!await hold(code, key, modifiers), name + '+' + code + ' works the focused Hot Line button; that key belongs to the browser');
      expect(await hold(code, key, 0), code + ' does not hold the focused Hot Line button');
      expect(!(await look(page)).state.hotline, 'letting go of ' + code + ' does not release Hot Line');
    }
    await page.done();
  },
  async drawers(url) {
    const page = await open(url);
    for (const name of ['explore', 'parts', 'about']) {
      await page.press(`button[data-drawer=${name}]`);
      const s = await look(page);
      expect(s.drawer === name && await shown(page, `.panel[data-panel=${name}]`), name + ' does not open');
      expect(s.state.uiMode === (name === 'parts' ? 'inspect' : 'operate'), name + ': a click on the model should ' + (name === 'parts' ? 'pick a part' : 'work the player'));
      await page.press(`button[data-drawer=${name}]`);
      expect((await look(page)).drawer === '', name + ' does not close');
    }
    await page.press('button[data-drawer=about]'); await page.key('Escape');
    expect((await look(page)).drawer === '', 'Escape does not close the drawer');
    await page.done();
  },
  async power(url) {
    const page = await open(url);
    await settle(page);
    await checkToolSlider(page, false);
    await page.press('button[data-drawer=explore]');
    await page.select('#speed', '0.1');
    expect((await look(page)).state.speed === .1, 'slow motion does not set the drive speed');
    await page.select('#speed', '1');
    await page.press('[data-step=tapePosition][data-by="30"]');
    const cue = (await look(page)).state;
    expect(near(cue.tapePosition * cue.tapeDuration, 30, .01), 'the tape did not cue to 30 seconds');
    await page.press('#closeDrawer');
    await page.press('button[data-mode=play]');
    const musicPlaying = s => s.audio.state === 'playing' && s.audio.music.playing;
    const running = await until(page, s => s.state.powerSource === 'AA' && musicPlaying(s), 'playback did not start on battery power');
    await page.press('#seeTransport');
    await until(page, s => s.state.contextKey === 'transport' && s.state.tapePosition > running.state.tapePosition && s.audio.state === 'playing', 'exposing the drive interrupted the tape');
    const cutaway = await until(page, s => s.controls['CTL-01']?.inFrustum && s.loaded.includes('mechanism') && s.loaded.includes('electronics'), 'no FF cap in the cutaway');
    expect(cutaway.state.uiMode === 'operate', 'the cutaway prevents operating the keys');
    await frames(page);
    const ff = (await look(page)).controls['CTL-01'];
    // Look for an exposed point on the cap. Its projected centre can
    // coincide with an edge of the linkage at some viewport heights.
    let press;
    for (const [dx,dy] of [[0,0],[1,0],[4,0],[0,4],[-4,0],[0,-4]]) {
      const point = {x:ff.x+dx,y:ff.y+dy};
      if (/CUE.*hold/i.test(await hintAt(page,point))) { press = point; break; }
    }
    expect(press, 'the FF cap cannot start Cue in the cutaway');
    await checkWindHold(page, 'ff', press);
    await page.press('#showAll');
    await until(page, s => !s.state.contextKey && s.state.mode === 'play', 'closing the drive stopped playback');
    // A long CUE hold on a slow renderer can wind beyond the recording.
    // Start the power handoff on recorded tape and leave its position alone through DC IN.
    await setInput(page, 'tapePosition', 0);
    await until(page, s => s.state.powerSource === 'AA' && musicPlaying(s), 'music did not resume on AA after cueing to the start');
    await page.press('#actionsButton');
    await page.press('#cells');
    const stop = await until(page, s => !s.state.powerSource && s.audio.state !== 'playing' && !s.audio.music.playing, 'battery removal did not stop playback');
    await frames(page);
    const idle = await look(page);
    expect(idle.state.mode === 'play' && idle.state.tapePosition === stop.state.tapePosition && idle.phase === stop.phase, 'the key, tape or motor changed without power');
    await page.select('[data-plug=adapter]', 'DC IN');
    await until(page, s => s.state.powerSource === 'DC IN' && s.state.tapePosition > idle.state.tapePosition && musicPlaying(s), 'DC power did not resume playback');
    await page.done();
  },
  async transport(url) {
    const page = await open(url);
    await setInput(page, 'tapePosition', .5);
    await page.press('button[data-mode=play]');
    const a = await until(page, s => s.state.mode === 'play', 'play does not start');
    await until(page, s => s.phase !== a.phase && s.state.tapePosition > a.state.tapePosition, 'play starts but nothing turns');
    for (const mode of ['ff', 'rew']) await checkWindHold(page, mode);
    const stop = async () => {
      await page.press('#eject');
      await until(page, s => s.state.mode === 'stop' && s.render?.mode === 'stop' && !s.render.stopCycle, 'STOP did not release the key');
    };
    await stop();
    for (const [mode, end] of [['ff', 1], ['rew', 0]]) {
      await setInput(page, 'tapePosition', end ? .999 : .001);
      await page.press(`button[data-mode=${mode}]`);
      const atEnd = await until(page, s => s.state.tapePosition === end, mode + ' did not reach the tape end');
      expect(atEnd.state.mode === mode && !atEnd.state.cue, mode + ' released automatically at the tape end');
      const running = await until(page, s => s.phase !== atEnd.phase, 'the drive stopped before STOP');
      expect(running.state.mode === mode && running.state.tapePosition === end, mode + ' did not stay latched');
      await stop();
    }
    await page.done();
  },
  async cassette(url, protocol) {
    const page = await open(url);
    await setInput(page, 'tapePosition', .42);
    await openBay(page);
    await page.media({reducedMotion:'no-preference'});
    // Observe every rendered transition, including short ones between test polls.
    await page.call(() => {
      const stage = document.getElementById('stage');
      let previous = 'loaded';
      window.seatings = [];
      window.earlyReturn = false;
      new MutationObserver(() => {
        const r = JSON.parse(stage.dataset.test);
        if (['aligning','seating'].includes(r.cassettePhase) && (!r.doorOpen || r.media !== 'removed')) window.earlyReturn = true;
        if (r.media === 'loaded' && previous === 'removed') window.seatings.push(r.doorOpen);
        previous = r.media;
      }).observe(stage, {attributes:true, attributeFilter:['data-test']});
    });
    await takeOut(page);
    await settle(page);
    await checkCassette(page, 'detailed');
    if (protocol === 'file') await page.screenshot(path.join(out, 'cassette.png'));
    const before = await cameraPose(page);
    const miss = await toScreen(page, [0,54,14]);   // fixed upper panel
    await drag(page, (await look(page)).controls['MEDIA-001'], miss);
    await atRest(page);
    if (protocol === 'file') await page.screenshot(path.join(out, 'cassette-miss.png'));
    expect(await cameraPose(page) === before && (await look(page)).state.door, 'miss rotated the player or closed the lid');
    // Passing the threshold counts even if the pointer doubles back.
    const start = (await look(page)).controls['MEDIA-001'];
    await mouse(page, 'mousePressed', start, true);
    await mouse(page, 'mouseMoved', {x:start.x+9, y:start.y}, true);
    await mouse(page, 'mouseReleased', start);
    await frames(page); await atRest(page);
    await page.send('Emulation.setTouchEmulationEnabled', {enabled:true, maxTouchPoints:2});
    for (const finger of [false, true]) {
      if (finger) {
        await page.select('#cassetteVariant', 'original');
        await page.select('#projection', 'orthographic');
        await page.viewport(390,844); await frames(page);
        await checkCassette(page, 'portrait after resize');
        if (protocol === 'file') await page.screenshot(path.join(out, 'cassette-phone.png'));
      }
      for (const closed of [true, false]) {
        if (closed) {
          await clickAt(page, await lidSpot(page));
          await until(page, s => !s.state.door && !s.render.doorOpen && resting(s), 'closing the empty lid lost the cassette');
          if (!finger) await settle(page);
        }
        const to = await dragToBay(page, finger);
        if (protocol === 'file' && closed && !finger) await page.screenshot(path.join(out, 'cassette-drop.png'));
        if (finger) await touch(page, 'touchEnd');
        else await mouse(page, 'mouseReleased', to);
        const s = await seated(page);
        if (protocol === 'file' && closed && !finger) await page.screenshot(path.join(out, 'cassette-inserted.png'));
        expect(s.state.tapePosition === .42 && s.state.cassetteVariant === (finger ? 'original' : 'refined'), 'drop changed tape or style');
        if (!finger && closed) {
          await page.media({reducedMotion:'reduce'});
          await page.press('#eject');
          await until(page, s => s.state.media === 'ejected' && !s.render.stopCycle, 'EJECT did not leave the cassette raised');
        }
        await takeOut(page);
      }
    }
    // A touch tap, a mouse tap at the exact threshold and both keyboard activations.
    await touch(page, 'touchStart', (await look(page)).controls['MEDIA-001']);
    await touch(page, 'touchEnd'); await seated(page);
    await takeOut(page);
    const shell = (await look(page)).controls['MEDIA-001'];
    const tap = {x:Math.round(shell.x), y:Math.round(shell.y)};
    await mouse(page, 'mousePressed', tap, true);
    await mouse(page, 'mouseReleased', {x:tap.x+3,y:tap.y+4});
    await seated(page);
    for (const key of ['Space','Enter']) {
      await takeOut(page);
      await page.focus('#canvas'); await page.key('Minus'); await page.key('ArrowLeft'); await page.key('Home');
      await checkCassette(page, 'Home in ' + (await look(page)).state.projection);
      await page.key('Tab');
      expect(await page.evaluate('document.activeElement.id === "insertCassette"'), 'Tab cannot reach Insert cassette');
      await page.key(key); await seated(page);
      expect(await page.evaluate('document.activeElement.id === "canvas"'), key + ' did not restore stage focus');
      if (key === 'Space') await page.select('#projection', 'perspective');
    }
    expect(await page.evaluate('!earlyReturn && seatings.length === 8 && seatings.every(Boolean)'), 'early or duplicate seating, or a missing insertion');
    expect(!await shown(page, '#actionsMenu') && !page.log.errors.length, 'direct insertion opened Actions or threw');
    await page.done();
  },
  async cassetteCancel(url, protocol) {
    const page = await open(url);
    await openBay(page); await takeOut(page);
    await page.press('button[data-drawer=explore]'); await page.press('[data-angle=front]'); await page.press('#closeDrawer');
    await checkCassette(page, 'front');
    const front = await atRest(page);
    expect(Math.abs(front.render.cassetteOffset[0]) > 64, 'the resting cassette covers the bay from the front');
    if (protocol === 'file') await page.screenshot(path.join(out, 'cassette-front.png'));
    await clickAt(page, front.controls['EXT-030']);
    await until(page, s => !s.state.door && resting(s), 'could not close the lid from the front');
    const drop = await dragToBay(page);
    expect((await look(page)).render.cassetteOffset[2] > 15, 'dragged tape is hidden under the closed lid');
    await mouse(page, 'mouseReleased', drop); await seated(page); await takeOut(page);
    await page.focus('#canvas');
    await page.call(() => document.addEventListener('pointerdown', e => { window.grabId = e.pointerId; }, true));
    const before = await cameraPose(page);
    for (const cancel of ['Escape', 'blur', 'hidden', 'capture', 'second touch', 'touchCancel']) {
      const finger = cancel.includes('touch');
      if (finger) await page.send('Emulation.setTouchEmulationEnabled', {enabled:true, maxTouchPoints:2});
      const at = await dragToBay(page, finger);
      if (cancel === 'second touch') await touch(page, 'touchStart', at, {x:at.x+35,y:at.y});
      if (cancel === 'Escape') await page.key('Escape');
      if (cancel === 'blur') await page.evaluate("window.dispatchEvent(new Event('blur'))");
      if (cancel === 'hidden') await page.call(() => {
        Object.defineProperty(document, 'hidden', {value:true, configurable:true});
        document.dispatchEvent(new Event('visibilitychange'));
        delete document.hidden;
        document.dispatchEvent(new Event('visibilitychange'));
      });
      if (cancel === 'capture') {
        await page.evaluate("document.getElementById('canvas').releasePointerCapture(grabId)");
        await mouse(page, 'mouseMoved', {x:at.x+1,y:at.y}, true);
      }
      if (finger) await touch(page, cancel === 'touchCancel' ? 'touchCancel' : 'touchEnd');
      else await mouse(page, 'mouseReleased', at);
      await frames(page); await atRest(page);
      expect(await cameraPose(page) === before && (await look(page)).state.door, cancel + ' did not cancel cleanly');
    }
    // A mouse and a touch each have a primary pointer. Their native clicks
    // can operate a real button even after cancelling pointerdown and up.
    const play = 'button[data-mode=play]';
    for (const finger of [true,false]) {
      const at = await dragToBay(page, finger);
      if (finger) {
        await page.press(play);
        await touch(page, 'touchEnd');
      } else {
        const button = await page.call(selector => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return {x:r.left+r.width/2,y:r.top+r.height/2};
        }, play);
        await touch(page, 'touchStart', button); await touch(page, 'touchEnd');
        await mouse(page, 'mouseReleased', at);
      }
      const s = await atRest(page);
      expect(s.state.mode === 'stop' && await cameraPose(page) === before, 'a second pointer started PLAY or moved the camera');
    }
    await page.press(play);
    await until(page, s => s.state.mode === 'play', 'fresh PLAY press blocked after cancellation');
    await page.press('#eject');
    await until(page, s => s.state.mode === 'stop' && !s.render.stopCycle, 'STOP failed after cancellation');
    const at = await dragToBay(page);
    await page.click('#seeTransport'); await mouse(page, 'mouseReleased', at);
    await until(page, s => s.state.contextKey === 'transport' && !s.render.cassetteTarget, 'drag leaked into the transport cutaway');
    expect(!await shown(page, '#insertCassette'), 'cutaway offers insertion');
    await page.press('#showAll'); await atRest(page);
    // Start two commands in the same task to reverse before even a very fast first frame.
    await clickAt(page, (await look(page)).controls['EXT-030']);
    await until(page, s => !s.state.door && !s.render.doorOpen, 'the lid did not close');
    await page.media({reducedMotion:'no-preference'});
    for (const next of ['#door', 'button[data-view=exploded]']) {
      const opening = await page.call(selector => {
        document.getElementById('insertCassette').click();
        const open = portableTapePlayer.snapshot().state.door;
        document.querySelector(selector).click();
        return open;
      }, next);
      expect(opening, 'inserting did not open the lid');
      await settle(page);
      const s = await look(page);
      expect(s.state.media === 'removed' && !s.render.cassetteTarget, 'interruption left a pending insertion');
      if (next === '#door') expect(!s.state.door, 'manual reversal failed');
      else expect(s.state.view === 'exploded' && !await shown(page, '#insertCassette'), 'insertion active in exploded view');
    }
    await page.media({reducedMotion:'reduce'});
    await page.press('button[data-view=assembled]'); await atRest(page);
    await page.press('button[data-drawer=parts]');
    expect(!await shown(page, '#insertCassette'), 'inspection offers insertion');
    await page.press('#closeDrawer'); await atRest(page);
    await page.press('button[data-view=service]');
    expect(!await shown(page, '#insertCassette'), 'opened-up view offers insertion');
    await page.press('button[data-view=assembled]'); await atRest(page);
    await page.press('#takeApart');
    await until(page, s => s.bench?.step === 'trim', 'bench did not open with cassette out');
    expect(!await shown(page, '#insertCassette'), 'bench offers insertion');
    await page.press('#benchExit'); await atRest(page);
    const resetAt = await dragToBay(page);
    await page.click('#reset'); await mouse(page, 'mouseReleased', resetAt); await frames(page);
    const reset = await look(page);
    expect(!reset.state.door && reset.state.media === 'loaded' && !reset.render.cassetteTarget, 'reset left an active drag');
    const p = reset.controls['EXT-030'], home = await cameraPose(page);
    await drag(page, p, {x:p.x+50,y:p.y+35});
    expect(await cameraPose(page) !== home, 'orbit did not resume');
    await page.press('#fitCamera'); await frames(page);
    await openBay(page); await takeOut(page);
    await page.press('button[data-drawer=explore]'); await page.press('#tour');
    await until(page, s => s.state.uiMode === 'tour', 'tour did not begin with cassette out');
    expect(!await shown(page, '#insertCassette'), 'tour offers insertion');
    await page.press('#tour');
    expect((await look(page)).state.uiMode === 'operate', 'tour did not return control');
    await page.done();
  },
  async cassetteLoad(url) {
    // Hold the optional file until the visitor has taken out the original shell.
    let pending;
    const page = await open(url, {until:'dom', before:p => p.route('geometry/cassette/cassette.js', r => { pending = r; })});
    await openBay(page, {waitForDetail:false});
    const before = await takeOut(page);
    expect(pending && !before.loaded.includes('cassette'), 'the detailed shell was already loaded');
    await checkCassette(page, 'before detail loads');
    await pending.continue();
    const after = await until(page, s => s.loaded.includes('cassette') && resting(s), 'detail did not load at rest');
    expect(after.state.cassetteVariant === 'refined' && after.render.cassetteOffset.every((x,i) => x === before.render.cassetteOffset[i]),
      'loading the detailed cassette moved the resting shell');
    await checkCassette(page, 'after detail loads');
    // From behind the player the projected bay is blocked by the back cover.
    await page.press('button[data-drawer=explore]'); await page.press('[data-angle=back]'); await page.press('#closeDrawer');
    await checkCassette(page, 'rear');
    const over = await toScreen(page, [-8,-7,5]);
    await mouse(page, 'mousePressed', (await look(page)).controls['MEDIA-001'], true);
    await mouse(page, 'mouseMoved', over, true); await frames(page);
    const drag = await look(page);
    expect(drag.render.cassettePhase === 'dragging' && !drag.render.cassetteTarget, 'the blocked bay accepted a drop through the back');
    await mouse(page, 'mouseReleased', over); await atRest(page);
    await clickAt(page, (await look(page)).controls['MEDIA-001']); await seated(page);
    expect(!page.log.errors.length, 'late cassette load raised a browser error');
    await page.done();
  },
  async cassetteEject(url) {
    const page = await open(url);
    await openBay(page);
    await setInput(page, 'speed', .05);
    await page.press('#eject');
    await until(page, s => s.state.media === 'ejected' && s.render.stopCycle === 'eject', 'no raised cassette during slow eject');
    await page.focus('#canvas'); await page.key('Space');
    const raised = await look(page);
    expect(raised.state.paused && raised.render.ejectTravel > 0 && raised.render.stopCycle === 'eject', 'missed the active stroke');
    await takeOut(page);
    await clickAt(page, (await look(page)).controls['MEDIA-001']);
    await seated(page);
    for (const paused of [true, false]) {
      if (!paused) { await page.focus('#canvas'); await page.key('Space'); }
      await frames(page);
      const s = await look(page);
      expect(s.state.paused === paused && !s.render.stopCycle && !s.render.ejectTravel && s.render.doorOpen &&
        s.state.media === 'loaded', 'a previous eject outlived manual seating');
      expect(await page.call(() => {
        const media = portableTapePlayer.snapshot().parts.filter(p => p.id.startsWith('MEDIA-'));
        return media.length === 6 && media.every(p => {
          const seat = portableTapePlayerData.model.meta.parts.find(m => m.id === p.id).poses.stop[0];
          return p.visible && p.position.every((v,i) => Math.abs(v - seat[i]) < .001);
        });
      }), 'a cassette part rose off its seat after insertion');
    }
    await page.done();
  },
  async cassettePlay(url) {
    const page = await open(url);
    await openBay(page);
    await setInput(page, 'volumeRight', .2);
    for (const mode of ['play','paused','ff','rew']) {
      const paused = mode === 'paused', key = paused ? 'play' : mode;
      const position = key === 'play' ? .03 : .5;   // within the music, or mid-side to wind
      await setInput(page, 'tapePosition', position);
      await page.press('button[data-mode=' + key + ']');
      await until(page, s => s.state.mode === key && s.state.tapePosition !== position && (key !== 'play' || s.audio.music.playing), mode + ' did not start');
      if (paused) { await page.focus('#canvas'); await page.key('Space'); }
      const out = await takeOut(page);
      if (!paused) await until(page, s => s.phase !== out.phase, 'empty shaft stopped in ' + mode);
      await frames(page);
      const still = await look(page);
      expect(still.state.tapePosition === out.state.tapePosition && !still.audio.music.playing && still.audio.state !== 'playing',
        'tape or audio ran while removed in ' + mode);
      await clickAt(page, still.controls['MEDIA-001']);
      const back = await seated(page);
      expect(back.state.mode === key && back.state.paused === paused && back.state.volumeRight === .2 && back.state.audioSource === 'music',
        'insertion changed settings in ' + mode);
      if (paused) expect(back.state.tapePosition === out.state.tapePosition && !back.audio.music.playing, 'insertion unpaused PLAY');
      else await until(page, s => s.state.tapePosition !== out.state.tapePosition && (key !== 'play' || s.audio.music.playing), mode + ' did not resume');
      await page.press('#eject');
      await until(page, s => s.state.mode === 'stop' && !s.render.stopCycle, 'STOP failed after ' + mode);
    }
    // Empty PLAY cannot trip the end stop until the cassette is seated.
    await setInput(page, 'tapePosition', 1);
    await takeOut(page);
    await page.press('button[data-mode=play]');
    await until(page, s => s.state.mode === 'play' && resting(s), 'empty PLAY failed at the end of the side');
    await clickAt(page, (await look(page)).controls['MEDIA-001']);
    await seated(page);
    await until(page, s => s.state.mode === 'stop' && s.state.tapePosition === 1 && !s.audio.music.playing,
      'PLAY did not stop at the end of the reinserted side');
    // Power failure with the key down must survive an entire round trip.
    await setInput(page, 'tapePosition', .03);
    await page.press('#actionsButton'); await page.press('#cells'); await page.key('Escape');
    await until(page, s => !s.state.powerSource, 'AA power did not disconnect');
    await page.press('button[data-mode=play]');
    await takeOut(page);
    await clickAt(page, (await look(page)).controls['MEDIA-001']);
    const back = await seated(page);
    expect(!back.state.powerSource && back.state.mode === 'play' && back.state.tapePosition === .03 && !back.audio.music.playing,
      'unpowered seating changed playback or key selection');
    await page.done();
  },
  async looseItems(url) {
    const page = await open(url, {width:1024, height:768});
    const explore = async () => {
      if (!await shown(page, '[data-angle=side]')) await page.press('button[data-drawer=explore]');
    };
    const layout = async label => {
      const conflict = await page.call(() => {
        const box = id => document.getElementById(id).getBoundingClientRect();
        const stage = box('stage'), canvas = box('canvas');
        if (['left','right','top','bottom'].some(k => Math.abs(stage[k] - canvas[k]) > 1)) return 'canvas changed size';
        const visible = [];
        for (const id of ['status','insertCells','batteryHint','insertCassette','cassetteHint','controlHint']) {
          const r = box(id);
          if (!r.width || !r.height) continue;
          for (const [other,b] of visible) {
            if (r.left < b.right && b.left < r.right && r.top < b.bottom && b.top < r.bottom) return id + ' overlaps ' + other;
          }
          visible.push([id,r]);
        }
      });
      expect(!conflict, label + ': ' + conflict);
    };
    await explore(); await page.press('[data-angle=back]'); await settle(page);
    await page.press('#actionsButton'); await page.press('#cells');
    await until(page, cellsResting, 'the batteries did not come to rest in Back');
    await page.key('Escape');
    await explore(); await settle(page);
    const at = await checkCells(page, 'Back with Explore open');
    await hintAt(page, at); await layout('Back with Explore open');
    await page.press('[data-angle=side]'); await page.press('#closeDrawer'); await settle(page);
    await checkCells(page, 'Side');
    await explore(); await page.press('[data-angle=front]'); await page.press('#closeDrawer'); await settle(page);
    await page.press('#actionsButton'); await page.press('#cassette');
    const s = await until(page, s => resting(s) && cellsResting(s), 'both items should rest beside the player');
    await page.key('Escape');
    expect([...s.render.cassetteOffset,...s.render.cellsOffset].every(v => Number.isFinite(v) && Math.abs(v) < 500),
      'Front sent a loose item beyond the player');
    for (const [width,height] of [[1280,800],[390,844]]) {
      const label = 'Both removed at ' + width;
      await page.viewport(width,height); await frames(page); await settle(page);
      await checkCassette(page, label); await checkCells(page, label); await layout(label);
    }
    await page.done();
  },
  async actions(url) {
    const page = await open(url);
    await page.press('#actionsButton'); expect(await shown(page, '#actionsMenu'), 'the Actions menu does not open');
    const step = async (selector, test, what) => { await page.press(selector); return until(page, test, what); };
    await step('#door', s => s.state.door, 'Open cassette door does not open it');
    expect(await text(page, 'door') === 'Close cassette door', 'the door item does not say what it will do next');
    await step('#door', s => !s.state.door, 'Close cassette door does not close it');
    await step('#cassette', s => s.state.door && resting(s), 'Remove cassette does not open the door and take the cassette out');
    await step('#cassette', s => s.state.media === 'loaded', 'Put cassette in does not put it back');
    await step('#door', s => !s.state.door, 'the door does not close again');
    expect((await look(page)).state.powerSource === 'AA', 'the player must start with its AA cells installed');
    await step('#cells', s => s.state.batteryOpen && !s.state.powerSource && cellsResting(s), 'Remove batteries must open the cover, cut power and set the cells beside the player');
    await step('#cells', s => s.state.cells && s.state.powerSource === 'AA' && s.render.cellsPhase === 'idle', 'Put batteries in must restore AA power');
    await step('#batteryDoor', s => !s.state.batteryOpen, 'Close battery cover does not close it');
    const before = (await look(page)).visible;
    await step('#accessories', s => s.state.accessories && s.visible > before, 'Show accessories shows nothing');
    for (const [key, value] of [['headphones', 'A'], ['headphones', 'B'], ['adapter', 'DC IN'], ['headphones', 'out'], ['adapter', 'out']]) {
      await page.select(`select[data-plug=${key}]`, value); await until(page, s => s.state[key] === value, `the ${key} do not go to ${value}`);
    }
    await step('#accessories', s => !s.state.accessories, 'Hide accessories does not hide them');
    const box = await page.call(() => { const r = document.getElementById('hotline').getBoundingClientRect(); return {x: r.left + r.width / 2, y: r.top + r.height / 2}; });
    await mouse(page, 'mouseMoved', box); await mouse(page, 'mousePressed', box, true); await frames(page);
    expect((await look(page)).state.hotline, 'holding Hot Line does not press it');
    await mouse(page, 'mouseReleased', box); await frames(page);
    expect(!(await look(page)).state.hotline, 'letting go of Hot Line does not release it');
    await page.key('Escape'); expect(!await shown(page, '#actionsMenu'), 'Escape does not close the Actions menu');
    await page.done();
  },
  async model(url) {
    // The same actions with the mouse on the model itself.
    const page = await open(url);
    await settle(page);
    let s = await look(page);
    await clickAt(page, s.controls['EXT-030']); await until(page, s => s.state.door, 'clicking the door on the model does not open it');
    await settle(page);
    await clickAt(page, (await look(page)).controls['EXT-030']); await until(page, s => !s.state.door, 'clicking the open door does not close it');
    for (const [key, socket, words] of [['headphones', 'A', 'socket A'], ['headphones', 'B', 'socket B'], ['adapter', 'DC IN', 'DC IN']]) {
      await page.press('button[data-view=assembled]'); await settle(page);
      const {seated, mouth, grip} = await plugPoints(page, key, socket);
      let at = null;   // the socket's opening, found between where the plug's tip ends and where it starts
      for (const f of [0, .2, .4, .6, .8]) {
        const p = await toScreen(page, seated.map((v, i) => v + (mouth[i] - v) * f));
        if ((await hintAt(page, p)).includes(words)) { at = p; break; }
      }
      expect(at, `the model does not offer to plug the ${key} into ${socket}`);
      await clickAt(page, at); await until(page, s => s.state[key] === socket, `clicking ${socket} on the model does not plug the ${key} in`);
      await settle(page);
      const g = await toScreen(page, grip);
      await offers(page, g, /out/, `the ${key} plug does not offer to come out`);
      await clickAt(page, g); await until(page, s => s.state[key] === 'out', `clicking the ${key} plug does not pull it out`);
    }
    await page.press('#actionsButton'); await page.press('#batteryDoor'); await page.key('Escape');
    await page.press('button[data-drawer=explore]'); await page.press('[data-angle=back]'); await settle(page);
    // The case is found again after each change: the view refits to take in the loose cells.
    s = await look(page);
    for (const cells of [!s.state.cells, s.state.cells]) {
      await settle(page);
      const cell = await toScreen(page, await cellPoint(page));
      await offers(page, cell, /batteries/, 'the battery case does not offer to ' + (cells ? 'take' : 'give') + ' the batteries');
      await clickAt(page, cell); await until(page, s => s.state.cells === cells && (cells ? s.render.cellsPhase === 'idle' : cellsResting(s)), 'clicking in the battery case does not move the batteries');
    }
    // Out and back the ways the cassette goes: a touch on the cells, then a tap, a drag to the open case, a drag to the
    // closed cover, a miss, Escape and the button.
    await page.send('Emulation.setTouchEmulationEnabled', {enabled:true, maxTouchPoints:2});
    const seat = async () => { await settle(page); return toScreen(page, await cellPoint(page)); };
    const touchOut = async () => { const at = await seat(); await touch(page, 'touchStart', at); await touch(page, 'touchEnd'); return checkCells(page, 'after a touch'); };
    let loose = await touchOut();
    await touch(page, 'touchStart', loose); await touch(page, 'touchEnd'); await cellsSeated(page, 'a touch on the loose batteries does not put them back');
    for (const [how, closed] of [['mouse', false], ['touch', false], ['mouse', true]]) {
      loose = await touchOut();
      if (closed) {
        await clickAt(page, (await look(page)).controls['EXT-040']);
        await until(page, s => !s.state.batteryOpen && s.render.batteryProgress === 0 && cellsResting(s), 'closing the empty cover lost the batteries');
        await settle(page);
      }
      const to = closed ? (await look(page)).controls['EXT-040'] : await seat();
      if (how === 'touch') { await touch(page, 'touchStart', loose); await touch(page, 'touchMove', to); }
      else { await mouse(page, 'mousePressed', loose, true); await mouse(page, 'mouseMoved', to, true); }
      await frames(page);
      const now = await look(page);
      expect(now.render.cellsPhase === 'dragging' && now.render.cellsTarget && await shown(page, '#batteryOutline'),
        how + ' drag did not highlight the ' + (closed ? 'closed cover' : 'open case'));
      if (how === 'touch') await touch(page, 'touchEnd'); else await mouse(page, 'mouseReleased', to);
      await cellsSeated(page, how + ' drop on the ' + (closed ? 'closed cover' : 'open case') + ' does not put the batteries in');
      expect((await look(page)).state.batteryOpen, 'the cover must stay open after the batteries go in');
    }
    loose = await touchOut();
    const before = await cameraPose(page);
    await drag(page, loose, await toScreen(page, [0, 54, -14]));   // the fixed upper back panel
    loose = await checkCells(page, 'after a miss');
    expect(await cameraPose(page) === before, 'a missed drop moved the camera');
    const over = await seat();   // found before the grab: a drag never settles
    await mouse(page, 'mousePressed', loose, true); await mouse(page, 'mouseMoved', over, true); await frames(page);
    expect((await look(page)).render.cellsTarget, 'the drag before Escape did not reach the case');
    await page.key('Escape'); await mouse(page, 'mouseReleased', loose);
    loose = await checkCells(page, 'after Escape');
    await page.focus('#insertCells'); await page.key('Enter');
    await cellsSeated(page, 'Insert batteries does not put them back');
    expect(await page.evaluate('document.activeElement.id === "canvas"'), 'Insert batteries did not return focus to the model');
    expect(!await shown(page, '#insertCells'), 'Insert batteries stays after insertion');
    await page.send('Emulation.setTouchEmulationEnabled', {enabled:false});
    // Sony's own controls: from the close-up, the play key and a volume grip.
    await page.select('#controlCamera', 'transport'); await settle(page);
    s = await look(page);
    await clickAt(page, s.controls['CTL-03']); await until(page, s => s.state.mode === 'play', 'pressing play on the model does not play');
    const [a, b] = s.controls['CTL-05'].axis, along = f => ({x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f});
    let grip = null;   // the grip's visible knob, found along its travel
    for (const f of [0, .15, .3, .45, .6]) if (/drag/.test(await hintAt(page, along(f)))) { grip = f; break; }
    expect(grip !== null, 'the left volume grip does not offer to be dragged');
    await drag(page, along(grip), along(grip + .35));
    s = await look(page);
    expect(!near(s.state.volumeLeft, .5, .01), 'dragging the left volume grip does not change the volume');
    expect(near(+await page.evaluate(`document.getElementById('volumeLeft').value`), s.state.volumeLeft, .011), 'the left volume menu does not follow the grip');
    await page.done();
  },
  async sound(url) {
    const page = await open(url);
    let s = await look(page);
    expect(await page.evaluate(`document.getElementById('audioSource').value`) === 'music' && s.state.audioEnabled, 'the page does not open with the music chosen');
    await page.press('button[data-mode=play]');   // the first press starts the sound
    await until(page, s => s.audio.state === 'playing' && s.audio.music.playing, 'pressing play does not play the music');
    await page.select('#audioSource', 'tone'); await until(page, s => s.audio.state === 'playing' && /test signal/.test(s.audio.message), 'the test tone does not play');
    await setInput(page, 'volumeRight', .2); await page.select('#tone', 'low');
    s = await look(page);
    expect(near(s.state.volumeRight, .2, 1e-9) && s.state.tone === 'low', 'the volume menu or the tone choice does not reach the player');
    await page.select('#audioSource', 'music');
    await page.press('button[data-drawer=explore]'); await page.press('#reset');
    expect((await look(page)).state.audioEnabled && await page.evaluate(`document.getElementById('audioSource').value`) === 'music', 'Reset changes the sound choice');
    await page.select('#audioSource', 'mute'); await until(page, s => !s.state.audioEnabled && s.audio.state === 'off', 'Mute does not silence it');
    await page.done();
  },
  async parts(url) {
    const page = await open(url);
    await page.press('button[data-drawer=parts]');
    await checkPartsList(page);
    await page.fill('#search', '8-835-008-11');
    await waitFor(page, `/8-835-008-11/.test(document.getElementById('serviceResults').textContent)`, 'searching for a Sony part number finds nothing');
    await page.fill('#search', 'MEC-011'); await page.press('#results button', {text: '^MEC-011 ·'});
    expect(await text(page, 'partId') === 'MEC-011', 'picking a search result does not show the part');
    await page.press('#isolate'); await until(page, s => s.state.isolate && s.visible === 1, 'Isolate part does not show the part alone');
    await page.press('#closeDrawer');
    await until(page, s => s.drawer === '' && s.state.isolate && s.visible === 1, 'closing Parts does not keep the part on its own');
    expect(await shown(page, '#showAll'), 'with Parts closed there is no way to show all parts');
    await page.press('#showAll'); await until(page, s => !s.state.isolate && s.visible > 50, 'Show all parts does not bring the rest back');
    expect(!await shown(page, '#showAll'), 'Show all parts stays after use');
    await page.done();
  },
  async fullscreen(url) {
    const page = await open(url);
    await page.press('#fullscreen');
    let m = await page.evaluate(`({solo:document.body.classList.contains('solo'),header:document.querySelector('header').getClientRects().length,stage:document.getElementById('stage').offsetHeight,h:innerHeight})`);
    expect(m.solo && !m.header && m.stage >= m.h - 1, 'full screen does not show the model alone');
    await page.key('Escape'); await frames(page);
    expect(!(await look(page)).solo, 'Escape does not leave full screen');
    await page.press('#fullscreen'); await page.press('#fullscreen');
    expect(!(await look(page)).solo, 'the X does not leave full screen');
    await page.done();
  },
  async versions(url) {
    const page = await open(url);
    const ids = await page.evaluate(`[...document.getElementById('exteriorVersion').options].map(o=>o.value)`);
    expect(ids.length === 3, 'there are not three exterior versions');
    for (const id of ids) {
      await page.select('#exteriorVersion', id); await frames(page);
      const lettering = (await look(page)).lettering;
      expect(lettering.filter(line => line.startsWith('EXT-010 ') && line.endsWith(' shown')).length === 1, id + ': rear lettering missing or doubled');
      const wrong = lettering.filter(line => { const [, versions, state] = line.split(' '); return versions.split('+').includes(id) !== (state === 'shown'); });
      expect(!wrong.length, id + ': the wrong lettering shows: ' + wrong.slice(0, 3).join(', '));
    }
    await page.done();
  },
  async tour(url) {
    const page = await open(url);
    await page.press('button[data-drawer=explore]'); await page.press('#tour');
    await until(page, s => s.state.tour === 0 && s.state.uiMode === 'tour', 'the tour does not start');
    expect(await shown(page, '#story') && await shown(page, '#tourNext'), 'the tour shows no caption');
    await page.press('#tourNext'); await until(page, s => s.state.tour === 1, 'Next does not move the tour on');
    await page.press('#tour'); await until(page, s => s.state.tour === -1 && s.state.uiMode === 'operate', 'End tour does not end it');
    expect(!await shown(page, '#story'), 'the caption stays after the tour');
    await page.done();
  },
  async themeButton(url, protocol) {
    const page = await open(url), toggle = 'header button#theme-toggle';
    const check = async (preference, resolved = preference) => {
      const label = resolved === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
      await waitFor(page, `(() => {
        const root = document.documentElement, button = document.querySelector('${toggle}');
        const visible = icon => button.querySelector('.theme-' + icon).getClientRects().length > 0;
        return button && !button.disabled && button.tabIndex >= 0 && button.title === '${label}' &&
          visible('moon') === ${resolved === 'light'} && visible('sun') === ${resolved === 'dark'} &&
          button.getAttribute('aria-label') === button.title && document.getElementById('theme-select').value === '${preference}' &&
          (root.dataset.theme || 'system') === '${preference}' && getComputedStyle(root).getPropertyValue('--theme-resolved').trim() === '${resolved}';
      })()`, `Theme button, selector and colours disagree for ${preference} (${resolved})`, 15);
    };
    const picture = async name => {
      if (protocol !== 'file') return;
      await mouse(page, 'mouseMoved', {x:5, y:150});
      await frames(page);
      await page.screenshot(path.join(out, 'theme-' + name + '.png'));
    };
    await settle(page);
    await check('system', 'light'); await picture('light');
    await page.press(toggle); await check('dark'); await picture('dark');
    await page.focus(toggle);
    await page.key('Enter'); await check('light');
    await page.key('Space'); await check('dark');
    expect(!(await look(page)).state.paused, 'Space on the theme button paused the player');
    await page.select('#theme-select', 'system'); await check('system', 'light');
    await page.media({colorScheme:'dark'}); await check('system', 'dark');
    await page.press(toggle); await check('light');
    await page.select('#theme-select', 'dark'); await check('dark');
    await page.media({colorScheme:'light'}); await check('dark');
    for (const [width, height] of [[390,844], [320,640]]) {
      await page.viewport(width, height); await frames(page);
      expect(await page.call(selector => {
        const header = document.querySelector('header'), button = document.querySelector(selector);
        const r = button.getBoundingClientRect(), bar = header.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= innerWidth && r.top >= bar.top && r.bottom <= bar.bottom &&
          header.scrollWidth <= header.clientWidth + 1 && button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }, toggle), width + ' px wide: the theme button is clipped or covered, or the header overflows');
      await picture(width === 390 ? 'phone' : 'small');
      await page.press(toggle); await check(width === 390 ? 'light' : 'dark');
    }
    expect(!page.log.errors.length, 'theme toggle raised a browser error');
    await page.done();
  },
  async appearance(url) {
    const page = await open(url + '#part=MEC-011');
    await until(page, s => s.state.selectedId === 'MEC-011', 'the flywheel link did not select the part');
    await settle(page);
    // Sample synchronously so no playback frame can advance between the two snapshots.
    const choose = async preference => {
      const same = await page.call(value => {
        const capture = () => {
          const {appearanceInvariant, state} = portableTapePlayer.snapshot({appearance:true});
          return JSON.stringify([appearanceInvariant, state]);
        };
        const before = capture(), picker = document.getElementById('theme-select');
        picker.value = value;
        picker.dispatchEvent(new Event('change'));
        return capture() === before && (document.documentElement.dataset.theme || 'system') === value;
      }, preference);
      expect(same, 'appearance changed the selection, camera, model, sound or transport');
    };
    await choose('dark');
    await page.reload({until:'load'});
    await waitFor(page, 'window.portableTapePlayer?.snapshot().ready', 'theme reload failed');
    expect(await page.evaluate("document.documentElement.dataset.theme === 'dark'"), 'lost the explicit preference on reload');
    await page.press('button[data-drawer=explore]');
    await page.press('#reset');
    await page.press('#closeDrawer');
    expect(await page.evaluate("document.documentElement.dataset.theme === 'dark'"), 'reset changed the theme');
    await page.press('button[data-mode=play]');
    await until(page, s => s.audio.state === 'playing', 'theme test did not start the tape');
    await choose('light');
    await page.click('#eject');
    await choose('system');
    const backdrop = () => page.evaluate("getComputedStyle(document.getElementById('stage')).getPropertyValue('--stage-backdrop')");
    const light = await backdrop();
    await page.media({colorScheme:'dark'});
    await frames(page);
    expect(await backdrop() !== light, 'System did not follow the device');
    await page.done();
    const denied = await open(url, {init:["Object.defineProperty(window,'localStorage',{get(){throw new Error('unavailable')}})"]});
    await denied.select('#theme-select','dark');
    expect(await denied.evaluate("document.documentElement.dataset.theme === 'dark'"), 'storage failure blocked the theme choice');
    await denied.done();
  },
  async contrast(url) {
    for (const scheme of ['light', 'dark']) {
      const page = await open(url, {scheme});
      await contrast(page, scheme + ', the page');
      await page.press('button[data-drawer=parts]'); await page.fill('#search', 'MEC-011'); await page.press('#results button', {text: '^MEC-011 ·'});
      await contrast(page, scheme + ', a part in Parts');
      await page.press('button[data-drawer=about]'); await page.press('#actionsButton');
      await contrast(page, scheme + ', About and the Actions menu');
      await page.press('button[data-view=exploded]'); await waitFor(page, `document.getElementById('toggleLabels').getClientRects().length>0`, 'Exploded does not offer Labels');
      expect(!(await faintPressed(page)).length, scheme + ', Exploded: a pressed button is too faint to read: ' + (await faintPressed(page)).join('; '));
      if (scheme === 'dark') await page.screenshot(path.join(out, 'dark.png'));
      await page.done();
    }
  },
  async 'no-3d'(url) {
    const page = await open(url, {init: ['HTMLCanvasElement.prototype.getContext = () => null;']});
    expect(await text(page, 'loadingTitle') === '3D unavailable; parts catalog available.', 'without 3D the page does not say so');
    expect(!await shown(page, '#insertCassette') && await page.disabled('#insertCassette'), 'insertion active in graphics fallback');
    expect(!await shown(page, '#insertCells') && await page.disabled('#insertCells'), 'battery insertion active in graphics fallback');
    expect((await page.evaluate('document.body.dataset.drawer')) === 'parts' && await shown(page, '#loadingRetry'), 'without 3D the parts list is not offered');
    await page.fill('#search', 'motor');
    await waitFor(page, `document.querySelectorAll('#results .part-result').length>0`, 'without 3D the search finds nothing');
    await checkPartsList(page);
    await page.done();
  },
  async 'missing-model'(url) {
    const page = await open(url, {before: p => p.route('geometry/model.js', r => r.fail())});
    expect(await shown(page, '#loadingRetry') && await shown(page, '#masterSearch'), 'missing metadata hid the fallback catalogue');
    await checkPartsList(page);
    await page.done();
  },
  async 'missing-file'(url) {
    const page = await open(url, {before: p => p.route('geometry/mechanism.js', r => r.fail())});
    await page.press('button[data-drawer=parts]');
    await waitFor(page, `document.getElementById('loadingTitle').textContent==='3D unavailable; parts catalog available.'`, 'a missing file does not say 3D is unavailable');
    expect(await shown(page, '#loadingRetry'), 'a missing file offers no reload');
    await page.fill('#search', 'motor');
    await waitFor(page, `document.querySelectorAll('#results .part-result').length>0`, 'with a file missing the search finds nothing');
    await page.done();
  },
};
const WHERE = {delayedViews:['hosted'], 'missing-file': ['hosted'], 'missing-model': ['hosted'], cassetteLoad: ['hosted']};

// ---- run

const results = [], started = Date.now();
// Keep a valid report if a runner stops during a slow check or while closing Chrome.
function saveSummary({complete = false, running = null} = {}) {
  const passed = complete && results.length > 0 && results.every(r => r.passed);
  const seconds = +((Date.now() - started) / 1000).toFixed(1);
  const summary = {passed, complete, running, seconds, part: part === undefined ? null : Number(part), browser: browser.version, platform: process.platform + ' ' + process.arch, results};
  writeFileSync(summaryPath + '.tmp', JSON.stringify(summary, null, 1) + '\n');
  renameSync(summaryPath + '.tmp', summaryPath);
  return summary;
}
try {
  const inPart = part === undefined ? null : checksInPart(Object.keys(CHECKS), Number(part));
  for (const protocol of protocols) for (const [name, check] of Object.entries(CHECKS)) {
    if (!(WHERE[name] || ['file', 'hosted', 'offline']).includes(protocol) || (only && !only.includes(name)) || (inPart && !inPart.includes(name))) continue;
    saveSummary({running: {check: name, protocol}});
    console.log(`start ${name} ${protocol}`);
    const start = Date.now(), result = {check: name, protocol, passed: true};
    try { await check(urls[protocol], protocol); } catch (error) { result.passed = false; result.error = String(error.message || error).split('\n')[0]; }
    for (const context of contexts) await context.close();
    contexts.clear();
    result.seconds = +((Date.now() - start) / 1000).toFixed(1);
    results.push(result);
    console.log(`${result.passed ? 'ok   ' : 'WRONG'} ${name.padEnd(13)} ${protocol.padEnd(6)} ${String(result.seconds).padStart(5)} s${result.error ? '  ' + result.error : ''}`);
  }
  saveSummary();
} finally { await browser.close(); server.close(); }
const {passed, seconds} = saveSummary({complete: true});
const verdict = passed ? 'passes' : 'FAILS ' + results.filter(r => !r.passed).length + ' of';
console.log(`\nThe viewer ${verdict} ${results.length} checks in ${seconds} s (${browser.version}). Pictures and results: rebuild/build/walkthrough/.`);
process.exitCode = passed ? 0 : 1;
