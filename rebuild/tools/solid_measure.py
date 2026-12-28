"""Measures one part's mesh: size, longest length, volume, and topology of the declared shells.

Shared by measure_parts.py (the parts in the Blender file) and export_cassette.py (the generated
cassette), so both are measured the same way.
"""
import math
import bmesh
import numpy as np

# Directions spread evenly over a sphere, used to find the two points of a part that are farthest apart.
_i = np.arange(512) + 0.5
_phi = np.arccos(1 - 2 * _i / 512); _theta = math.pi * (1 + 5 ** 0.5) * _i
DIRECTIONS = np.stack([np.cos(_theta) * np.sin(_phi), np.sin(_theta) * np.sin(_phi), np.cos(_phi)], axis=1)

def longest_length(points):
    """Greatest distance between any two points, found among the points that are extreme in some direction."""
    reach = points @ DIRECTIONS.T
    extreme = points[np.unique(np.concatenate([reach.argmax(axis=0), reach.argmin(axis=0)]))]
    gaps = extreme[:, None, :] - extreme[None, :, :]
    return float(np.sqrt((gaps ** 2).sum(axis=2)).max())

def declared_shells(objects):
    """One consistent declaration for the part, including any unmarked child objects."""
    values = [o['closed_shells'] for o in objects if 'closed_shells' in o.keys()]
    if any(type(v) is not int or v <= 0 for v in values) or len(set(values)) > 1:
        raise ValueError('closed_shells must be one positive integer for the whole part')
    return values[0] if values else 1


def components(bm):
    """A shell continues across an edge. Touching at one vertex does not join two shells."""
    unseen = set(bm.faces)
    while unseen:
        pending = [unseen.pop()]
        faces = []
        while pending:
            face = pending.pop()
            faces.append(face)
            for edge in face.edges:
                for other in edge.link_faces:
                    if other in unseen:
                        unseen.remove(other)
                        pending.append(other)
        yield faces


def shell_geometry(faces, at):
    """Measure each polygon locally so cancellation in world coordinates cannot hide a narrow face."""
    triangles, start = [], []
    for face in faces:
        start.append(len(triangles))
        ids = [v.index for v in face.verts]
        triangles.extend((ids[0], ids[i], ids[i + 1]) for i in range(1, len(ids) - 1))
    t = np.asarray(triangles)
    p = at[t]
    # Accumulate the oriented area vector per polygon. A collinear fan triangle is harmless
    # unless the polygon itself has no net area. Test exact zero without a size cutoff.
    vectors = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    areas = np.add.reduceat(vectors, start, axis=0)
    flat = int(np.count_nonzero(np.all(areas == 0, axis=1)))
    # A fixed local origin makes the result independent of the order of the face walk.
    six = np.einsum('ij,ij->i', p[:, 0] - at[t.min()], vectors)
    return math.fsum(six) / 6, flat


def same_surface(a, b):
    """Exact duplicates, even if indices, face order or winding differ."""
    def faces(bm):
        return {tuple(sorted(tuple(v.co) for v in f.verts)) for f in bm.faces}
    return faces(a) == faces(b)


def measure_solid(pieces, to_mm, weld, bodies=1, *, per_piece=None):
    """Measure disposable meshes in assembled position. Weld only within each object.

    bodies is the expected number of shells for the part. Generated features can also specify
    per-piece counts. This checks topology and orientation, not intersections or physical fit.
    """
    if type(bodies) is not int or bodies < 1:
        raise ValueError('Expected a positive integer shell count')
    if per_piece is not None and (len(per_piece) != len(pieces)
            or any(type(n) is not int or n < 1 for n in per_piece) or sum(per_piece) != bodies):
        raise ValueError('Expected one shell count per feature, adding up to the part total')
    points, volumes, why, seen = [], [], [], {}
    vertices = faces = flat = 0
    for index, bm in enumerate(pieces):
        if not bm.verts or not bm.faces:
            why.append('empty object')
            continue
        if any(not math.isfinite(x) for v in bm.verts for x in v.co):
            raise ValueError('Non-finite vertex coordinate')
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld)
        bm.verts.index_update()
        at = np.array([v.co[:] for v in bm.verts], dtype=np.float64) * to_mm
        points.append(at)
        vertices += len(bm.verts)
        faces += len(bm.faces)

        # A duplicate must not satisfy a declaration for a missing second object.
        key = (len(bm.verts), len(bm.faces), tuple(at.min(axis=0)), tuple(at.max(axis=0)))
        if any(same_surface(bm, prior) for prior in seen.get(key, [])):
            why.append('duplicate object surface')
        seen.setdefault(key, []).append(bm)

        counts = {'open edges': 0, 'edges with more than two faces': 0, 'loose edges': 0,
                  'inconsistently oriented edges': 0, 'isolated vertices': 0,
                  'non-manifold vertices': 0}
        for e in bm.edges:
            n = len(e.link_faces)
            if n == 1: counts['open edges'] += 1
            elif n > 2: counts['edges with more than two faces'] += 1
            elif not n: counts['loose edges'] += 1
            elif not e.is_contiguous: counts['inconsistently oriented edges'] += 1
        for v in bm.verts:
            if not v.link_edges: counts['isolated vertices'] += 1
            elif not v.is_manifold: counts['non-manifold vertices'] += 1
        why.extend(f'{label} ({n})' for label, n in counts.items() if n)
        local = []
        for group in components(bm):
            volume, collapsed = shell_geometry(group, at)
            flat += collapsed
            local.append(volume)
        if not local: why.append('no faces after welding')
        if per_piece is not None and len(local) != per_piece[index]:
            why.append(f'feature {index + 1} has {len(local)} shells, expected {per_piece[index]}')
        volumes.extend(local)

    if not points:
        return dict(closed_solid=False, why_not_closed='no solid geometry', shells=0,
                    expected_shells=bodies, vertices=0, faces=0, volume_mm3=None)
    if flat: why.append(f'zero-area faces ({flat})')
    if any(v < 0 for v in volumes): why.append('inside-out shell')
    if any(v == 0 for v in volumes): why.append('zero-volume shell')
    if len(volumes) != bodies: why.append(f"shell count {len(volumes)}, expected {bodies}")
    points = np.concatenate(points)
    return dict(size_mm=[round(float(v), 3) for v in np.ptp(points, axis=0)],
                longest_length_mm=round(longest_length(points), 3),
                volume_mm3=round(volumes[0], 3) if not why and len(volumes) == 1 else None,
                closed_solid=not why, why_not_closed=', '.join(dict.fromkeys(why)),
                shells=len(volumes), expected_shells=bodies, vertices=vertices, faces=faces)
