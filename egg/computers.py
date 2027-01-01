"""Private, bounded stdio connection to the two Linux desks."""
import base64
from concurrent.futures import Future, TimeoutError
import hashlib
import json
import math
import os
from pathlib import Path
from queue import Full, Queue
import re
import secrets
import struct
import subprocess
import threading
import time


PCS = ('leo', 'nia')
STATES = ('off', 'starting', 'on', 'stopping', 'failed')
MAX_JSON = 256 * 1024
MAX_RAW = 32 * 1024 * 1024
MAX_FILE = 12_000_000
MAX_PICTURE = 4 * 1024 * 1024
MAX_PENDING = 16
MAX_REASON = 1000
SETUP = 'py -3.11 egg/linux/setup.py'
DISTRIBUTION = 'LeoNia'
HOME = Path(__file__).resolve().parent / 'data'  # the data folder of this Egg when --data is not given
NO_DESKS = 'This data folder has no Linux computers of its own, so they are off in this Egg.'


def bridge_command(name):
    return ('wsl.exe', '-d', name, '-u', 'root', '--cd', '/', '--exec', '/opt/egg/bridge')


COMMAND = bridge_command(DISTRIBUTION)
HELLO = 75  # seconds: a cold start of WSL and a busy disk come first
SHUTDOWN = 20  # allow the bridge to stop the two guests after EOF
NO_WINDOW = getattr(subprocess, 'CREATE_NO_WINDOW', 0)
TIME = {'start': 60, 'stop': 40, 'restart': 90, 'freeze': 90, 'restore': 90, 'original': 100,
        'terminal': 45, 'job': 65, 'run': 185, 'open': 115, 'files': 25, 'focus': 20, 'close': 20,
        'password': 35, 'password_status': 35, 'settings': 185, 'search': 115, 'read': 115, 'get': 85, 'put': 65, 'shot': 10, 'watch': 10}
RESIDENT = frozenset('context shot job click move down up drag scroll type credential key run terminal open windows focus close search read files stats start stop freeze restore restart'.split())


class ComputerError(ValueError):
    pass


def failure(why):
    return {'ok': False, 'why': why}


def plain_reason(value):
    if not isinstance(value, str):
        return None
    value = ''.join(char if char.isprintable() else ' ' for char in value)
    value = ' '.join(value.split())
    return value[:MAX_REASON].rstrip() or None


def _reject_value(_):
    raise ValueError('Non-finite JSON number')


def _finite(value):
    parsed = float(value)
    if not math.isfinite(parsed):
        _reject_value(value)
    return parsed


def _object(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError('Duplicate JSON key')
    return obj


def _read_exact(stream, size):
    data = bytearray(size)
    remaining = memoryview(data)
    while remaining:
        got = stream.readinto(remaining)
        if not got:
            raise EOFError('Bridge closed a frame')
        remaining = remaining[got:]
    return bytes(data)


def read_frame(stream):
    size = struct.unpack('>I', _read_exact(stream, 4))[0]
    if not 0 < size <= MAX_JSON:
        raise ValueError('Invalid JSON frame size')
    packet = json.loads(_read_exact(stream, size).decode('utf-8'), object_pairs_hook=_object,
                        parse_constant=_reject_value, parse_float=_finite)
    if not isinstance(packet, dict):
        raise ValueError('Invalid frame object')
    size = packet.get('bytes', 0)
    if type(size) is not int or not 0 <= size <= MAX_RAW:
        raise ValueError('Invalid payload size')
    return packet, _read_exact(stream, size)


def frame_header(packet, raw=b''):
    if len(raw) > MAX_RAW:
        raise ValueError('Payload is too large')
    if raw or 'bytes' in packet:
        packet = {**packet, 'bytes': len(raw)}
    encoded = json.dumps(packet, ensure_ascii=False, allow_nan=False, separators=(',', ':')).encode('utf-8')
    if not 0 < len(encoded) <= MAX_JSON:
        raise ValueError('JSON frame is too large')
    return struct.pack('>I', len(encoded)) + encoded


def write_frame(stream, packet, raw=b''):
    for part in (frame_header(packet, raw), raw):
        rest = memoryview(part)
        while rest:
            size = stream.write(rest)
            if not size:
                raise OSError('Bridge stopped accepting requests')
            rest = rest[size:]
    stream.flush()


def installed(name=DISTRIBUTION):
    try:
        probe = subprocess.run(('wsl.exe', '-l', '-q'), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                               stdin=subprocess.DEVNULL, timeout=5, creationflags=NO_WINDOW, check=False)
        encoding = 'utf-16-le' if b'\x00' in probe.stdout else 'utf-8-sig'
        names = probe.stdout.decode(encoding, errors='replace').lstrip('\ufeff').splitlines()
        return probe.returncode == 0 and any(row.strip().casefold() == name.casefold() for row in names)
    except (OSError, subprocess.TimeoutExpired):
        return False


def _folder(path):
    """One spelling for a folder, so that two ways of writing it compare as equal."""
    text = str(path)
    for prefix in ('\\\\?\\UNC\\', '\\\\?\\', '\\??\\'):
        if text.startswith(prefix):
            text = ('\\\\' if 'UNC' in prefix else '') + text[len(prefix):]
            break
    try:
        text = os.path.realpath(text)
    except (OSError, ValueError):
        text = os.path.abspath(text)
    return os.path.normcase(os.path.normpath(text))


def same_folder(a, b):
    return _folder(a) == _folder(b)


def owned(data, home=HOME):
    """This Egg's own data folder, or a world kept inside it: every world of one install shares its two computers."""
    own, folder = _folder(home), _folder(data)
    return folder == own or folder.startswith(os.path.join(own, ''))


def distribution(data, home=HOME, table=None):
    """The WSL distribution that belongs to a data folder. `table` is what registered() found."""
    if owned(data, home):
        return DISTRIBUTION
    # Setups before the names followed the folder used "LeoNia" for every --data folder.
    kept = (table or {}).get(DISTRIBUTION.casefold())
    if kept is not None and same_folder(kept, Path(data) / 'linux'):
        return DISTRIBUTION
    return DISTRIBUTION + '-' + hashlib.sha256(_folder(data).encode('utf-8')).hexdigest()[:10]


def registered():
    """Where Windows keeps each WSL distribution: {name in lower case: folder}. None when that cannot be read."""
    try:
        import winreg
    except ImportError:
        return None
    found = {}
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r'Software\Microsoft\Windows\CurrentVersion\Lxss') as root:
            for index in range(winreg.QueryInfoKey(root)[0]):
                try:
                    with winreg.OpenKey(root, winreg.EnumKey(root, index)) as key:
                        name, folder = winreg.QueryValueEx(key, 'DistributionName')[0], winreg.QueryValueEx(key, 'BasePath')[0]
                    if isinstance(name, str) and isinstance(folder, str):
                        found[name.casefold()] = folder
                except OSError:
                    continue
    except FileNotFoundError:
        return {}
    except OSError:
        return None
    return found


