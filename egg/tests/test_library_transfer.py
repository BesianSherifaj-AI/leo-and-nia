"""The worker can import catalogue creations using the ordinary made-asset store."""
import hashlib
import io
import json
from pathlib import Path
import sys
import tempfile
import threading
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import archive
import pc_routes
from server import Handler, Room


class LibraryTransfer(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.room = self.open_room()
        self.model = next(m for m in json.loads((pc_routes.LIBRARY / 'index.json').read_bytes())['models']
                          if m['id'] == 'food_apple_01')

    def open_room(self):
        return SimpleNamespace(lock=threading.Lock(), data=self.folder, made=None, computers=Mock(),
                               origin='http://localhost', host_key='host', stream_key='stream',
                               runtime=SimpleNamespace(worker_key='worker'), save_file=self.folder/'egg.json',
                               revision=0, vault=archive.Vault(self.folder/'vault'), remember=lambda: None)

    def route(self, path, body=None, key='worker', origin='http://localhost'):
        raw = json.dumps(body).encode()
        h = object.__new__(Handler)
        h.server, h.path, h.rfile = self.room, path, io.BytesIO(raw)
        h.headers = {'Host':'localhost', 'Origin':origin, 'X-Room-Key':key, 'Content-Length':len(raw)}
        h.respond = lambda result, code=200, kind='application/json': (code, result if isinstance(result, bytes) else json.loads(json.dumps(result)))
        return h.do_GET() if body is None else h.do_POST()

    def library(self, **more):
        return self.route('/api/resident-pc', {'op':'library', 'id':self.model['id'], 'used':[], **more})

    def test_descriptor_matches_bring_and_serves_after_save_and_reopen(self):
        code, result = self.library()
        self.assertEqual(code, 200)
        self.assertTrue(result['ok'], result)
        self.room.computers.transfer.assert_not_called()
        raw = (pc_routes.LIBRARY/self.model['file']).read_bytes()
        self.room.computers.transfer.return_value = ({'ok':True}, raw)
        self.assertEqual(self.route('/api/resident-pc', {'op':'bring', 'pc':'leo',
                            'path':'/drive/world/food_apple_01.glb'}), (200, result))
        asset = result['asset']
        state = dict(version=1, session='library', people={}, items={}, minds={}, chat=[],
                     madeAssets={asset['hash']:asset})
        Room.save(self.room, dict(state=state, revision=0))
        self.room = self.open_room()
        saved = Room.load(self.room)['state']['madeAssets'][asset['hash']]
        self.assertEqual(saved, asset)
        code, normalized = self.route('/made/'+saved['hash'])
        self.assertEqual(code, 200)
        self.assertEqual(hashlib.sha256(normalized).hexdigest(), saved['hash'])
        self.assertEqual(len(normalized), saved['bytes'])
        self.assertNotEqual(saved['hash'], self.model['sha256'])

    def test_authorized_worker_only(self):
        body = {'op':'library', 'id':self.model['id']}
        for key in ('unknown', 'host', 'stream'):
            self.assertEqual(self.route('/api/resident-pc', body, key=key)[0], 403)
        self.assertEqual(self.route('/api/resident-pc', body, origin='')[0], 403)
        self.assertEqual(self.route('/api/computer', body, key='host')[0], 403)
        self.assertIsNone(self.room.made)

    def test_requires_an_exact_known_id(self):
        for unknown in ('unknown', '', '..', '../index', 'apple/food_apple_01', self.model['file'], '..\\index.json',
                        '/etc/passwd', 'C:\\Windows\\win.ini', str(pc_routes.LIBRARY/self.model['file']),
                        self.model['id']+'\n', self.model['id'].upper(), None, 1, [self.model['id']], {}):
            self.assertEqual(self.library(id=unknown), (200, {'ok':False, 'why':'Unknown library model.'}))
        self.assertIsNone(self.room.made)

    def test_content_must_match_catalogue_hash(self):
        lib=self.folder/'library'
        path=lib/self.model['file']
        path.parent.mkdir(parents=True)
        path.write_bytes(b'x'*self.model['bytes'])
        (lib/'index.json').write_text(json.dumps({'version':1,'models':[self.model]}))
        with patch.object(pc_routes, 'LIBRARY', lib):
            self.assertEqual(self.library(), (200, {'ok':False, 'why':'The library model does not match its catalogue.'}))
        self.assertIsNone(self.room.made)

    def test_a_catalogue_entry_cannot_point_outside_the_library(self):
        lib = self.folder/'library'
        lib.mkdir()
        (self.folder/'outside.glb').write_bytes(b'x')
        for name in ('../outside.glb', '..\\outside.glb', str(self.folder/'outside.glb'), 'index.json', None):
            (lib/'index.json').write_text(json.dumps({'version':1, 'models':[{**self.model, 'file':name}]}))
            with patch.object(pc_routes, 'LIBRARY', lib):
                self.assertEqual(self.library(), (200, {'ok':False, 'why':'Invalid library model entry.'}))
        self.assertIsNone(self.room.made)

    def test_a_missing_or_broken_catalogue_is_refused_without_an_exception(self):
        lib = self.folder/'library'
        with patch.object(pc_routes, 'LIBRARY', lib):
            self.assertFalse(self.library()[1]['ok'])
            lib.mkdir()
            for text in ('{', '[]', '{"version":1,"models":{}}', '{"version":1,"models":[null]}'):
                (lib/'index.json').write_text(text)
                code, result = self.library()
                self.assertEqual((code, result['ok']), (200, False))
                self.assertTrue(result['why'])


if __name__ == '__main__':
    unittest.main()
