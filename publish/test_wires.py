"""Run inside Blender on the supplied file; saves nothing. Moves a board and a terminal and checks that the wires follow and come back exactly.

blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python publish/test_wires.py
"""
import copy
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix

KIT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(KIT / 'rebuild/tools'))
import wires
from part_schema import collect_owners

bpy.ops.wm.open_mainfile(filepath=str(KIT / 'edit/Portable Tape Player.blend'), load_ui=False, use_scripts=False)
owners, ports = collect_owners(), wires.read_ports()
rows = {row['wire'] + ' ' + row.get('core', ''): (wire, row, group) for wire, listed, _ in wires.wires(ports, owners) for row, group in listed}
meshes = [o for o in bpy.data.objects if o.type == 'MESH' and wires.owner_of(o) and wires.owner_of(o)['part_id'].startswith('WIR-')]


def shapes():
    return {o.name: [wires.points(data) for _, data in wires.layers(o.data)] + [wires.points(o.data.vertices)] for o in meshes}


def worst_end(listed):
    worst = 0
    for name, (_, _, group) in rows.items():
        row = next(r for r in listed['wires'] if r['wire'] + ' ' + r.get('core', '') == name)
        metal = wires.conductor(group)
        first, last = (wires.terminal(owners, end)[:3, 3] for end in row['ends'])
        line = wires.centreline(metal.data, wires.move(wires.frame(metal), wires.points(metal.data.vertices)), first)
        worst = max(worst, np.linalg.norm(line[0] - first), np.linalg.norm(line[-1] - last))
    return worst


def refused(call, *values):
    try:
        call(*values)
    except ValueError as error:
        return str(error)
    return 'nothing was refused'


drawn = shapes()
assert len(rows) == 39 and worst_end(ports) < .002, 'every wire starts and ends at its terminal'
assert wires.follow(ports, owners) == ([], []) and all(np.array_equal(a, b) for n, s in shapes().items() for a, b in zip(s, drawn[n])), 'nothing moves while the parts are in place'

board = owners['SB-001']
place = board.matrix_basis.copy()
board.matrix_world = Matrix.Translation((.0008, -.0005, .0006)) @ Matrix.Rotation(math.radians(1), 4, 'Y') @ board.matrix_world
bpy.context.view_layer.update()
assert 'does not begin at its terminal' in refused(worst_end, ports)
bent, _ = wires.follow(ports, owners)
joined = sorted({row['wire'] for row in ports['wires'] if row['wire'].startswith('WIR-') and any(end['part'] == 'SB-001' for end in row['ends'])})
assert sorted(bent) == joined and worst_end(ports) < .002, 'the board takes its own wires along and no others'
board.matrix_basis = place
bpy.context.view_layer.update()
_, back = wires.follow(ports, owners)
assert back == joined and all(np.array_equal(a, b) for n, s in shapes().items() for a, b in zip(s, drawn[n])), 'putting the board back gives the drawn wires exactly'
assert not any(a.name.startswith(wires.REST) for o in meshes for a in o.data.attributes)

listed = copy.deepcopy(ports)
next(row for row in listed['wires'] if row['wire'] == 'WIR-MIC-04')['ends'][0]['at'][0] += .4
assert wires.follow(listed, owners)[0] == ['WIR-MIC-04'] and worst_end(listed) < .002, 'a terminal moved in the list takes its wire along'
listed['wires'][0]['ends'][0]['part'] = 'NONE-001'
assert 'NONE-001' in refused(wires.follow, listed, owners), 'a terminal on a missing part must be refused'
print('Wires follow a moved board and a moved terminal, and come back exactly:', len(joined), 'wires on SB-001')
