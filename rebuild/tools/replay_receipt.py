"""Bind a saved transport rehearsal to its bake without a self-referential hash."""

from hashlib import sha256
from itertools import zip_longest
from pathlib import Path
import json

BLEND = '../edit/Portable Tape Player.blend'
MODEL = '../view/geometry/model.js'
KEYS = {BLEND, MODEL, 'samples'}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(path):
    with path.open('rb') as stream:
        h = sha256()
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(chunk)
        return h.hexdigest()


def portable_fingerprint(replay, root, recording):
    """Keep the same manifest keys on Windows and Unix. File bytes remain exact."""
    _, raw = replay.fingerprint(root, recording)
    canonical = {Path(name).as_posix(): value for name, value in raw.items()}
    require(len(canonical) == len(raw), 'Ambiguous replay input paths')
    return replay.manifest(canonical)


def metadata(root):
    data = (root / MODEL).read_bytes()
    prefix = b'portableTapePlayerLoaded("model",'
    require(data.startswith(prefix) and data.endswith(b');\n'), 'Unrecognised model package')
    return json.loads(data[len(prefix):-3])['meta']


def verified_exports(root):
    """Validate each derived reference against the actual source of the digest."""
    meta = metadata(root)
    source = digest(root / BLEND)
    inventory = root / 'build/exports/inventory.json'
    model = root / 'build/exports/model.json'
    require(json.loads(inventory.read_bytes())['native_sha256'] == source, 'Inventory is stale')
    require(meta['source_sha256'] == source, 'Packed model source is stale')
    require(meta['inventory']['sha256'] == digest(inventory), 'Packed inventory is stale')
    require(meta['alternatives']['cassette']['baselineMetadataSha256'] == digest(model),
            'Cassette baseline is stale')
    return [source, digest(inventory), digest(model)]


def equal_file(left, right, replacements):
    # Each digest must occur exactly once. All remaining bytes must agree.
    raw = left.read_bytes()
    for old, new in replacements:
        require(raw.count(old.encode()) == 1, 'Missing or ambiguous provenance in ' + left.name)
        raw = raw.replace(old.encode(), new.encode())
    require(raw == right.read_bytes(), 'Changed data in ' + left.name)


def equal_motion(path_a, path_b, source_a, source_b):
    headers = []
    with path_a.open('rb') as before, path_b.open('rb') as after:
        for index, (a, b) in enumerate(zip_longest(before, after), 1):
            require(a is not None and b is not None, 'Motion export length changed')
            if a.startswith(b'{"scenario":'):
                header = json.loads(a)
                require(header['source'] == source_a and a.count(source_a.encode()) == 1,
                        'Unverified motion header')
                a = a.replace(source_a.encode(), source_b.encode())
                headers.append(header['scenario'])
            require(a == b, 'Motion changed at line ' + str(index))
    require(headers and len(headers) == len(set(headers)), 'Missing or repeated scenarios')
    return headers


def receipt(before, after, samples_before, samples_after):
    """Run once, after separate complete builds and recordings on both sides of the bake."""
    old, new = verified_exports(before), verified_exports(after)
    require(old[0] != new[0], 'Expected the pre-bake and saved files')
    replacements = list(zip(old, new))
    for filename, count in [('build/exports/inventory.json', 1), ('build/exports/model.json', 2), (MODEL, 3)]:
        equal_file(before / filename, after / filename, replacements[:count])
    headers = equal_motion(samples_before, samples_after, old[0], new[0])
    def record(root, samples):
        return {BLEND: digest(root / BLEND), MODEL: digest(root / MODEL), 'samples': digest(samples)}
    return {'format': 1, 'scenarios': headers, 'before': record(before, samples_before),
            'after': record(after, samples_after)}


def bake_inputs(current, proof):
    """Require exact saved files. Let the action verify all original inputs, including sibling files."""
    require(proof['format'] == 1 and set(proof['before']) == set(proof['after']) == KEYS,
            'Invalid replay receipt')
    for name, expected in proof['after'].items():
        require(current.get(name) == expected, 'Stale saved replay input ' + name)
    return {**current, **proof['before']}


if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('before_rebuild', 'after_rebuild', 'before_motion', 'after_motion', 'output'):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    proof = receipt(args.before_rebuild, args.after_rebuild, args.before_motion, args.after_motion)
    with args.output.open('x', encoding='utf-8') as output:
        json.dump(proof, output, indent=2)
        output.write('\n')
