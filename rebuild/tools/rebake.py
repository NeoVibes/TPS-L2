"""Regenerate the sampled transport actions in memory. Save only to a fresh output path."""
from pathlib import Path
import sys
import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
import replay
from replay_receipt import metadata, require, digest, portable_fingerprint


def replace(root, samples):
    require(replay.Playback.active is None, 'Stop the preview before rebaking')
    require(not any(o.name.startswith('Replay | ') for o in bpy.data.objects), 'Temporary replay objects found')
    require(Path(bpy.data.filepath).resolve() == (root/'../edit/Portable Tape Player.blend').resolve(),
            'Run this on the kit used to generate the samples')
    fingerprints = portable_fingerprint(replay, root, samples)
    model = metadata(root)
    require(model['source_sha256'] == fingerprints[1]['../edit/Portable Tape Player.blend'], 'Rebuild before rebaking')
    names = {replay.PREFIX + scenario.upper() for scenario in replay.SCENES}
    old = {action.name: action for action in bpy.data.actions if action.name.startswith(replay.PREFIX)}
    require(not old or set(old) == names, 'Unrecognised or incomplete action set')
    for action in old.values():
        require(action.use_fake_user and action.users == 1 and 'recipe' in action
                and 'input_sha256' in action and 'samples_sha256' in action,
                'Transport action is in use or is not a generated action')
    replay.load_model(model)
    pending = {}
    for header, rows in replay.scenarios(samples):
        name = replay.PREFIX + header['scenario'].upper()
        require(name not in pending, 'Duplicate replay scenario')
        require(header['source'] == model['source_sha256'], 'Recording and model differ')
        pending[name] = replay.bake(header, rows, fingerprints)
        replay.current(pending[name], fingerprints)
    require(set(pending) == names, 'Incomplete recording')
    require(fingerprints == portable_fingerprint(replay, root, samples), 'Inputs changed while baking')
    # Only now retire the old generated actions on this unsaved copy.
    for action in old.values():
        bpy.data.actions.remove(action)
    for name, action in pending.items():
        action.name = name
        require(bpy.data.actions.get(name) == action, 'Action name conflict')
    return fingerprints


if __name__ == '__main__':
    source, recording, destination = (Path(v).resolve() for v in sys.argv[sys.argv.index('--')+1:])
    require(not destination.exists() and destination.suffix == '.blend', 'Use a fresh .blend destination')
    original = digest(source)
    bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=True, use_scripts=False)
    replace(source.parent.parent/'rebuild', recording)
    require(not destination.exists(), 'Output path is now occupied')
    require('FINISHED' in bpy.ops.wm.save_as_mainfile(filepath=str(destination), copy=True, compress=True),
            'Save failed')
    require(digest(source) == original and destination.stat().st_size < 100_000_000,
            'Unexpected input change or oversized output')
