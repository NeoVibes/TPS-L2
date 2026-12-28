"""Blender checks for the part topology test. No assembly is opened or written.

blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python publish/test_solids.py
"""
from pathlib import Path
import sys

import bpy
import bmesh

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'rebuild/tools'))
from solid_measure import measure_solid, declared_shells


def cube(offset=0.):
    mesh = bmesh.new()
    bmesh.ops.create_cube(mesh, size=1.)
    bmesh.ops.translate(mesh, vec=(offset,) * 3, verts=mesh.verts)
    return mesh


def combine(first, other):
    data = bpy.data.meshes.new('test surface')
    other.to_mesh(data)
    first.from_mesh(data)
    bpy.data.meshes.remove(data)
    other.free()
    return first


def check(meshes, count, shells, problem='', per_piece=None):
    try:
        result = measure_solid(meshes, 1, .001, count, per_piece=per_piece)
        if (result['shells'] != shells or result['closed_solid'] is not (not problem)
                or problem not in result['why_not_closed']):
            raise AssertionError((count, shells, problem, result))
    finally:
        for mesh in meshes:
            mesh.free()


check([cube()], 1, 1)
check([cube(), cube(1.)], 2, 2)  # Independent objects can meet.
check([combine(cube(), cube(2.))], 2, 2, per_piece=[2])
check([combine(cube(), cube(1.))], 1, 2, 'non-manifold vertices')
check([combine(cube(), cube(1.))], 2, 2, 'non-manifold vertices')
check([cube(), cube()], 2, 2, 'duplicate object')
check([cube(), cube(2.)], 1, 2, 'shell count 2, expected 1')
check([cube()], 2, 1, 'shell count 1, expected 2')
check([cube(), combine(cube(2.), cube(4.))], 3, 3, 'feature 1', per_piece=[2, 1])
check([bmesh.new()], 1, 0, 'no solid geometry')
check([cube(), bmesh.new()], 1, 1, 'empty object')

# A collinear triangle can belong to a closed shell with nonzero total volume.
# Collapse one triangle of a triangulated box, leaving the other faces in place.
bad = cube()
bmesh.ops.triangulate(bad, faces=bad.faces[:])
a, mid, b = next(iter(bad.faces)).verts
mid.co = (a.co + b.co) / 2
check([bad], 1, 1, 'zero-area faces')

flat = bmesh.new()
v = [flat.verts.new((x, y, 0)) for x in (0, 1) for y in (0, 1)]
for face in ((0, 2, 1), (0, 1, 3), (0, 3, 2), (1, 2, 3)):
    flat.faces.new([v[i] for i in face])
check([flat], 1, 1, 'zero-volume shell')

mesh = cube()
mesh.verts.new((3., 3., 3.))
check([mesh], 1, 1, 'isolated vertices')
mesh = cube()
mesh.faces.remove(next(iter(mesh.faces)))
check([mesh], 1, 1, 'open edges')
mesh = cube()
next(iter(mesh.faces)).normal_flip()
check([mesh], 1, 1, 'inconsistently oriented edges')
mesh = cube()
bmesh.ops.reverse_faces(mesh, faces=mesh.faces[:])
check([mesh], 1, 1, 'inside-out shell')

# Merge opposite corners of a cube. The remaining faces are still edge-connected.
mesh = cube()
a = next(iter(mesh.verts))
b = max(mesh.verts, key=lambda v: (v.co - a.co).length)
b.co = a.co.copy()
check([mesh], 1, 1, 'non-manifold vertices')

if declared_shells([{}, {'closed_shells': 3}]) != 3:
    raise AssertionError('lost part declaration')
for value in (0, -1, 1.5, True, '2', None, 2):
    try:
        declared_shells([{'closed_shells': value}, {'closed_shells': 3 if value == 2 else value}])
    except ValueError:
        continue
    raise AssertionError(('accepted malformed or inconsistent declaration', value))

print('Part topology checks passed.')
