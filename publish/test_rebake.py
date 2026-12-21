"""A second bake in the saved-off scene must reproduce every clip, with no duplicated tracks."""
from pathlib import Path
import hashlib, sys, json
import bpy

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'rebuild/tools'))
from rebake import replace, replay, digest
from transport_preview import inputs


def curve_hash(action):
    h = hashlib.sha256()
    def add(v):
        h.update(json.dumps(v, separators=(',',':'), allow_nan=False).encode())
        h.update(b'\n')
    add([action['fps'],action['last'],action['recipe']])
    strip = action.layers[0].strips[0]
    total = 0
    for slot in action.slots:
        add([slot.name_display,slot.target_id_type])
        for fc in strip.channelbag(slot).fcurves:
            add([fc.data_path,fc.array_index,fc.extrapolation,fc.mute])
            add([(k.co.x,k.co.y,k.interpolation) for k in fc.keyframe_points])
            total += len(fc.keyframe_points)
    return total, h.hexdigest()


def run():
    if not __debug__:
        raise RuntimeError('Enable Python assertions for this test')
    recording, = sys.argv[sys.argv.index('--')+1:]
    recording = Path(recording).resolve()
    source = Path(__file__).resolve().parents[1] / 'edit/Portable Tape Player.blend'
    root = source.parent.parent / 'rebuild'
    before = digest(source)
    bpy.ops.wm.open_mainfile(filepath=str(source),load_ui=False,use_scripts=False)
    old = inputs(root, recording)
    base = {a.name:a.as_pointer() for a in bpy.data.actions if not a.name.startswith(replay.PREFIX)}
    expected = {a.name:curve_hash(a) for a in bpy.data.actions if a.name.startswith(replay.PREFIX)}
    assert len(base) == 1 and len(expected) == len(replay.SCENES)
    fresh = replace(root, recording)
    assert fresh[0] != old[0] and fresh[1]['samples'] != old[1]['samples']
    assert base == {a.name:a.as_pointer() for a in bpy.data.actions if not a.name.startswith(replay.PREFIX)}
    assert set(expected) == {a.name for a in bpy.data.actions if a.name.startswith(replay.PREFIX)}
    for name, result in sorted(expected.items()):
        action = bpy.data.actions[name]
        assert result == curve_hash(action), name
        replay.current(action, fresh)
        try:
            replay.current(action, old)
        except ValueError:
            pass
        else:
            raise AssertionError('Previous input identity was accepted')
        print(name, *result, flush=True)
    assert digest(source) == before
    print('Reproduced all eight clips and',sum(t for t,h in expected.values()),'keys. Authoring action preserved.')

if __name__ == '__main__':
    run()
