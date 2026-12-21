// How the viewer's source is put together. The controllers are given what they use and never
// import the core or each other, so nothing in viewer/ depends on a module that depends on it.
// The imports are read by V8's own module parser (vm.SourceTextModule, in a child Node, which needs a flag), not by
// matching text: any quoting, any line breaks, and "export ... from" all count, and nothing in viewer/ is run.
// Each import is then resolved against the file that makes it, as a browser or Node does, so every spelling of a
// path to the same module ("./app-views.mjs", "../viewer/app-views.mjs", "./app%2Dviews.mjs") is the same module.
import './test_setup.mjs';
import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {pathToFileURL, fileURLToPath} from 'node:url';
import path from 'node:path';

const folder = path.resolve('viewer');
const files = readdirSync(folder, {recursive: true}).map(n => n.split(path.sep).join('/')).filter(n => /\.(mjs|js)$/.test(n)).sort();
const reader = `const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path'), out = {};
for (const file of JSON.parse(process.argv[1])) {
  const m = new vm.SourceTextModule(fs.readFileSync(path.join(${JSON.stringify(folder)}, file), 'utf8'), {identifier: file});
  out[file] = (m.moduleRequests || []).map(r => r.specifier).concat(m.moduleRequests ? [] : m.dependencySpecifiers);
}
process.stdout.write(JSON.stringify(out));`;
const parsed = spawnSync(process.execPath, ['--experimental-vm-modules', '--no-warnings', '-e', reader, JSON.stringify(files)], {encoding: 'utf8'});
assert.equal(parsed.status, 0, 'the viewer\'s modules could not be parsed: ' + parsed.stderr);
const specifiers = JSON.parse(parsed.stdout);

/** The module an import names, as a path inside viewer/; null for a package ("three") or a file outside viewer/. */
function resolveImport(from, specifier) {
  if (!/^(\.{1,2}\/|\/|file:)/.test(specifier)) return null;
  let target;
  try { target = fileURLToPath(new URL(specifier, pathToFileURL(path.join(folder, from)))); } catch { return null; }
  const inside = path.relative(folder, target);
  return inside === '..' || inside.startsWith('..' + path.sep) || path.isAbsolute(inside) ? null : inside.split(path.sep).join('/');
}
const graphOf = requests => Object.fromEntries(Object.entries(requests).map(([file, list]) => [file, [...new Set(list.map(s => resolveImport(file, s)).filter(Boolean))]]));

/** The first import cycle in a graph, as a trail that ends where it began; null when there is none. */
function findCycle(graph) {
  const state = {};
  const visit = (file, trail) => {
    if (state[file] === 'done') return null;
    if (state[file] === 'open') return [...trail.slice(trail.indexOf(file)), file];
    state[file] = 'open';
    for (const next of graph[file] || []) { const found = visit(next, [...trail, file]); if (found) return found; }
    state[file] = 'done';
    return null;
  };
  for (const file of Object.keys(graph)) { const found = visit(file, []); if (found) return found; }
  return null;
}

// The resolver and the cycle search themselves, on made-up imports: every spelling of one module is that module.
for (const spelling of ['./app-views.mjs', '../viewer/app-views.mjs', './shared/../app-views.mjs', './app%2Dviews.mjs', './app-views.mjs?v=2', pathToFileURL(path.join(folder, 'app-views.mjs')).href])
  assert.equal(resolveImport('app-camera.mjs', spelling), 'app-views.mjs', spelling + ' names app-views.mjs');
assert.equal(resolveImport('shared/audio-policy.mjs', '../app-views.mjs'), 'app-views.mjs', 'an import from a subfolder resolves from that subfolder');
assert.equal(resolveImport('app-camera.mjs', 'three'), null, 'a package is not a viewer module');
assert.equal(resolveImport('app-camera.mjs', '../tools/integrity.mjs'), null, 'a file outside viewer/ is not a viewer module');
assert.deepEqual(findCycle(graphOf({'a.mjs': ['./b.mjs'], 'b.mjs': ['../viewer/a.mjs']})), ['a.mjs', 'b.mjs', 'a.mjs'], 'a cycle closed by another spelling is found');
assert.equal(findCycle(graphOf({'a.mjs': ['./b.mjs'], 'b.mjs': ['three']})), null, 'no cycle is reported where there is none');

// A module's imports within viewer/, by path inside viewer/.
const imports = graphOf(specifiers);

const controllers = {'app-evidence.mjs': 'createEvidence', 'app-local-tape.mjs': 'createLocalTape', 'app-links.mjs': 'createLinks', 'app-presentation.mjs': 'createPresentation', 'app-labels.mjs': 'createLabels', 'app-camera.mjs': 'createCamera', 'app-packages.mjs': 'createPackages', 'app-transport.mjs': 'createTransport',
  'app-views.mjs': 'createViews', 'app-inspect.mjs': 'createInspect', 'app-tour.mjs': 'createTour', 'app-master-list.mjs': 'createMasterList', 'app-theme.mjs': 'createTheme'};
for (const [file, factory] of Object.entries(controllers)) {
  assert(files.includes(file), file + ' is named as a controller but is not in viewer/');
  for (const other of imports[file]) assert(!other.startsWith('app'), file + ' must not import ' + other + '; pass what it needs to ' + factory);
}
assert.deepEqual(imports['app.js'].filter(f => f.startsWith('app')), ['app-core.mjs'], 'the page wiring reaches the controllers through the core');

// No cycles anywhere.
const cycle = findCycle(imports);
assert.equal(cycle, null, 'import cycle: ' + (cycle || []).join(' → '));
console.log('Viewer modules:', files.length, 'files, no import cycles;', Object.keys(controllers).length, 'controllers with explicit dependencies');
