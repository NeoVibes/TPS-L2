"""Keep every wire on its terminals after a board, a part or a terminal has moved.

blender --background --factory-startup --disable-autoexec --python-exit-code 1 \
  "edit/Portable Tape Player.blend" --python rebuild/tools/wires.py -- FRESH.blend

Terminals are in edit/terminal-ports.json, each in the coordinates of its own part. A wire keeps the shape it was
drawn in: each end moves with its terminal and the move fades out along the wire. The drawn shape is stored in the
mesh while a wire is bent, so putting the part back gives the drawn wire again, exactly. Checks nothing about clearance.
"""
import json
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix

sys.path.insert(0, str(Path(__file__).resolve().parent))
from part_schema import collect_owners

VIEWER = Matrix(((1000, 0, 0, 0), (0, 0, 1000, 0), (0, -1000, 0, 0), (0, 0, 0, 1)))   # Blender metres to viewer mm
REST = 'wire_rest'
HOLD = 1.5   # mm of wire that stays straight behind its terminal
STILL = 1e-6


def frame(obj):
    return np.array(VIEWER @ obj.matrix_world, float)


def terminal(owners, end):
    if end['part'] not in owners:
        raise ValueError(f"{end['id']}: no part {end['part']}")
    place = np.eye(4)
    place[:3, 3] = end['at']
    return frame(owners[end['part']]) @ place


def owner_of(obj):
    while obj and not obj.get('part_id'):
        obj = obj.parent
    return obj


def points(data):
    out = np.empty(len(data) * 3, np.float32)
    data.foreach_get('co' if hasattr(data[0], 'co') else 'vector', out)
    return out.reshape(-1, 3)


def move(matrix, xyz):
    return xyz @ matrix[:3, :3].T + matrix[:3, 3]


def layers(mesh):
    """The coordinate sets of a mesh: its vertices, or each of its shape keys."""
    keys = mesh.shape_keys
    return [(REST + ' ' + k.name, k.data) for k in keys.key_blocks] if keys else [(REST, mesh.vertices)]


def drawn(mesh):
    """The drawn coordinates, whether or not the wire is bent now."""
    return [points(mesh.attributes[name].data) if name in mesh.attributes else points(data) for name, data in layers(mesh)]


def put(mesh, sets):
    for (_, data), xyz in zip(layers(mesh), sets):
        data.foreach_set('co', xyz.astype(np.float32).ravel())
    if mesh.shape_keys:
        mesh.vertices.foreach_set('co', sets[0].astype(np.float32).ravel())
    mesh.update()


def centreline(mesh, xyz, start):
    """The middle of each ring of a tube, from the end at `start`."""
    edges = np.empty(len(mesh.edges) * 2, np.int32)
    mesh.edges.foreach_get('vertices', edges)
    edges = np.concatenate([edges.reshape(-1, 2), edges.reshape(-1, 2)[:, ::-1]])
    flat = [list(p.vertices) for p in mesh.polygons if len(p.vertices) > 4]
    end = min(flat, key=lambda f: np.linalg.norm(xyz[f].mean(0) - start))
    if np.linalg.norm(xyz[end].mean(0) - start) > .1:
        raise ValueError(f'{mesh.name}: does not begin at its terminal')
    ring = np.zeros(len(xyz), bool)
    ring[end] = True
    seen, line = ring.copy(), []
    while ring.any():
        line.append(xyz[ring].mean(0))
        following = np.zeros(len(xyz), bool)
        following[edges[ring[edges[:, 0]], 1]] = True
        ring = following & ~seen
        seen |= ring
    return np.array(line)


def along(line, xyz):
    """How far along the line each point sits, in mm, and the line's length."""
    a, step = line[:-1], np.diff(line, axis=0)
    size = np.linalg.norm(step, axis=1)
    a, step, size = a[size > 1e-9], step[size > 1e-9], size[size > 1e-9]
    begin, out = np.r_[0, np.cumsum(size)], np.empty(len(xyz))
    for i in range(0, len(xyz), 4096):
        part = xyz[i:i + 4096, None]
        t = np.clip(((part - a) * step).sum(2) / size**2, 0, 1)
        nearest = (((a + t[..., None] * step) - part)**2).sum(2).argmin(1)
        out[i:i + 4096] = begin[nearest] + t[np.arange(len(nearest)), nearest] * size[nearest]
    return out, begin[-1]


