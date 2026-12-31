"""Framing, restarts, bounded concurrency, privacy and role-specific HTTP routes."""
import base64
from concurrent.futures import Future, ThreadPoolExecutor
import http.client
from io import BytesIO
import json
from pathlib import Path
from queue import Queue
import struct
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
import zlib

HERE = Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[1]))
from computers import Bridge, Computers, MAX_JSON, MAX_RAW, frame_header, read_frame, write_frame

TMP = HERE.parents[2] / 'work' / 'tmp'
FAKE = (sys.executable, '-B', '-X', 'utf8', str(HERE.with_name('fake_bridge.py')))


def tiny_png():
    def chunk(kind, raw):
        return struct.pack('>I', len(raw)) + kind + raw + struct.pack('>I', zlib.crc32(kind + raw))

    header = struct.pack('>2I5B', 1, 1, 8, 2, 0, 0, 0)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header) + chunk(b'IDAT', zlib.compress(b'\0\1\2\3')) + chunk(b'IEND', b'')


def wait_for(predicate, seconds=2):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        if value := predicate():
            return value
        time.sleep(.01)
    raise AssertionError('The fixture never reached the expected state.')


class ShortReads(BytesIO):
    def readinto(self, chunk):
        return super().readinto(chunk[:1])


class ShortWrites(BytesIO):
    def write(self, chunk):
        return super().write(chunk[:2])


class FramingTest(unittest.TestCase):
    def test_timeout_only_removes_its_own_request(self):
        bridge = Bridge(probe=lambda: True)
        proc = bridge.proc = object()
        bridge.queue = Queue()
        other = bridge.pending[90] = Future()
        bridge.deadlines[90] = ('nia', time.monotonic() + 20)
        with patch.object(bridge, '_drop', side_effect=AssertionError('The bridge must stay up.')):
            for op in ('shot', 'watch', 'terminal'):
                answer, _ = bridge.call({'op': op, 'pc': 'leo'}, timeout=0, proc=proc)
                self.assertFalse(answer['ok'])
                self.assertIn('did not reply', answer['why'])
                self.assertEqual(bridge.pending, {90: other})
                self.assertEqual(set(bridge.deadlines), {90})
                self.assertIs(bridge.proc, proc)
                self.assertFalse(other.done())

    def test_all_cut_points_and_partial_writes(self):
        req, content = {'id': 7, 'ok': True, 'text': '桜'}, b'\x00\xffblob'
        buf = ShortWrites()
        write_frame(buf, req, content)
        serialized = buf.getvalue()
        self.assertEqual(read_frame(ShortReads(serialized)), ({**req, 'bytes': 6}, content))
        for point in range(len(serialized)):
            with self.subTest(point=point), self.assertRaises(EOFError):
                read_frame(ShortReads(serialized[:point]))

    def test_reject_oversized_invalid_and_duplicate_metadata(self):
        for size in (0, MAX_JSON + 1, 2 ** 32 - 1):
            with self.subTest(size=size), self.assertRaises(ValueError):
                read_frame(BytesIO(struct.pack('>I', size)))
        for packet in (b'null', b'[]', b'\xff', b'{"x":NaN}', b'{"x":1e999}', b'{"x":0,"x":1}',
                       b'{"bytes":true}', b'{"bytes":-1}', ('{"bytes":%d}' % (MAX_RAW + 1)).encode()):
            with self.subTest(packet=packet), self.assertRaises(ValueError):
                read_frame(BytesIO(struct.pack('>I', len(packet)) + packet))
        with self.assertRaises(ValueError):
            frame_header({'text': 'x' * MAX_JSON})


