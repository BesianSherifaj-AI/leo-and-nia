"""Protocol fixture. It never launches a desktop, browser or command."""
import argparse
import os
from pathlib import Path
from queue import Queue
import struct
import sys
import threading
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from computers import MAX_JSON, MAX_RAW, PCS, frame_header, read_frame, write_frame


class Fake:
    def __init__(self, split=False, busy_once=False):
        self.split = split
        self.busy_once = busy_once
        self.lock = threading.Lock()
        self.rows = {pc: dict(state='off', since=0, ip=None, frozen=False, fresh=False,
                             internet=False, filter=True, user=pc) for pc in PCS}
        self.queues = {pc: Queue(32) for pc in PCS}
        self.files = {pc: {} for pc in PCS}
        self.screens = {pc: 0 for pc in PCS}
        self.watched = {pc: (0, -1) for pc in PCS}
        self.text = {pc: '' for pc in PCS}
        self.count = {pc: 0 for pc in PCS}
        for pc in PCS:
            threading.Thread(target=self.machine, args=(pc,), daemon=True).start()
        threading.Thread(target=self.watch, daemon=True).start()

    def send(self, row, raw=b''):
        stream = sys.stdout.buffer
        with self.lock:
            if self.split and len(raw) < 1024:
                frame = frame_header(row, raw) + raw
                for part in (frame[:1], frame[1:5], frame[5:17], frame[17:]):
                    stream.write(part)
                    stream.flush()
                    time.sleep(.001)
            else:
                write_frame(stream, row, raw)

    def answer(self, req, raw=b'', **fields):
        self.send({'id': req['id'], 'ok': True, **fields}, raw)

    def bad(self, req, why):
        self.answer(req, ok=False, why=why)

    def screen(self, pc):
        return b'\xff\xd8' + bytes((PCS.index(pc),)) + str(self.screens[pc]).encode() + b'\xff\xd9'

    def watch(self):
        while True:
            for pc, (fps, seen) in self.watched.copy().items():
                n = self.screens[pc]
                if fps and self.rows[pc]['state'] == 'on' and n != seen:
                    self.watched[pc] = fps, n
                    self.send({'event': 'screen', 'pc': pc, 'n': n, 'w': 1280, 'h': 720}, self.screen(pc))
            time.sleep(.05)

    @staticmethod
    def fault(req):
        stream = sys.stdout.buffer
        mode = req.get('mode')
        if mode == 'hold':
            time.sleep(30)
        if mode == 'header':
            stream.write(b'\x00\x00')
        if mode == 'json':
            stream.write(struct.pack('>I', 24) + b'{"partial":')
        if mode == 'payload':
            stream.write(frame_header({'id': req['id'], 'ok': True}, b'12345') + b'12')
        if mode == 'length':
            stream.write(struct.pack('>I', MAX_JSON + 1))
        if mode == 'raw-length':
            packet = ('{"bytes":%d}' % (MAX_RAW + 1)).encode()
            stream.write(struct.pack('>I', len(packet)) + packet)
        if mode == 'broken':
            stream.write(struct.pack('>I', 2) + b'{?')
        if mode == 'answer':
            write_frame(stream, {'id': req['id'], 'ok': True})
        stream.flush()
        os._exit(1)

    def machine(self, pc):
        while True:
            req, raw = self.queues[pc].get()
            op = req['op']
            row = self.rows[pc]
            self.count[pc] += 1
            if op == 'cycle':
                time.sleep(req.get('delay', 0))
                self.answer(req, count=self.count[pc], pc=pc)
                continue
            if op == 'fault':
                self.fault(req)
            if op in ('start', 'stop', 'restart', 'freeze', 'restore', 'original'):
                wanted = 'off' if op == 'stop' else 'on'
                if wanted != row['state'] or op in ('restart', 'freeze', 'restore', 'original'):
                    row['state'] = wanted
                    row['since'] += 1
                    self.screens[pc] += 1
                    self.send({'event': 'state', 'pc': pc, **row})
                row['frozen'] = (row['frozen'] or op == 'freeze') and op != 'original'
                self.answer(req, **row)
                continue
            if op == 'settings':
                row.update({field: req[field] for field in ('fresh', 'filter', 'internet') if field in req})
                self.answer(req, **{field: row[field] for field in ('fresh', 'filter', 'internet')})
                continue
            if row['state'] != 'on':
                self.bad(req, 'The computer is off.')
                continue
            if op == 'watch':
                self.watched[pc] = req['fps'], -1
                self.answer(req)
            elif op == 'shot':
                self.answer(req, self.screen(pc), w=req['width'], h=req['width'] * 9 // 16)
            elif op == 'stats':
                self.answer(req, cpu=0, memory={'used': 384, 'limit': 4096}, disk={'used': 8192, 'limit': 32768},
                            uptime=0, programs=[])
            elif op == 'files':
                rows = [{'name': Path(name).name, 'dir': False, 'size': len(blob), 'time': 0}
                        for name, blob in self.files[pc].items() if name.rsplit('/', 1)[0] == req['path']]
                self.answer(req, files=rows)
            elif op == 'put':
                if len(self.files[pc]) >= 64 or sum(map(len, self.files[pc].values())) + len(raw) > 24_000_000:
                    self.bad(req, 'The fixture drive is full.')
                else:
                    self.files[pc][req['path']] = raw
                    self.answer(req)
            elif op == 'get':
                blob = self.files[pc].get(req['path'])
                if blob is None or len(blob) > req['max']:
                    self.bad(req, 'The file is missing or too large.')
                else:
                    self.answer(req, blob, bytes=len(blob))
            elif op == 'run':
                code = 7 if req['command'].startswith('exit 7') else 0
                text = 'fixture terminal\n'
                self.screens[pc] += 1
                if req['command'].startswith('slow'):
                    self.slow = {**getattr(self, 'slow', {}), pc: time.monotonic() + .15}
                    self.answer(req, done=False, code=None, text='fixture terminal', job='1:0')
                else:
                    self.finish(pc, text)
                    self.answer(req, done=True, code=code, text=text, job='1:0')
            elif op == 'job':
                done = time.monotonic() >= getattr(self, 'slow', {}).get(pc, 0)
                self.answer(req, done=done, code=0 if done else None, text='fixture terminal', job=req['job'])
            elif op == 'terminal':
                self.answer(req, text=self.text[pc])
            elif op in ('search', 'read'):
                self.screens[pc] += 1
                if op == 'search':
                    self.answer(req, results=[{'title': 'fixture page', 'url': 'https://example.invalid', 'text': 'fixture'}])
                else:
                    self.answer(req, title='fixture page', url='https://example.invalid', text='fixture text', more=False, links=[])
            elif op == 'windows':
                self.answer(req, windows=[])
            else:
                if op != 'password':
                    self.screens[pc] += 1
                self.answer(req)

    def finish(self, pc, text):
        self.text[pc] = (self.text[pc] + text)[-6000:]

    def main(self):
        source = sys.stdin.buffer
        while True:
            try:
                req, raw = read_frame(source)
            except EOFError:
                break
            if req['op'] == 'hello':
                if self.busy_once:
                    self.busy_once = False
                    self.bad(req, 'Another open Egg uses the two computers. Close it first')
                else:
                    self.answer(req, version=1, pcs=self.rows)
            elif 'pc' in req:
                self.queues[req['pc']].put((req, raw))
            else:
                self.bad(req, 'The test request needs a computer.')


if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    cli.add_argument('--split', action='store_true')
    cli.add_argument('--early-crash', action='store_true')
    cli.add_argument('--busy-once', action='store_true')
    args = cli.parse_args()
    if args.early_crash:
        sys.exit(1)
    Fake(args.split, args.busy_once).main()