class Desks:
    """Which Linux system an Egg may use. `command` is None when the desks are off for this data folder."""

    def __init__(self, name, command, probe, why=None, credential_root=None):
        self.name, self.command, self.probe, self.why = name, command, probe, why
        self.on = command is not None
        self.credential_root = credential_root

    def label(self):
        return f'Linux computers: {self.name}' if self.on else f'Linux computers: off. {self.why}'


def desks(data, home=HOME, registry=registered, probe=installed):
    """The Linux system of one data folder, never the one of another folder.

    The Egg's own data folder, with the worlds inside it, goes by the name "LeoNia" alone. The game may have been
    moved or updated into another folder since the setup, so where the disk lies says nothing against it. Any other
    data folder gets a distribution only when Windows keeps its disk in that folder's own `linux` folder.
    No distribution is ever created here: that is the setup's work, started by a person."""
    if owned(data, home):
        return Desks(DISTRIBUTION, COMMAND, lambda: bool(probe(DISTRIBUTION)), credential_root=home)
    try:
        table = registry()
    except Exception:
        table = None
    name = distribution(data, home, table)
    kept = (table or {}).get(name.casefold())
    if kept is not None and same_folder(kept, Path(data) / 'linux'):
        return Desks(name, bridge_command(name), lambda: bool(probe(name)), credential_root=data)
    return Desks(name, None, lambda: False, NO_DESKS)


class Bridge:
    def __init__(self, command=COMMAND, probe=installed, event=None, lost=None, backoff=1, off=None):
        self.command, self.probe = command, probe
        self.off = off or (NO_DESKS if command is None else None)
        self.event = event or (lambda _proc, _packet, _raw: None)
        self.lost = lost or (lambda _proc: None)
        self.backoff = backoff
        self.lock = threading.RLock()
        self.pending = {}
        self.deadlines = {}
        self.sequence = 0
        self.proc = self.queue = None
        self.available = None
        self.closed = False
        self.failures = 0
        self.retry_at = 0
        self.retry_reason = None

    def ensure(self):
        with self.lock:
            if self.closed:
                raise ComputerError('The Egg is closing the computer connection.')
            if self.off:
                self.available = False
                raise ComputerError(self.off)
            if self.available is None:
                self.available = bool(self.probe())
            if not self.available:
                raise ComputerError('Linux is not installed. Run ' + SETUP + '.')
            if self.proc is not None:
                return self.proc
            remaining = self.retry_at - time.monotonic()
            if remaining > 0:
                retry = f'The computer connection will retry in {math.ceil(remaining)} s.'
                reason = self.retry_reason
                if reason:
                    reason = reason if reason.endswith(('.', '!', '?')) else reason + '.'
                    retry = reason + ' ' + retry
                raise ComputerError(retry)
            try:
                proc = subprocess.Popen(self.command, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                        stderr=subprocess.DEVNULL, bufsize=0, creationflags=NO_WINDOW)
            except OSError:
                self._delay()
                raise ComputerError('The Linux bridge could not start.') from None
            queue = Queue(MAX_PENDING)
            self.proc, self.queue = proc, queue
            threading.Thread(target=self._reader, args=(proc,), name='egg-pc-reader', daemon=True).start()
            threading.Thread(target=self._writer, args=(proc, queue), name='egg-pc-writer', daemon=True).start()
            return proc

    def _delay(self):
        self.failures = min(8, self.failures + 1)
        self.retry_at = time.monotonic() + min(60, self.backoff * 2 ** (self.failures - 1))

    def _detach(self, proc, why):
        with self.lock:
            if proc is not self.proc:
                return False
            queue = self.queue
            self.proc = self.queue = None
            if not self.closed:
                self._delay()
            for future in self.pending.values():
                future.set_result((failure(why), b''))
            self.pending.clear()
            self.deadlines.clear()
        try:
            queue.put_nowait(None)
        except Full:
            pass
        self.lost(proc)
        return True

    def _drop(self, proc, why):
        if self._detach(proc, why):
            try:
                proc.kill()
            except OSError:
                pass

    def _reader(self, proc):
        try:
            while True:
                packet, raw = read_frame(proc.stdout)
                if 'id' not in packet:
                    if not isinstance(packet.get('event'), str):
                        raise ValueError('Invalid event frame')
                    self.event(proc, packet, raw)
                    continue
                if type(packet['id']) is not int or packet['id'] <= 0 or type(packet.get('ok')) is not bool:
                    raise ValueError('Invalid answer frame')
                with self.lock:
                    if proc is not self.proc:
                        return
                    request_id = packet.pop('id')
                    future = self.pending.pop(request_id, None)
                    self.deadlines.pop(request_id, None)
                    if future is not None:
                        future.set_result((packet, raw))
        except (EOFError, OSError, ValueError, RecursionError):
            self._drop(proc, 'The Linux bridge disconnected before replying.')
        finally:
            proc.stdout.close()
            try:
                proc.wait(timeout=2)
            except subprocess.TimeoutExpired:
                pass

    def _writer(self, proc, queue):
        try:
            while (work := queue.get()) is not None:
                request, raw = work
                with self.lock:
                    if proc is not self.proc:
                        break
                    if request['id'] not in self.pending:
                        continue
                write_frame(proc.stdin, request, raw)
        except (OSError, ValueError):
            self._drop(proc, 'The Linux bridge stopped accepting requests.')
        finally:
            proc.stdin.close()

    def call(self, packet, raw=b'', timeout=12, proc=None, idle=False):
        try:
            proc = proc or self.ensure()
            with self.lock:
                if proc is not self.proc:
                    return failure('The Linux bridge disconnected before the request.'), b''
                if len(self.pending) >= MAX_PENDING:
                    return failure('The Linux bridge has 16 requests in progress. Try again after one finishes.'), b''
                pc = packet.get('pc')
                if idle and any(target == pc for target, _ in self.deadlines.values()):
                    return failure('The computer is still finishing an earlier request.'), b''
                self.sequence = self.sequence % (2 ** 31 - 1) + 1
                while self.sequence in self.pending:
                    self.sequence = self.sequence % (2 ** 31 - 1) + 1
                request = {**packet, 'id': self.sequence}
                frame_header(request, raw)
                future = self.pending[self.sequence] = Future()
                now = time.monotonic()
                # Per-computer bridge ordering can put this request behind a long run.
                start = max((due for target, due in self.deadlines.values() if target == pc), default=now)
                deadline = max(now, start) + timeout
                self.deadlines[self.sequence] = (pc, deadline)
                try:
                    self.queue.put_nowait((request, raw))
                except Full:
                    del self.pending[self.sequence]
                    del self.deadlines[self.sequence]
                    return failure('The Linux bridge is still sending earlier requests.'), b''
            try:
                return future.result(timeout=max(0, deadline - time.monotonic()))
            except TimeoutError:
                with self.lock:
                    if future.done():
                        return future.result()
                    self.pending.pop(request['id'], None)
                    self.deadlines.pop(request['id'], None)
                return {**failure(f'The Linux bridge did not reply within {timeout:g} s. The operation may still have run.'),
                        'uncertain': True}, b''
        except ComputerError as exc:
            return failure(str(exc)), b''

    def healthy(self, proc):
        with self.lock:
            if proc is self.proc and self.retry_at + 30 < time.monotonic():
                self.failures = 0

    def close(self):
        with self.lock:
            self.closed = True
            proc = self.proc
        if proc is not None and self._detach(proc, 'The Egg closed the computer connection.'):
            try:
                proc.wait(timeout=SHUTDOWN)
                return
            except subprocess.TimeoutExpired:
                try:
                    proc.kill()
                except OSError:
                    pass
            try:
                proc.wait(timeout=2)
            except subprocess.TimeoutExpired:
                pass