class BridgeTest(unittest.TestCase):
    def bridge(self, *options):
        bridge = Bridge(FAKE + options, probe=lambda: True, backoff=.02)
        self.addCleanup(bridge.close)
        return bridge

    def test_one_computer_does_not_queue_behind_the_other(self):
        bridge = self.bridge('--split')
        self.assertEqual(bridge.call({'op': 'hello'})[0]['version'], 1)
        with ThreadPoolExecutor(3) as pool:
            first = pool.submit(bridge.call, {'op': 'cycle', 'pc': 'leo', 'delay': .35})
            wait_for(lambda: bool(bridge.pending))
            second = pool.submit(bridge.call, {'op': 'cycle', 'pc': 'leo'})
            fast = pool.submit(bridge.call, {'op': 'cycle', 'pc': 'nia'})
            self.assertEqual(fast.result(timeout=.25)[0]['count'], 1)
            self.assertFalse(second.done())
            self.assertEqual(first.result()[0]['count'], 1)
            self.assertEqual(second.result()[0]['count'], 2)

    def test_5000_requests_release_the_request_table(self):
        bridge = self.bridge()
        for index in range(5000):
            pc = 'leo' if index % 2 == 0 else 'nia'
            result, raw = bridge.call({'op': 'cycle', 'pc': pc})
            self.assertEqual((result['count'], result['pc'], raw), (index // 2 + 1, pc, b''))
        self.assertFalse(bridge.pending)
        self.assertFalse(bridge.deadlines)
        self.assertEqual(bridge.sequence, 5000)

    def test_queue_deadline_allows_earlier_command_to_finish(self):
        bridge = self.bridge()
        bridge.call({'op': 'hello'})
        with ThreadPoolExecutor(2) as pool:
            slow = pool.submit(bridge.call, {'op': 'cycle', 'pc': 'leo', 'delay': .25}, b'', .5)
            wait_for(lambda: bool(bridge.pending))
            queued = pool.submit(bridge.call, {'op': 'cycle', 'pc': 'leo'}, b'', .1)
            self.assertTrue(slow.result()[0]['ok'])
            self.assertTrue(queued.result()[0]['ok'])

    def test_dies_before_hello_and_at_every_response_boundary(self):
        early = self.bridge('--early-crash')
        self.assertFalse(early.call({'op': 'hello'})[0]['ok'])
        bridge = self.bridge()
        modes = ('before', 'header', 'json', 'payload', 'length', 'raw-length', 'broken', 'answer')
        for index, mode in enumerate(modes):
            with self.subTest(mode=mode):
                started = time.monotonic()
                result, _ = bridge.call({'op': 'fault', 'pc': 'leo', 'mode': mode})
                self.assertEqual(result['ok'], mode == 'answer')
                wait_for(lambda: bridge.proc is None)
                self.assertFalse(bridge.pending)
                delay = min(60, bridge.backoff * 2 ** index)
                self.assertEqual(bridge.failures, index + 1)
                self.assertGreaterEqual(bridge.retry_at - started + .000001, delay)
                wait_for(lambda: time.monotonic() >= bridge.retry_at, seconds=delay + 1)
                self.assertTrue(bridge.call({'op': 'hello'})[0]['ok'])

    def test_stall_and_close_wake_pending_calls(self):
        bridge = self.bridge()
        with ThreadPoolExecutor(18) as pool:
            long = pool.submit(bridge.call, {'op': 'fault', 'pc': 'leo', 'mode': 'hold'}, b'', .25)
            wait_for(lambda: len(bridge.pending) == 1)
            queued = [pool.submit(bridge.call, {'op': 'cycle', 'pc': 'leo'}) for _ in range(15)]
            wait_for(lambda: len(bridge.pending) == 16)
            busy, _ = bridge.call({'op': 'cycle', 'pc': 'nia'})
            self.assertIn('16 requests', busy['why'])
            self.assertIn('0.25 s', long.result(timeout=1)[0]['why'])
            self.assertTrue(all(not future.done() for future in queued))
            bridge.close()
            self.assertTrue(all(not future.result(timeout=1)[0]['ok'] for future in queued))
        self.assertFalse(bridge.pending)


class ComputersTest(unittest.TestCase):
    def setUp(self):
        TMP.mkdir(parents=True, exist_ok=True)
        self.folder = tempfile.TemporaryDirectory(prefix='pc-test-', dir=TMP)
        self.addCleanup(self.folder.cleanup)
        self.calls = 0

        def probe():
            self.calls += 1
            return True

        self.pcs = Computers(self.folder.name, FAKE, probe=probe, backoff=.02, lease_seconds=.2)
        self.addCleanup(self.pcs.close)

    def call(self, op, pc='leo', resident=False, **fields):
        return self.pcs.handle({'op': op, 'pc': pc, **fields}, resident=resident)

    def test_lazy_probe_and_missing_installation(self):
        misses = []

        def probe():
            misses.append(True)
            return False

        missing = Computers(self.folder.name, FAKE, probe=probe)
        self.addCleanup(missing.close)
        self.assertEqual(misses, [])
        hello = missing.handle({'op': 'hello'})
        self.assertFalse(hello['installed'])
        self.assertIn('setup.py', hello['setup'])
        self.assertFalse(missing.handle({'op': 'start', 'pc': 'leo'})['ok'])
        self.assertEqual(len(misses), 1)
        self.assertIsNone(missing.bridge.proc)
        self.assertEqual(self.calls, 0)

    def test_hello_reason_survives_retry_and_clears_after_success(self):
        busy = Computers(self.folder.name, FAKE + ('--busy-once',), probe=lambda: True, backoff=1)
        self.addCleanup(busy.close)
        with self.assertRaisesRegex(ValueError, r'Another open Egg uses the two computers\. Close it first'):
            busy._ready()
        with self.assertRaisesRegex(ValueError, r'Another open Egg uses the two computers\. Close it first\. The computer connection will retry in [0-9]+ s\.'):
            busy._ready()
        busy.bridge.command = FAKE
        time.sleep(1.01)
        self.assertIsNotNone(busy._ready())
        self.assertIsNone(busy.bridge.retry_reason)

    def test_profile_lease_shots_and_private_input(self):
        self.assertEqual(self.calls, 0)
        self.assertTrue(self.call('start', resident=True)['ok'])
        self.assertTrue(self.call('start', pc='nia')['ok'])
        self.assertEqual(self.calls, 1)
        first, second = (self.call('context', pc=pc, resident=True) for pc in ('leo', 'nia'))
        self.assertTrue(first['hasPassword'] and second['hasPassword'])
        self.assertNotIn('password', first)
        self.assertNotIn('password', second)
        host_leo, host_nia = (self.call('context', pc=pc) for pc in ('leo', 'nia'))
        self.assertNotEqual(host_leo['password'], host_nia['password'])
        self.assertEqual(first['freeDisk'], 24576)
        self.assertNotIn('password', json.dumps(self.call('hello')))
        self.assertFalse(self.call('password', resident=True, text='test fixture only')['ok'])
        self.assertTrue(self.call('password', text='fixture-password-only')['ok'])
        frame = wait_for(lambda: self.pcs.monitor('leo')['n'])
        self.assertTrue(self.pcs.jpeg('leo', frame).startswith(b'\xff\xd8'))
        self.assertIsNone(self.pcs.jpeg('nia', frame))
        self.assertIsNone(self.pcs.jpeg('leo', frame + 1))
        shot = self.call('shot', resident=True)
        self.assertTrue(shot['image'].startswith('data:image/jpeg;base64,'))
        repeated = self.call('shot', resident=True, n=shot['n'])
        self.assertFalse(repeated['changed'])
        self.assertNotIn('image', repeated)
        self.assertTrue(self.call('type', resident=True, private=True, text='fixture secret')['ok'])
        self.assertTrue(self.pcs.monitor('leo')['hidden'])
        self.assertIsNone(self.pcs.jpeg('leo', frame))
        guest = self.call('context', resident=True, guest=True)
        self.assertTrue(guest['hidden'])
        self.assertNotIn('password', guest)
        self.assertNotIn('image', self.call('shot', resident=True, guest=True))
        self.assertFalse(self.call('terminal', resident=True, guest=True)['ok'])
        self.assertFalse(self.call('read', resident=True, guest=True)['ok'])
        self.assertTrue(self.call('shot', resident=True, n=shot['n'])['changed'])
        self.assertTrue(self.call('privacy', hidden=False)['ok'])
        self.assertGreater(wait_for(lambda: self.pcs.monitor('leo')['n']), frame)
        wait_for(lambda: self.pcs.watching['leo'] == 0)
        self.assertTrue(self.call('type', text='fixture-password-only')['ok'])
        self.assertTrue(self.pcs.monitor('leo')['hidden'])
        self.assertTrue(self.pcs.handle({'op': 'settings', 'startWithEgg': True})['ok'])
        self.pcs.close()
        restarted = Computers(self.folder.name, FAKE, probe=lambda: True, backoff=.02)
        self.addCleanup(restarted.close)
        self.assertTrue(restarted.monitor('leo')['hidden'])
        wait_for(lambda: restarted.connection)
        self.assertTrue(restarted.handle({'op': 'hello'})['startWithEgg'])

    def test_invalid_parameters_transfer_and_async_job(self):
        self.assertTrue(self.call('start')['ok'])
        invalid = (('click', {'x': 1001, 'y': 2}), ('click', {'x': True, 'y': 2}), ('key', {'keys': 'x\n'}),
                   ('run', {'command': 'x', 'wait': float('nan')}), ('run', {'command': 'x', 'wait': 121}),
                   ('files', {'path': '/drive/../etc'}), ('get', {'path': '/drive\\x'}),
                   ('put', {'path': '/drive/a.py', 'data': '%'}), ('shot', {'box': [800, 0, 201, 100]}))
        for op, fields in invalid:
            with self.subTest(op=op, fields=fields):
                self.assertFalse(self.call(op, **fields)['ok'])
        original = b'just a fixture\x00\xff'
        encoded = base64.b64encode(original).decode('ascii')
        self.assertFalse(self.call('put', resident=True, path='/drive/item', data=encoded)['ok'])
        self.assertTrue(self.call('put', path='/drive/world/item', data=encoded)['ok'])
        self.assertEqual(self.call('get', path='/drive/world/item')['data'], encoded)
        self.assertEqual(self.pcs.transfer('get', 'leo', 'world/item')[1], original)
        self.assertFalse(self.pcs.transfer('get', 'leo', '/drive/item')[0]['ok'])
        done = self.call('run', resident=True, command='exit 7', wait=1)
        self.assertEqual(done['code'], 7)
        self.assertNotIn('job', done)
        running = self.call('run', resident=True, command='slow', wait=.01)
        self.assertFalse(running['done'])
        self.assertFalse(self.call('job', pc='nia', resident=True, job=running['job'])['ok'])
        self.assertFalse(self.call('job', resident=True, job=running['job'])['done'])
        self.assertEqual(wait_for(lambda: (row := self.call('job', resident=True, job=running['job']))['done'] and row)['code'], 0)
        self.assertFalse(self.call('job', resident=True, job=running['job'])['ok'])


class HttpTest(unittest.TestCase):
    def test_computer_roles_and_noncacheable_jpeg(self):
        from pc_routes import used_made
        import server
        TMP.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix='pc-http-', dir=TMP) as folder:
            with patch.object(server, 'Computers', lambda data: Computers(data, FAKE, probe=lambda: True)):
                room = server.Room(0, folder, 22, 40)
            thread = threading.Thread(target=room.serve_forever, daemon=True)
            thread.start()

            def call(path, role=None, data=None, cross=False):
                headers = {'Origin': 'https://example.invalid' if cross else room.origin}
                if role is not None:
                    headers['X-Room-Key'] = {'host': room.host_key, 'stream': room.stream_key, 'worker': room.runtime.worker_key}[role]
                conn = http.client.HTTPConnection('127.0.0.1', room.server_port, timeout=5)
                try:
                    conn.request('GET' if data is None else 'POST', path, None if data is None else json.dumps(data), headers)
                    res = conn.getresponse()
                    return res.status, res.read(), res.headers
                finally:
                    conn.close()

            try:
                start = {'op': 'start', 'pc': 'leo'}
                self.assertEqual(call('/api/computer', 'stream', start)[0], 403)
                self.assertEqual(call('/api/computer', 'worker', start)[0], 403)
                self.assertEqual(call('/api/computer', 'host', start, cross=True)[0], 403)
                self.assertEqual(call('/api/resident-pc', 'host', start)[0], 403)
                self.assertEqual(call('/api/resident-pc', 'stream', start)[0], 403)
                self.assertTrue(json.loads(call('/api/resident-pc', 'worker', start)[1])['ok'])
                self.assertTrue(json.loads(call('/api/computer', 'host', {'op': 'hello'})[1])['ok'])
                self.assertEqual(call('/pc/leo.json')[0], 403)
                self.assertEqual(call('/pc/leo.json?fps=100', 'stream')[0], 400)
                serial = wait_for(lambda: json.loads(call('/pc/leo.json', 'stream')[1])['n'])
                self.assertEqual(call(f'/pc/leo.jpg?n={serial}')[0], 403)
                self.assertEqual(call(f'/pc/leo.jpg?n={serial + 1}', 'stream')[0], 404)
                status, picture, headers = call(f'/pc/leo.jpg?n={serial}', 'stream')
                self.assertEqual(status, 200)
                self.assertTrue(picture.startswith(b'\xff\xd8'))
                self.assertTrue(headers['Content-Type'].startswith('image/jpeg'))
                self.assertEqual(headers['Cache-Control'], 'no-store')
                self.assertEqual(call('/made/' + 'a' * 64)[0], 403)
                self.assertEqual(call('/made/' + 'a' * 64, 'stream')[0], 404)
                image = base64.b64encode(tiny_png()).decode('ascii')
                export = {'op': 'export', 'pc': 'leo', 'path': 'world/fixture.png', 'data': image}
                self.assertEqual(call('/api/resident-pc', 'stream', export)[0], 403)
                self.assertTrue(json.loads(call('/api/resident-pc', 'worker', export)[1])['ok'])
                bring = {'op': 'bring', 'pc': 'leo', 'path': 'world/fixture.png', 'used': []}
                asset = json.loads(call('/api/resident-pc', 'worker', bring)[1])['asset']
                status, picture, headers = call('/made/' + asset['hash'], 'stream')
                self.assertEqual(status, 200)
                self.assertTrue(headers['Content-Type'].startswith('image/png'))
                self.assertEqual(picture, tiny_png())
                self.assertFalse(json.loads(call('/api/resident-pc', 'worker', {**export, 'path': '/drive/fixture.png'})[1])['ok'])
                self.assertFalse(json.loads(call('/api/resident-pc', 'worker', {**export, 'data': 'bogus'})[1])['ok'])
                hidden = {'op': 'privacy', 'pc': 'leo', 'hidden': True}
                self.assertTrue(json.loads(call('/api/computer', 'host', hidden)[1])['ok'])
                self.assertFalse(json.loads(call('/api/resident-pc', 'worker', {**export, 'guest': True})[1])['ok'])
                self.assertFalse(json.loads(call('/api/resident-pc', 'worker', {**bring, 'guest': True})[1])['ok'])
                preview = {'op': 'shot', 'pc': 'leo', 'operatorPreview': True}
                for role in (None, 'stream', 'worker'):
                    self.assertEqual(call('/api/computer', role, preview)[0], 403)
                self.assertEqual(call('/api/computer', 'host', preview, cross=True)[0], 403)
                self.assertTrue(json.loads(call('/api/computer', 'host', {**start, 'pc': 'nia'})[1])['ok'])
                for pc in ('leo', 'nia'):
                    query = {**preview, 'pc': pc}
                    # Leo was hidden manually. Nia starts visible and enters private input.
                    entry = {'pc': pc, 'op': 'type', 'private': True, 'text': 'fixture only'}
                    self.assertTrue(json.loads(call('/api/resident-pc', 'worker', entry)[1])['ok'])
                    status, body, headers = call('/api/computer', 'host', query)
                    self.assertEqual(status, 200)
                    self.assertEqual(headers['Cache-Control'], 'no-store')
                    shot = json.loads(body)
                    self.assertTrue(shot['image'].startswith('data:image/jpeg;base64,'))
                    repeat = json.loads(call('/api/computer', 'host', {**query, 'n': shot['n']})[1])
                    self.assertFalse(repeat['changed'])
                    self.assertNotIn('image', repeat)
                    for role in ('host', 'stream', 'worker'):
                        meta = json.loads(call(f'/pc/{pc}.json?operatorPreview=true', role)[1])
                        self.assertTrue(meta['hidden'])
                        self.assertEqual(meta['n'], 0)
                        self.assertEqual(call(f"/pc/{pc}.jpg?n={shot['n']}", role)[0], 404)
                    for flags in ({'guest': True}, {'publicOnly': True}):
                        result = json.loads(call('/api/resident-pc', 'worker', {**query, **flags})[1])
                        self.assertTrue(result['hidden'])
                        self.assertNotIn('image', result)
                    for flags in ({}, {'operatorPreview': 'true'}, {'operatorPreview': True, 'publicOnly': True}):
                        result = json.loads(call('/api/computer', 'host', {'op': 'shot', 'pc': pc, **flags})[1])
                        self.assertTrue(result['hidden'])
                        self.assertNotIn('image', result)
                snapshot = room.data / 'backups' / 'egg-fixture.json'
                snapshot.parent.mkdir()
                saved = 'a' * 64
                snapshot.write_bytes(b' ' * 65505 + json.dumps({'madeAssets': {saved: {}}}).encode())
                self.assertEqual(used_made(room, [asset['hash']]), {asset['hash'], saved})
                self.assertIsNone(used_made(room, ['bogus']))
            finally:
                room.shutdown()
                room.close_all()
                thread.join(timeout=2)


if __name__ == '__main__':
    unittest.main()
