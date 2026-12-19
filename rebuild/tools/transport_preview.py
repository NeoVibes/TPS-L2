"""Manual transport replay for the saved kit. Nothing runs when the file opens."""
from pathlib import Path
import json
import sys
import bpy

tools = Path(__file__).resolve().parent
sys.path.insert(0, str(tools))
try:
    import replay
    from replay_receipt import bake_inputs, metadata, require, portable_fingerprint
finally:
    sys.path.pop(0)


def inputs(root, recording):
    proof = json.loads((tools / 'replay-receipt.json').read_bytes())
    actual = portable_fingerprint(replay, root, recording)[1]
    expected = replay.manifest(bake_inputs(actual, proof))
    require(all(scene in proof['scenarios'] for scene in replay.SCENES), 'Incomplete transport recording')
    for scene in replay.SCENES:
        replay.current(bpy.data.actions[replay.PREFIX + scene.upper()], expected)
    return expected


def stop_preview():
    if replay.Playback.active is not None:
        replay.Playback.active.stop()


def preview(name, recording=None):
    require(name in replay.SCENES, 'Unknown transport action')
    source = Path(bpy.data.filepath).resolve()
    root = source.parent.parent / 'rebuild'
    require(source == (root / '../edit/Portable Tape Player.blend').resolve(), 'Open the saved kit model')
    hashes = inputs(root, Path(recording) if recording else root / 'build/transport.ndjson')
    stop_preview()
    replay.load_model(metadata(root))
    session = replay.Playback()
    try:
        session.start(bpy.data.actions[replay.PREFIX + name.upper()], hashes)
    except BaseException:
        session.stop()
        raise
