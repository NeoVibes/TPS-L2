"""Inspect triangle crossings and opposite tessellation pairs in the native objects. Saves no Blender data.

After npm run build, run from the kit root with a new CSV path outside the kit.
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python publish/inspect_surfaces.py -- ../surfaces.csv

This is a separate diagnostic. The depth estimate ranks candidates for inspection. It is
not a penetration measurement. It can include grazing contacts and coincident faces.
"""
import csv
import hashlib
import json
from pathlib import Path
import sys

import bpy
import bmesh
from mathutils.bvhtree import BVHTree


def straddle(face, plane):
    origin = plane.verts[0].co
    distances = [(v.co - origin).dot(plane.normal) for v in face.verts]
    return max(0., min(max(distances), -min(distances)))


def opposite_pairs(mesh):
    """Count coincident triangles with reversed winding on a disposable copy at the topology weld.

    Two adjacent polygons can produce the same triangle in opposite directions when Blender
    chooses their diagonals. The separate surface sweep skips pairs sharing any vertex.
    """
    bm = mesh.copy()
    try:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        bm.verts.index_update()
        seen, pairs = {}, 0
        for triangle in bm.calc_loop_triangles():
            a, b, c = (loop.vert.index for loop in triangle)
            if b < a and b < c:
                a, b, c = b, c, a
            elif c < a and c < b:
                a, b, c = c, a, b
            pairs += seen.get((a, c, b), 0)
            seen[a, b, c] = seen.get((a, b, c), 0) + 1
        return pairs
    finally:
        bm.free()


def inspect(obj, graph):
    evaluated = obj.evaluated_get(graph)
    bm = bmesh.new()
    try:
        bm.from_mesh(evaluated.to_mesh())
        bm.transform(evaluated.matrix_world)
        opposite = opposite_pairs(bm)
        bmesh.ops.scale(bm, vec=(1000.,) * 3, verts=bm.verts)
        # Keep very close faces distinct. This is finer than the topology check's 0.001 mm.
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.00001)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bm.faces.ensure_lookup_table()
        bm.normal_update()
        if not bm.faces:
            raise ValueError('Empty object in surface inspection')
        tree = BVHTree.FromBMesh(bm, epsilon=0.)
        depths = []
        for i, j in tree.overlap(tree):
            if i >= j:
                continue
            a, b = bm.faces[i], bm.faces[j]
            if set(a.verts).isdisjoint(b.verts):
                depths.append(min(straddle(a, b), straddle(b, a)))
        return depths, opposite
    finally:
        evaluated.to_mesh_clear()
        bm.free()


def scan(kit):
    source = kit / 'edit/Portable Tape Player.blend'
    inventory = json.loads((kit / 'rebuild/build/exports/inventory.json').read_text(encoding='utf-8'))
    if hashlib.sha256(source.read_bytes()).hexdigest() != inventory['native_sha256']:
        raise ValueError('Stale inventory. Run npm run build first.')
    bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False, use_scripts=False)
    graph = bpy.context.evaluated_depsgraph_get()
    rows = []
    for owner in inventory['owners']:
        depths = []
        count = opposite = 0
        for name in owner['geometry']:
            obj = bpy.data.objects[name]
            if obj.type != 'MESH' or name.startswith('ART ') or obj.get('surface_artwork'):
                continue
            found, pairs = inspect(obj, graph)
            depths.extend(found)
            opposite += pairs
            count += 1
        if not count:
            raise ValueError('No solid objects for ' + owner['part_id'])
        rows.append((owner['part_id'], count, len(depths), round(max(depths, default=0.), 6),
                     sum(d > .001 for d in depths), sum(d > .01 for d in depths), opposite))
    return sorted(rows, key=lambda r: (-r[3], -r[2], r[0]))


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[1]
    if '--' not in sys.argv or len(sys.argv) != sys.argv.index('--') + 2:
        raise ValueError('Supply a new output CSV path after --')
    output = Path(sys.argv[-1]).resolve()
    if output.is_relative_to(root) or output.exists() or output.suffix.lower() != '.csv':
        raise ValueError('Choose a new .csv file outside the kit')
    rows = scan(root)
    with output.open('x', newline='', encoding='utf-8') as f:
        writer = csv.writer(f, lineterminator='\n')
        writer.writerow(['part', 'objects', 'candidate_pairs', 'depth_estimate_mm', 'pairs_over_0.001_mm', 'pairs_over_0.01_mm', 'opposite_triangle_pairs'])
        writer.writerows(rows)
    print('Inspected', sum(r[1] for r in rows), 'objects in', len(rows), 'native parts.')
    print('Review', sum(r[2] > 0 for r in rows), 'parts, including', sum(r[5] > 0 for r in rows), 'above 0.01 mm.')
    print('Opposite triangle pairs after tessellation:', sum(r[6] for r in rows), 'in', sum(r[6] > 0 for r in rows), 'parts.')
