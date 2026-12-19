"""Private candidate reader checks. Run python -B tests/test_candidates.py."""
import asyncio
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import candidates


class Candidates(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory(dir=ROOT)
        self.addCleanup(scratch.cleanup)
        self.directory = Path(scratch.name)
        (self.directory / 'candidates').mkdir()
        self.path = self.directory / 'candidates' / 'Leo.json'
        self.models = {'base': True, 'next': False}
        self.report = dict(owner='Leo', rig='hand-v1/rig-v2', sequence=1,
                           kind='trial', heldOut=True,
                           baseline={'thinking': 'base', 'vision': 'base'},
                           candidate={'thinking': 'next', 'vision': 'base'},
                           cases=[dict(id='first', group='solo', check='grip',
                                       before=False, after=True)])

    def write(self):
        self.path.write_text(json.dumps(self.report), encoding='utf8')

    def test_catalog_and_schema(self):
        def read():
            self.write()
            return candidates._read(self.path, 'Leo', lambda: self.models)

        self.assertEqual(read(), self.report)
        self.report['owner'] = 'Nia'
        self.assertRaises(ValueError, read)
        self.report['owner'] = 'Leo'
        self.report['candidate']['vision'] = 'next'
        self.assertRaises(ValueError, read)
        self.report['candidate']['vision'] = 'missing'
        self.assertRaises(ValueError, read)
        self.report['candidate']['vision'] = 'base'
        self.report['cases'][0]['prompt'] = 'not accepted'
        self.assertRaises(ValueError, read)
        self.path.write_bytes(b'x' * (candidates.LIMIT + 1))
        with self.assertRaises(ValueError):
            candidates._read(self.path, 'Leo', lambda: self.models)

    async def test_deliver_only_once_per_host(self):
        self.write()
        sent = []

        class Host:
            closed = False

            async def send_json(self, command):
                sent.append(command)

        first, second = Host(), Host()
        current = None
        hosts = iter([first, first, second, second])

        async def clock(_):
            nonlocal current
            current = next(hosts, None)
            if current is None:
                raise asyncio.CancelledError()

        with patch('candidates.asyncio.sleep', clock):
            with self.assertRaises(asyncio.CancelledError):
                await candidates.watch_candidates(self.directory, lambda: current, lambda: self.models)
        self.assertEqual(sent, [dict(type='candidate', name='Leo', report=self.report)] * 2)


if __name__ == '__main__':
    unittest.main()