def fade(u, length):
    hold = min(HOLD, length / 4)
    t = np.clip((u - hold) / (length - 2 * hold), 0, 1)
    return (t * t * (3 - 2 * t))[:, None]


def wires(ports, owners):
    """Every wire with its rows in the terminal file and its meshes. Links inside a board are part of the board."""
    for part in dict.fromkeys(row['wire'] for row in ports['wires'] if row['wire'].startswith('WIR-')):
        rows = [row for row in ports['wires'] if row['wire'] == part]
        found = [o for o in bpy.data.objects if o.type == 'MESH' and owner_of(o) == owners[part]]

        def core(obj):
            return next((row['core'] for row in rows if row.get('core') and f" {row['core']} " in f'{obj.name} '), None)
        yield owners[part], [(row, [o for o in found if core(o) == row.get('core')]) for row in rows], \
            [o for o in found if core(o) is None and all(row.get('core') for row in rows)]


def conductor(group):
    metal = [o for o in group if o.name.endswith((' continuous copper core', ' continuous conductor', ' board jumper core'))]
    if len(metal) != 1:
        raise ValueError(f'Each wire or core needs one conductor, not {[o.name for o in metal]}')
    return metal[0]


def record(ports, owners):
    """Store where each terminal was when its wire was drawn. Run once, while every wire is as drawn."""
    for wire, rows, _ in wires(ports, owners):
        wire[REST] = json.dumps({'wire': frame(wire).tolist(), 'ends': {end['id']: terminal(owners, end).tolist() for row, _ in rows for end in row['ends']}})


def follow(ports, owners):
    """Bend each wire to its terminals. Returns the wires that are bent now and those put back."""
    bent, back = [], []
    for wire, rows, shared in wires(ports, owners):
        if REST not in wire:
            raise ValueError(f"{wire['part_id']}: its drawn terminals are not recorded")
        rest = json.loads(wire[REST])
        rest_frame, now = np.array(rest['wire']), np.linalg.inv(frame(wire))
        moves = [[now @ terminal(owners, end) @ np.linalg.inv(np.array(rest['ends'][end['id']])) @ rest_frame for end in row['ends']] for row, _ in rows]
        objects = [o for _, group in rows for o in group] + shared
        if np.abs(np.array(moves) - np.eye(4)).max() < STILL:
            for obj in objects:
                if any(name in obj.data.attributes for name, _ in layers(obj.data)):
                    put(obj.data, drawn(obj.data))
                    for name, _ in layers(obj.data):
                        obj.data.attributes.remove(obj.data.attributes[name])
                    back.append(wire['part_id'])
            continue
        paths = []
        for row, group in rows:
            metal = conductor(group)
            start = move(np.linalg.inv(rest_frame), np.array(rest['ends'][row['ends'][0]['id']])[None, :3, 3])[0]
            paths.append(centreline(metal.data, move(np.linalg.inv(frame(wire)) @ frame(metal), drawn(metal.data)[0]), start))
        mean = np.array(moves).mean(0)
        for objs, (a, b), line in [(group, m, p) for (_, group), m, p in zip(rows, moves, paths)] + [(shared, mean, paths[0])]:
            for obj in objs:
                local = np.linalg.inv(frame(wire)) @ frame(obj)
                sets = [move(local, xyz) for xyz in drawn(obj.data)]
                u, length = along(line, sets[0])
                w = fade(u, length)
                for (name, _), xyz in zip(layers(obj.data), drawn(obj.data)):
                    if name not in obj.data.attributes:
                        obj.data.attributes.new(name, 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', xyz.ravel())
                put(obj.data, [move(np.linalg.inv(local), (1 - w) * move(a, xyz) + w * move(b, xyz)) for xyz in sets])
        bent.append(wire['part_id'])
    return bent, sorted(set(back))


def read_ports():
    return json.loads((Path(__file__).resolve().parents[2] / 'edit/terminal-ports.json').read_text(encoding='utf-8'))


if __name__ == '__main__':
    destination = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
    if destination.exists() or destination.suffix != '.blend':
        raise SystemExit('Choose a fresh .blend destination')
    bent, back = follow(read_ports(), collect_owners())
    print('Bent to their terminals:', ', '.join(bent) or 'none', '| Put back as drawn:', ', '.join(back) or 'none')
    bpy.ops.wm.save_as_mainfile(filepath=str(destination), copy=True)