def string(value, field, limit, minimum=1):
    if not isinstance(value, str) or not minimum <= len(value) <= limit or '\0' in value:
        raise ComputerError(f'{field} must contain {minimum} to {limit} characters.')
    try:
        value.encode('utf-8')
    except UnicodeError:
        raise ComputerError(f'{field} contains invalid Unicode.') from None
    return value


def number(value, field, low, high, integer=False):
    if type(value) not in (int, float) or not low <= value <= high or integer and int(value) != value:
        raise ComputerError(f'{field} must be between {low} and {high}.')
    return int(value) if integer else value


def flag(value, field):
    if type(value) is not bool:
        raise ComputerError(f'{field} must be true or false.')
    return value


def option(value, field, choices):
    if value not in choices:
        raise ComputerError(f'{field} must be ' + ', '.join(choices) + '.')
    return value


def coord(values, field, count=2):
    if not isinstance(values, list) or len(values) != count:
        raise ComputerError(f'{field} needs {count} coordinates.')
    return [number(v, field, 0, 1000, True) for v in values]


def drive_path(value, directory=False, world=False):
    path = string(value, 'Path', 512)
    if not path.startswith('/'):
        path = '/drive/' + (('world/' if world and not path.startswith('world/') else '')) + path
    if not path.startswith('/drive/') and (path != '/drive' or not directory):
        raise ComputerError('The path must be inside /drive.')
    if world and not path.startswith('/drive/world/'):
        raise ComputerError('The path must be inside /drive/world.')
    if ('\\' in path or any(part in ('', '.', '..') for part in path.split('/')[1:])
            or any(ord(c) < 32 and c != '\n' for c in path)):
        raise ComputerError('The path contains an empty, relative or invalid segment.')
    return path


