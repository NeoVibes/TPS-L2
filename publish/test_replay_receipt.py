"""Exercise the receipt on small files, including a different frame at the same timestamp."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'rebuild/tools'))
from replay_receipt import equal_motion, equal_file, bake_inputs, BLEND, MODEL


class ReceiptTest(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.a = Path(directory.name)/'a'
        self.b = Path(directory.name)/'b'
        self.sample = b'{"scenario":"play","source":"before"}\n{"time":0,"angle":1}\n'
        self.a.write_bytes(self.sample)
        self.new = self.sample.replace(b'before', b'after')

    def test_header_change(self):
        self.b.write_bytes(self.new)
        self.assertEqual(equal_motion(self.a, self.b, 'before', 'after'), ['play'])

    def test_changes(self):
        for invalid in (self.new[:-1], self.new.replace(b'angle":1', b'angle":2'),
                        self.new.replace(b'play', b'stop'), self.new+b'{}\n',
                        self.new.replace(b'after', b'before')):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                self.b.write_bytes(invalid)
                equal_motion(self.a, self.b, 'before', 'after')

    def test_metadata(self):
        self.b.write_bytes(self.new)
        equal_file(self.a, self.b, [('before', 'after')])
        self.b.write_bytes(self.new.replace(b'angle":1', b'angle":2'))
        with self.assertRaises(ValueError):
            equal_file(self.a, self.b, [('before', 'after')])

    def test_non_provenance_inputs(self):
        hashes = {BLEND:'a', MODEL:'b', 'samples':'c'}
        proof = {'format':1, 'before':dict(hashes), 'after':dict(hashes)}
        snapshot = {**hashes, 'solver':'changed'}
        self.assertEqual(bake_inputs(snapshot,proof)['solver'], 'changed')
        proof['before']['solver'] = 'old'
        with self.assertRaises(ValueError):
            bake_inputs(snapshot,proof)


if __name__ == '__main__':
    unittest.main()
