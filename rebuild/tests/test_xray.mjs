import './test_setup.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {parseMasterList} from '../viewer/app-master-list.mjs';
import {shellPart} from '../viewer/xray-parts.mjs';
import {restoreShell, fadeShell} from '../viewer/app-presentation.mjs';

const ids = [...new Set(parseMasterList(readFileSync('../view/master-parts.csv', 'utf8'))
  .filter(row => row.status === 'modelled').map(row => row.part_id))].sort();
const expected = [...ids.filter(id => ['EXT','GRL','HINGE'].includes(id.split('-')[0]) && id !== 'EXT-061'),
  ...'SCR-F01 SCR-F02 SCR-R01 SCR-R02 SCR-T01 SCR-T02 SCR-T03 BAY-010 BAT-001 BAT-050 BAT-051 BAT-052 BAT-060 BAT-061 BAT-062'.split(' ')].sort();
assert.deepEqual(ids.filter(shellPart), expected);
assert(ids.includes('EXT-061') && !shellPart('EXT-061'));
// A door that is a whole body of its own in each version fades as a shell, not as lettering.
{
  const m = new T.Mesh(undefined, new T.MeshStandardMaterial({opacity: 1})), meshes = [{versions: ['later']}, {versions: ['early']}];
  Object.assign(m.userData, {versions: ['later'], part: {data: {meshes}}});
  fadeShell(m, 14); assert(m.visible && m.renderOrder === 2);
  restoreShell(m); meshes.push({}); fadeShell(m, 14); assert(!m.visible);
}
for (const lettering of [true,false]) for (const castShadow of [true,false]) {
  const base = new T.MeshStandardMaterial({opacity: .37}), m = new T.Mesh(undefined, base);
  if (lettering) m.userData.versions = ['early'];
  Object.assign(m, {renderOrder:7, castShadow});
  const apply = percent => { restoreShell(m); fadeShell(m, percent); };
  apply(25);
  const first = m.material;
  assert.notEqual(first,base);
  assert.equal(first.opacity,.37 * (lettering ? .0625 : .25));
  assert.equal(first.polygonOffset, lettering);
  assert.equal(m.renderOrder,lettering ? 3 : 2);
  assert(!m.castShadow && !first.depthWrite && first.transparent);
  apply(50); assert.equal(m.material, first);
  apply(14); assert.equal(m.visible,!lettering);
  apply(2); assert(!m.visible);
  let retired = 0;
  first.addEventListener('dispose', () => retired++);
  restoreShell(m);
  const other = m.material = base.clone();
  fadeShell(m, 25);
  assert.equal(retired,1);
  m.material.addEventListener('dispose', () => retired++);
  apply(100);
  assert.equal(retired,2);
  assert.equal(m.material, other);
  assert.equal(m.renderOrder,7);
  assert.equal(m.castShadow,castShadow);
  m.visible=false; apply(25); apply(100); assert(!m.visible);
}
console.log(expected.length,'housing parts from',ids.length,'unique IDs. Shadow, depth, lettering, disposal and material restoration passed.');