def file_bytes(value):
    if not isinstance(value, str) or len(value) > 4 * ((MAX_FILE + 2) // 3):
        raise ComputerError(f'The file is limited to {MAX_FILE} bytes.')
    try:
        payload = base64.b64decode(value, validate=True)
    except ValueError:
        raise ComputerError('The file must be valid base64.') from None
    if len(payload) > MAX_FILE:
        raise ComputerError(f'The file is limited to {MAX_FILE} bytes.')
    return payload


def request(data, resident=False):
    if not isinstance(data, dict):
        raise ComputerError('The computer request must be an object.')
    op = string(data.get('op'), 'Operation', 20)
    if resident and op not in RESIDENT:
        raise ComputerError('This computer operation requires the host.')
    if op == 'hello':
        return {'op': op}
    req = {'op': op, 'pc': option(data.get('pc'), 'Computer', PCS)}
    value = data.get
    if op in ('click', 'move', 'down', 'up', 'scroll'):
        for axis in ('x', 'y'):
            req[axis] = number(value(axis), axis, 0, 1000, True)
        if op != 'scroll':
            req['button'] = option(value('button', 'left'), 'Button', ('left', 'right', 'middle'))
        if op == 'click':
            req['times'] = number(value('times', 1), 'Click count', 1, 3, True)
        if op == 'scroll':
            req['amount'] = number(value('amount', 3), 'Scroll amount', -100, 100, True)
    elif op == 'drag':
        req.update({'from': coord(value('from'), 'From'), 'to': coord(value('to'), 'To'),
                    'seconds': number(value('seconds', .3), 'Drag duration', 0, 10)})
    elif op in ('type', 'password'):
        req['text'] = string(value('text'), 'Password' if op == 'password' else 'Text', 64 if op == 'password' else 4000,
                             8 if op == 'password' else 1)
        if op == 'password' and any(ord(c) < 32 or ord(c) == 127 for c in req['text']):
            raise ComputerError('The password cannot contain control characters.')
        if op == 'type':
            req['rate'] = number(value('rate', 0), 'Typing rate', 0, 500)
            if 'private' in data:
                flag(value('private'), 'Private typing')
    elif op == 'credential':
        if not resident or value('guest') is True:
            raise ComputerError('Only the resident who owns this computer can enter its credential.')
        if set(data) - {'op', 'pc', 'guest'}:
            raise ComputerError('A credential step takes no other fields.')
    elif op == 'key':
        req['keys'] = string(value('keys'), 'Key', 80)
        if any(ch.isspace() or not ch.isprintable() for ch in req['keys']):
            raise ComputerError('Use a key name or a combination such as ctrl+s.')
        if 'seconds' in data:
            req['seconds'] = number(value('seconds'), 'Hold time', 0, 20)
    elif op in ('keydown', 'keyup'):
        req['key'] = string(value('key'), 'Key', 24)
    elif op == 'run':
        req['command'] = string(value('command'), 'Command', 20000)
        if not req['command'].strip():
            raise ComputerError('The command needs at least one non-whitespace character.')
        req['wait'] = number(value('wait', 2), 'Wait', 0, 120)
    elif op == 'terminal':
        req['lines'] = number(value('lines', 60), 'Lines', 1, 1000, True)
    elif op == 'open':
        req['what'] = string(value('what'), 'Program, file or address', 2048)
    elif op in ('focus', 'close'):
        win = value('window')
        req['window'] = win if type(win) is int and 0 <= win <= 2 ** 32 - 1 else string(win, 'Window', 128)
    elif op == 'search':
        req['words'] = string(value('words'), 'Search words', 512)
    elif op == 'read':
        if value('url'):
            req['url'] = string(value('url'), 'URL', 2048)
        req['from'] = number(value('from', 0), 'Page offset', 0, 10_000_000, True)
    elif op in ('files', 'get', 'put'):
        req['path'] = drive_path(value('path', '/drive') if op == 'files' else value('path'), directory=op == 'files')
        if op == 'get':
            req['max'] = number(value('max', MAX_FILE), 'File byte limit', 1, MAX_FILE, True)
        if op == 'put':
            req['bytes'] = 0  # The frame writer replaces this with the actual length.
    elif op in ('shot', 'watch'):
        req['width'] = number(value('width', 1024 if resident else 1280), 'Picture width', 64, 1920, True)
        req['quality'] = number(value('quality', 82), 'Picture quality', 1, 100, True)
        if op == 'watch':
            req['fps'] = number(value('fps', 3), 'Pictures per second', 0, 8, True)
        else:
            if 'publicOnly' in data:
                flag(value('publicOnly'), 'Public screen only')
            if 'box' in data:
                box = coord(value('box'), 'Crop', 4)
                if not box[2] or not box[3] or box[0] + box[2] > 1000 or box[1] + box[3] > 1000:
                    raise ComputerError('The picture crop must fit inside the screen and have positive size.')
                req['box'] = box
    elif op == 'settings':
        for field in ('fresh', 'internet', 'filter'):
            if field in data:
                req[field] = flag(value(field), field)
    elif op not in ('context', 'job', 'start', 'stop', 'restart', 'freeze', 'restore', 'original', 'windows', 'stats'):
        raise ComputerError('Unknown computer operation.')
    return req


def _profile(path):
    try:
        with path.open('rb') as file:
            content = file.read(4097)
        saved = json.loads(content) if len(content) <= 4096 else {}
        if not isinstance(saved, dict):
            return {}
        clean = {'startWithEgg': saved.get('startWithEgg') is True}
        for pc in PCS:
            row = saved.get(pc)
            if isinstance(row, dict):
                clean[pc] = {'hidden': row.get('hidden') is True}
                if row.get('password') is not None:
                    try:
                        clean[pc]['password'] = request({'op': 'password', 'pc': pc, 'text': row['password']})['text']
                    except ComputerError:
                        pass
        return clean
    except (OSError, ValueError, RecursionError):
        return {}


def _pc_state(pc):
    return {'state': 'off', 'user': pc}


def _picture(row, raw):
    return (0 < len(raw) <= MAX_PICTURE and raw.startswith(b'\xff\xd8') and raw.endswith(b'\xff\xd9')
            and type(row.get('w')) is int and 0 < row['w'] <= 1920
            and type(row.get('h')) is int and 0 < row['h'] <= 1920)


class Computers:
    def __init__(self, data, command=None, probe=None, backoff=1, lease_seconds=4, desks_of=desks):
        # Without an explicit command the Linux system follows the data folder, see desks().
        self.desks = desks_of(data) if command is None else Desks(DISTRIBUTION, command, probe or installed)
        command, probe = self.desks.command, self.desks.probe
        self.off = None if self.desks.on else self.desks.why or NO_DESKS
        self.setup = SETUP if self.desks.on else None
        self.path = Path(data) / 'computers.json'
        self.profile = _profile(self.path)
        # Worlds share the installation's desktops. Settings is excluded from world copies.
        self.credential_path = Path(self.desks.credential_root or data) / 'settings' / 'computers.json'
        self.credentials = _profile(self.credential_path) if not self.off else {}
        self.password_status = False
        self.config_lock = threading.Lock()
        self.password_locks = {pc: threading.RLock() for pc in PCS}
        self.lock = threading.RLock()
        self.boot_lock = threading.Lock()
        self.bridge = Bridge(command, probe, event=self._event, lost=self._lost, backoff=backoff, off=self.off)
        if self.off:
            self.bridge.available = False
        self.wake = threading.Event()
        self.closed = False
        self.supervisor = self.connection = self.trouble = None
        self.lease_seconds = lease_seconds
        self.state = {pc: _pc_state(pc) for pc in PCS}
        self.epoch = dict.fromkeys(PCS, 0)
        self.applied = dict.fromkeys(PCS)
        # While a resident uses the owner's files their desk is hidden, whatever the owner's own choice is.
        self.private = lambda pc: False
        self.holding = dict.fromkeys(PCS, False)
        self.hidden = {pc: self.profile.get(pc, {}).get('hidden', False) for pc in PCS}
        self.privacy_epoch = dict.fromkeys(PCS, 0)
        self.screens = dict.fromkeys(PCS)
        self.shots = dict.fromkeys(PCS)
        self.serial = dict.fromkeys(PCS, 0)
        self.watching = dict.fromkeys(PCS, 0)
        self.leases = {pc: {} for pc in PCS}
        self.jobs = {}
        self.job_claims = 0
        if self.profile.get('startWithEgg') and not self.off:
            self._wake()

    def _save_profile(self, patch, pc=None):
        with self.config_lock:
            updated = self.profile.copy()
            if pc is not None:
                updated[pc] = {**updated.get(pc, {}), **patch}
            else:
                updated.update(patch)
            self._write_profile(self.path, updated)
            self.profile = updated

    @staticmethod
    def _write_profile(destination, updated):
        path = destination.with_suffix('.writing')
        try:
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            with os.fdopen(fd, 'w', encoding='utf-8', newline='\n') as file:
                json.dump(updated, file, ensure_ascii=False, separators=(',', ':'))
                file.flush()
                os.fsync(file.fileno())
            os.replace(path, destination)
        except OSError:
            raise ComputerError('The computer profile could not be saved.') from None
        finally:
            try:
                path.unlink(missing_ok=True)
            except OSError:
                pass

    def _save_password(self, pc, text):
        with self.config_lock:
            updated = {**self.credentials, pc: {'password': text}}
            try:
                self.credential_path.parent.mkdir(parents=True, exist_ok=True)
            except OSError:
                raise ComputerError('The computer profile could not be saved.') from None
            self._write_profile(self.credential_path, updated)
            self.credentials = updated

    def _passwords(self):
        return [profile.get(pc, {}).get('password') for profile in (self.credentials, self.profile) for pc in PCS]

    def _safe(self, value, extra=()):
        secrets_ = self._passwords() + list(extra)

        def clean(part):
            if isinstance(part, str):
                for secret in secrets_:
                    if secret:
                        part = part.replace(secret, '[private]')
                return part
            if isinstance(part, list):
                return [clean(item) for item in part]
            if isinstance(part, dict):
                return {clean(key): clean(item) for key, item in part.items() if key not in ('password', 'command')}
            return part

        return clean(value)

    def _has_password(self, req):
        return any(password and password in value for password in self._passwords() for field, value in req.items()
                   if field in ('text', 'command', 'what', 'words', 'url') and isinstance(value, str))

    def _wake(self):
        with self.lock:
            if self.closed:
                return
            if self.supervisor is None:
                self.supervisor = threading.Thread(target=self._supervise, name='egg-pc-watch', daemon=True)
                self.supervisor.start()
        self.wake.set()

    def _lost(self, proc):
        with self.lock:
            if self.connection is proc:
                self.connection = None
                for pc in PCS:
                    self.state[pc] = {**_pc_state(pc), 'state': 'failed', 'why': 'The Linux bridge disconnected.'}
                    self._new_epoch(pc)
                    self.watching[pc] = 0
        self.wake.set()

    def screen_hidden(self, pc):
        """The owner's choice, or the hold of an open file grant. A new hold drops the pictures taken before."""
        held = bool(self.private(pc))
        with self.lock:
            if held != self.holding[pc]:
                self.holding[pc] = held
                self.privacy_epoch[pc] += 1
                self.screens[pc] = None
            return held or self.hidden[pc]

    def _new_epoch(self, pc):
        self.epoch[pc] += 1
        self.screens[pc] = self.shots[pc] = self.applied[pc] = None
        self.watching[pc] = 0
        self.jobs = {token: job for token, job in self.jobs.items() if job[0] != pc}

    def _update(self, pc, packet):
        with self.lock:
            before = self.state[pc]
            row = {k: v for k, v in packet.items() if k in
                   ('state', 'since', 'ip', 'frozen', 'fresh', 'internet', 'filter', 'user', 'why') and
                   type(v) in (str, int, float, bool, type(None))}
            if type(packet.get('installed')) is bool:
                row['installed'] = packet['installed']
            if row.get('state') not in STATES:
                row.pop('state', None)
            boot = packet.get('boot')
            if type(boot) is int and boot >= 0:
                if boot < before.get('boot', boot):
                    return
                row['boot'] = boot
            change = (('state' in row and row['state'] != before['state']) or
                      ('boot' in row and 'boot' in before and row['boot'] != before['boot']))
            if change:
                self._new_epoch(pc)
            if row.get('state') not in (None, 'failed'):
                before.pop('why', None)
            before.update(self._safe(row))

    def _ready(self):
        with self.boot_lock:
            proc = self.bridge.ensure()
            if proc is self.connection:
                return proc
            answer, _ = self.bridge.call({'op': 'hello'}, timeout=HELLO, proc=proc)
            if not answer['ok'] or answer.get('version') != 1 or not isinstance(answer.get('pcs'), dict):
                reason = plain_reason(answer.get('why')) if not answer['ok'] else None
                if reason:
                    with self.bridge.lock:
                        self.bridge.retry_reason = reason
                self.bridge._drop(proc, 'The Linux bridge does not speak protocol 1.')
                raise ComputerError(reason or 'The Linux bridge did not answer with protocol 1.')
            with self.lock:
                if proc is not self.bridge.proc:
                    raise ComputerError('The Linux bridge disconnected during startup.')
                self.credentials = _profile(self.credential_path)
                self.password_status = answer.get('passwordStatus') is True
                self.connection = proc
                for pc in PCS:
                    row = answer['pcs'].get(pc)
                    self._update(pc, row if isinstance(row, dict) else {})
            with self.bridge.lock:
                self.bridge.retry_reason = None
            return proc

    def _linked(self, seconds):
        """The connection for a question about the state. A sleeping WSL needs up to a minute, nobody waits here for that."""
        end = time.monotonic() + seconds
        while True:
            proc = self.connection
            if proc is not None and proc is self.bridge.proc and proc.poll() is None:
                return proc
            if self.trouble or time.monotonic() > end:
                raise ComputerError(self.trouble or 'The Linux system is starting.')
            time.sleep(.02)

    def _event(self, proc, row, raw):
        pc = row.get('pc')
        if pc not in PCS:
            return
        with self.lock:
            if proc is not self.connection:
                return
            if row['event'] == 'state':
                self._update(pc, row)
                self.wake.set()
            if (row['event'] == 'screen' and self.state[pc]['state'] == 'on' and not self.screen_hidden(pc)
                    and _picture(row, raw)):
                now = self.screens[pc]
                if now is None or now[3] != raw:
                    self.serial[pc] += 1
                    self.screens[pc] = (self.serial[pc], row['w'], row['h'], raw)

    def _supervise(self):
        while True:
            self.wake.clear()
            if self.closed:
                return
            try:
                proc = self._ready()
                self.trouble = None
            except ComputerError as exc:
                self.trouble = str(exc)
                if self.bridge.available is False:
                    self.wake.wait()
                else:
                    self.wake.wait(max(.1, self.bridge.retry_at - time.monotonic()))
                continue
            stamp = time.monotonic()
            until = None
            for pc in PCS:
                with self.lock:
                    leases = self.leases[pc] = {fps: end for fps, end in self.leases[pc].items() if end > stamp}
                    want = max(leases, default=0) if self.state[pc]['state'] == 'on' and not self.screen_hidden(pc) else 0
                    if leases:
                        until = min(until or min(leases.values()), min(leases.values()))
                    have, generation = self.watching[pc], self.epoch[pc]
                if want != have:
                    result, _ = self.bridge.call({'op': 'watch', 'pc': pc, 'fps': want, 'width': 1280, 'quality': 82},
                                                 timeout=10, proc=proc, idle=True)
                    with self.lock:
                        if result['ok'] and proc is self.connection and generation == self.epoch[pc]:
                            self.watching[pc] = want
                        elif not result['ok'] and proc is self.connection:
                            until = min(until or stamp + .25, stamp + .25)
            self.bridge.healthy(proc)
            self.wake.wait(None if until is None else max(.05, until - time.monotonic()))

    def monitor(self, pc, fps=3):
        with self.lock:
            if fps and not self.screen_hidden(pc):
                self.leases[pc][fps] = time.monotonic() + self.lease_seconds
            frame = self.screens[pc]
            n, w, h = frame[:3] if frame else (0, 0, 0)
            status = self.state[pc]['state']
            installed = self.state[pc].get('installed', self.bridge.available)
            hidden = self.screen_hidden(pc)
        if self.off:
            return {'n': 0, 'w': 0, 'h': 0, 'epoch': self.epoch[pc], 'state': 'off', 'hidden': hidden, 'installed': False, 'setup': None, 'why': self.off}
        self._wake()
        return {'n': n, 'w': w, 'h': h, 'epoch': self.epoch[pc], 'state': status, 'hidden': hidden,
                'installed': installed, 'setup': SETUP}

    def jpeg(self, pc, serial):
        with self.lock:
            frame = self.screens[pc]
            return frame[3] if not self.screen_hidden(pc) and frame and frame[0] == serial else None

    def _privacy(self, pc, hide):
        with self.lock:
            if self.hidden[pc] != hide:
                self._save_profile({'hidden': hide}, pc)
                self.hidden[pc] = hide
                self.privacy_epoch[pc] += 1
                self.screens[pc] = None
        self.wake.set()
        return {'ok': True, 'hidden': hide}

    def guest_access(self, pc, since=None):
        pc = option(pc, 'Computer', PCS)
        with self.lock:
            epoch = self.privacy_epoch[pc]
            if self.screen_hidden(pc) or since is not None and since != epoch:
                raise ComputerError('The owner has a private screen.')
            return epoch

    def _call(self, proc, req, raw=b''):
        op = req['op']
        timeout = TIME.get(op, 12)
        if op == 'run':
            timeout += req['wait']
        elif op == 'key':
            timeout += req.get('seconds', 0)
        elif op == 'type':
            rate, count = req['rate'], len(req['text'])
            timeout += (count / rate if rate else count * .0015) + ((count + 39) // 40) * .42
            if timeout > threading.TIMEOUT_MAX / (2 * MAX_PENDING):
                return failure('The typing rate is too slow for the computer connection to wait.'), b''
        result, payload = self.bridge.call(req, raw, timeout=timeout, proc=proc)
        if result['ok']:
            self.bridge.healthy(proc)
        return result, payload

    def _password(self, proc, pc, text=None):
        with self.password_locks[pc]:
            previous = self.credentials.get(pc, {}).get('password')
            legacy = self.profile.get(pc, {}).get('password')
            with self.lock:
                generation = self.epoch[pc]
                if text is None and previous and self.applied[pc] == generation:
                    return {'ok': True, 'password': previous}
            chosen = text or previous or legacy or secrets.token_urlsafe(15)
            matched = False
            if self.password_status and text is None and previous is None:
                # A legacy world profile may hold a different password for the same desktop.
                status, _ = self._call(proc, {'op': 'password_status', 'pc': pc, 'text': legacy})
                if not status['ok']:
                    return self._safe(status, (chosen,))
                matched = status.get('matched') is True
                if status.get('configured') and not matched:
                    return failure('The computer password could not be prepared.')
            if previous != chosen:
                # Save the desired password before issuing an operation with an uncertain outcome on disconnect.
                self._save_password(pc, chosen)
            if not matched:
                result, _ = self._call(proc, {'op': 'password', 'pc': pc, 'text': chosen})
                if not result['ok']:
                    if previous != chosen and proc is self.bridge.proc and not result.get('uncertain'):
                        self._save_password(pc, previous)
                    return self._safe(result, (chosen,))
            if legacy:
                self._save_profile({'password': None}, pc)
            with self.lock:
                if self.epoch[pc] == generation:
                    self.applied[pc] = generation
            return {'ok': True, 'password': chosen}

    def _credential(self, proc, pc):
        with self.password_locks[pc]:
            with self.lock:
                if self.state[pc]['state'] != 'on':
                    return failure('The computer must be on to enter its credential.')
            result = self._password(proc, pc)
            if not result['ok']:
                return result
            secret = result['password']
            self._privacy(pc, True)
            result, _ = self._call(proc, {'op': 'type', 'pc': pc, 'text': secret, 'rate': 0})
            if result['ok']:
                return {'ok': True}
            return self._safe({k: v for k, v in result.items() if k != 'typed'}, (secret,))

    def _context(self, proc, pc, guest=False, resident=False):
        with self.lock:
            state = dict(self.state[pc])
            hidden = self.screen_hidden(pc)
        answer = {'ok': True, 'pc': pc, 'installed': self.bridge.available, **state, 'hidden': hidden, 'freeDisk': None}
        password = self.credentials.get(pc, {}).get('password')
        if not guest:
            if resident and state['state'] == 'on' and password:
                answer['hasPassword'] = True
            elif not resident:
                answer['password'] = password
        if state['state'] != 'on':
            return answer
        stats, _ = self._call(proc, {'op': 'stats', 'pc': pc})
        if stats['ok']:
            disk = stats.get('disk') if isinstance(stats.get('disk'), dict) else {}
            free = stats.get('diskFree', disk.get('free'))
            used, limit = stats.get('diskUsed', disk.get('used')), stats.get('diskLimit', disk.get('limit'))
            if free is None and type(used) in (int, float) and type(limit) in (int, float):
                free = max(0, limit - used)
            if type(free) in (int, float) and 0 <= free < 10 ** 12:
                answer['freeDisk'] = free
        return answer

    def _shot(self, proc, pc, req, prior, can_see_hidden):
        if type(prior) is not int or not 0 <= prior < 2 ** 53:
            raise ComputerError('The picture serial must be a non-negative integer.')
        with self.lock:
            if self.screen_hidden(pc) and not can_see_hidden:
                return {'ok': True, 'n': 0, 'changed': False, 'hidden': True}
            privacy = self.privacy_epoch[pc]
        result, raw = self._call(proc, req)
        if not result['ok']:
            return self._safe(result)
        if not _picture(result, raw):
            return failure('The bridge did not return a valid JPEG picture.')
        if 4 * ((len(raw) + 2) // 3) + len('data:image/jpeg;base64,') > 2_000_000:
            return failure('The computer picture exceeds the 2,000,000 character image limit.')
        with self.lock:
            if proc is not self.connection:
                return failure('The bridge disconnected while taking the picture.')
            if not can_see_hidden and (self.screen_hidden(pc) or self.privacy_epoch[pc] != privacy):
                return {'ok': True, 'n': 0, 'changed': False, 'hidden': True}
            old = self.shots[pc]
            if old is None or old[3] != raw:
                self.serial[pc] += 1
                old = self.shots[pc] = (self.serial[pc], result['w'], result['h'], raw)
            n, w, h, _ = old
        changed = n != prior
        return {'ok': True, 'n': n, 'w': w, 'h': h, 'changed': changed,
                **({'image': 'data:image/jpeg;base64,' + base64.b64encode(raw).decode('ascii')} if changed else {})}

    def _run(self, proc, pc, req, resident=False):
        with self.lock:
            now = time.monotonic()
            self.jobs = {key: job for key, job in self.jobs.items() if job[1] > now}
            if len(self.jobs) + self.job_claims >= 32:
                return failure('There are already 32 computer commands awaiting completion.')
            self.job_claims += 1
            generation = self.epoch[pc]
        try:
            result, _ = self._call(proc, req)
            native = result.pop('job', None)
            if result['ok'] and result.get('done') is False:
                if not isinstance(native, str) or not 1 <= len(native) <= 64:
                    return failure('The command may still be running. The bridge did not return a valid job.')
                with self.lock:
                    if proc is not self.connection or generation != self.epoch[pc]:
                        return failure('The computer changed while the command was running. Completion is unknown.')
                    result['job'] = token = secrets.token_hex(12)
                    self.jobs[token] = (pc, time.monotonic() + 1800, proc, native, resident)
            return self._safe(result)
        finally:
            with self.lock:
                self.job_claims -= 1

    def _job(self, proc, pc, token, resident=False):
        token = string(token, 'Job', 24, 24)
        with self.lock:
            job = self.jobs.get(token)
            if job is None or job[0] != pc or job[2] is not proc or job[4] != resident or job[1] <= time.monotonic():
                return failure('This command is no longer being tracked by the computer connection.')
        result, _ = self._call(proc, {'op': 'job', 'pc': pc, 'job': job[3]})
        if not result['ok']:
            return self._safe(result)
        with self.lock:
            if self.jobs.get(token) is not job or job[1] <= time.monotonic():
                return failure('This command is no longer being tracked by the computer connection.')
            if not result.get('done'):
                return {'ok': True, 'done': False}
            self.jobs.pop(token, None)
        return self._safe({'ok': True, 'done': True, 'code': result.get('code'), 'text': str(result.get('text') or '')[-6000:]})

    def transfer(self, op, pc, path, raw=b''):
        """Validated world file transfer for the server's import/export handlers."""
        try:
            path = drive_path(path, world=True)
            req = request({'op': op, 'pc': pc, 'path': path})
            if self.off:
                return failure(self.off), b''
            self._wake()
            result, payload = self._call(self._ready(), req, raw)
            if result['ok'] and len(payload) > MAX_FILE:
                return failure(f'The file exceeds {MAX_FILE} bytes.'), b''
            return self._safe(result), payload
        except ComputerError as exc:
            return failure(str(exc)), b''

    def handle(self, data, resident=False):
        try:
            if self.off:
                return self._handle_off(data, resident)
            guest_action = (resident and isinstance(data, dict) and data.get('guest') is True
                            and data.get('op') not in ('context', 'shot'))
            if not guest_action:
                return self._handle(data, resident)
            pc = data.get('pc')
            epoch = self.guest_access(pc)
            result = self._handle(data, resident)
            self.guest_access(pc, epoch)
            return result
        except ComputerError as exc:
            return failure(str(exc))

    def _handle_off(self, data, resident):
        """No Linux system belongs to this data folder: answer honestly, start nothing, and reach no other Egg's desks."""
        if not resident and isinstance(data, dict) and data.get('op') == 'privacy':
            return self._privacy(option(data.get('pc'), 'Computer', PCS), flag(data.get('hidden'), 'Hidden'))
        if not resident and isinstance(data, dict) and data.get('op') == 'settings':
            return failure(self.off)
        req = request(data, resident)
        op, pc = req.get('op'), req.get('pc')
        if op == 'hello':
            pcs = {name: {**_pc_state(name), 'installed': False, 'hidden': self.screen_hidden(name)} for name in PCS}
            return {'ok': True, 'version': 1, 'pcs': pcs, 'why': self.off, 'installed': False, 'setup': None,
                    'startWithEgg': False, 'maxFileBytes': MAX_FILE}
        if op == 'context':
            return {'ok': True, 'pc': pc, 'installed': False, **_pc_state(pc), 'hidden': self.screen_hidden(pc), 'why': self.off, 'freeDisk': None}
        return failure(self.off)

    def _handle(self, data, resident):
        if not resident and isinstance(data, dict) and data.get('op') == 'settings' and 'startWithEgg' in data:
            auto = flag(data['startWithEgg'], 'Start with the Egg')
            if data.get('pc') is not None:
                request(data)
            self._save_profile({'startWithEgg': auto})
            if auto:
                self._wake()
            if data.get('pc') is None:
                return {'ok': True, 'startWithEgg': auto}
        if not resident and isinstance(data, dict) and data.get('op') == 'privacy':
            return self._privacy(option(data.get('pc'), 'Computer', PCS), flag(data.get('hidden'), 'Hidden'))
        req = request(data, resident)
        op, pc = req['op'], req.get('pc')
        guest = resident and data.get('guest') is True
        private = op != 'password' and (op == 'type' and data.get('private') is True or self._has_password(req))
        if private:
            if guest:
                raise ComputerError('Private input requires your own computer.')
            self._privacy(pc, True)
        raw = file_bytes(data.get('data')) if op == 'put' else b''
        self._wake()
        if op in ('hello', 'context'):
            why = None
            try:
                proc = self._linked(3)
            except ComputerError as exc:
                proc, why = None, str(exc)
            if op == 'hello':
                with self.lock:
                    pcs = {name: {**row, 'hidden': self.screen_hidden(name)} for name, row in self.state.items()}
                return {'ok': True, 'version': 1, 'pcs': pcs, 'why': why, 'installed': self.bridge.available,
                        'setup': SETUP, 'startWithEgg': self.profile.get('startWithEgg', False), 'maxFileBytes': MAX_FILE}
            if proc is None:
                with self.lock:
                    return {'ok': True, 'pc': pc, 'installed': self.bridge.available,
                            **self.state[pc], 'hidden': self.screen_hidden(pc), 'why': why, 'freeDisk': None}
            return self._context(proc, pc, guest=guest, resident=resident)
        proc = self._ready()
        if op == 'shot':
            # Only the host-only computer route can opt into a private preview.
            # Never unhide the shared monitor or change the resident's access.
            owner = resident and not guest
            preview = not resident and data.get('operatorPreview') is True
            return self._shot(proc, pc, req, data.get('n', 0),
                              (owner or preview) and data.get('publicOnly') is not True)
        if op == 'job':
            return self._job(proc, pc, data.get('job'), resident=resident)
        if op == 'run':
            return self._run(proc, pc, req, resident=resident)
        if op == 'credential':
            return self._credential(proc, pc)
        if op == 'password':
            result = self._password(proc, pc, req['text'])
            return {'ok': True} if result['ok'] else result
        if op == 'watch':
            if req['fps']:
                self.monitor(pc, req['fps'])
            else:
                with self.lock:
                    self.leases[pc].clear()
                self.wake.set()
            return {'ok': True}
        with self.lock:
            generation = self.epoch[pc]
        result, payload = self._call(proc, req, raw)
        if result['ok'] and op in ('start', 'stop', 'restart', 'freeze', 'restore', 'original', 'settings'):
            if op in ('restart', 'freeze', 'restore', 'original'):
                with self.lock:
                    if self.epoch[pc] == generation:
                        self._new_epoch(pc)
            settings = result.get('settings')
            self._update(pc, {**settings, **result} if isinstance(settings, dict) else result)
            if op == 'start' and not guest and result.get('state') == 'on':
                password = self._password(proc, pc)
                if not password['ok']:
                    result['why'] = password.get('why', 'The computer password could not be prepared.')
            self.wake.set()
        result = self._safe(result, (req['text'],) if op == 'type' and private else ())
        if op == 'get' and result['ok']:
            if len(payload) > req['max']:
                return failure(f'The file exceeds {req["max"]} bytes.')
            return {**result, 'bytes': len(payload), 'data': base64.b64encode(payload).decode('ascii')}
        return result

    def close(self):
        with self.lock:
            self.closed = True
        self.wake.set()
        self.bridge.close()
        if self.supervisor is not None:
            self.supervisor.join(timeout=2)
