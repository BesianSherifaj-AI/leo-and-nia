"""Permission checks and HTTP payloads for the desks and their world assets."""
import base64
import hashlib
from itertools import islice
from pathlib import Path
import json
import re
import socket
import time
from urllib.parse import parse_qs

from computers import MAX_FILE, ComputerError, drive_path, failure, file_bytes
from hostfiles import HostFileError


MAX_SAVE = 256_000_000  # What the engine may save, see do_POST in server.py.
BODY_WAIT = 30  # Seconds without one new byte of a request body.
LINGER = 5  # Seconds in all for the rest of a refused request.
MAX_BODY = 4 * ((MAX_FILE + 2) // 3) + 4096
HEX = re.compile(r'[0-9a-f]{64}')
OWNER_FILES = ('filesStatus', 'filesSwitch', 'filesAdd', 'filesRemove', 'filesAllow', 'filesStop')  # the owner's own window only
RESIDENT_FILES = ('hostfiles', 'hostread', 'hostend')
LIBRARY = Path(__file__).resolve().parents[1] / 'library'


def made_assets(room):
    from imports import MadeStore
    with room.lock:
        if room.made is None:
            room.made = MadeStore(room.data / 'made')
        return room.made


def library_models():
    from imports import AssetError
    index = json.loads((LIBRARY / 'index.json').read_text(encoding='utf-8'))
    if not isinstance(index, dict) or index.get('version') != 1 or not isinstance(index.get('models'), list):
        raise AssetError('The model library is unavailable.')
    return index['models']


def library_file(model_id):
    """Select a shipped model by its exact catalogue id, then verify its packaged bytes."""
    from imports import AssetError
    if not isinstance(model_id, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,80}', model_id):
        raise AssetError('Unknown library model.')
    models = library_models()
    row = next((m for m in models if isinstance(m, dict) and m.get('id') == model_id), None)
    if row is None:
        raise AssetError('Unknown library model.')
    name = row.get('file')
    if not isinstance(name, str) or not re.fullmatch(r'[a-z0-9-]+/[A-Za-z0-9_-]+\.glb', name):
        raise AssetError('Invalid library model entry.')
    path = LIBRARY / name
    if path.is_symlink() or path.parent.is_symlink() or not 0 < path.stat().st_size <= MAX_FILE:
        raise AssetError('Invalid library model file.')
    raw = path.read_bytes()
    if len(raw) != row.get('bytes') or hashlib.sha256(raw).hexdigest() != row.get('sha256'):
        raise AssetError('The library model does not match its catalogue.')
    return '/drive/world/' + path.name, raw


def used_made(room, live):
    if not isinstance(live, list) or len(live) > 5000 or any(
            not isinstance(key, str) or not HEX.fullmatch(key) for key in live):
        return None
    used = set(live)
    with room.lock:
        backups = room.data / 'backups'
        kept = list(islice(backups.glob('egg-*.json'), 9))
        if backups.is_symlink() or len(kept) > 8:
            return None
        kept.extend(room.data.glob('unreadable-*.json'))  # A damaged save may still be repaired, so its creations stay.
        if room.save_file.exists():
            kept.append(room.save_file)
        try:
            for path in kept:
                if path.is_symlink() or path.stat().st_size > MAX_SAVE:
                    return None
                tail = b''
                read = 0
                with path.open('rb') as file:
                    while chunk := file.read(65536):
                        read += len(chunk)
                        if read > MAX_SAVE:
                            return None
                        for match in re.finditer(rb'"([0-9a-f]{64})"', tail + chunk):
                            used.add(match[1].decode('ascii'))
                            if len(used) > 20_000:
                                return None
                        tail = (tail + chunk)[-65:]
        except OSError:
            return None
    return used


def owner_files(files, op, data):
    """The folder list, the switch and the ten-minute grants. computer_post has checked the owner's key and window."""
    try:
        if op == 'filesSwitch':
            return files.switch(data.get('on'))
        if op == 'filesAdd':
            return files.add(data.get('path'))
        if op == 'filesRemove':
            return files.remove(data.get('label'))
        if op == 'filesAllow':
            return files.allow(data.get('resident'), data.get('label'))
        return files.end('stopped by the owner') if op == 'filesStop' else files.status()
    except HostFileError as exc:
        return failure(str(exc))


def resident_files(files, op, data):
    """List or read under a live grant. The engine can end a grant, never make or lengthen one."""
    pc = data.get('pc')
    if op == 'hostend':
        files.end('stopped with the order', resident=pc if isinstance(pc, str) else '')
        return {'ok': True}
    if data.get('guest') is not False:
        return failure('Use your own computer for the files of your host.')
    return files.request(pc, data)


def computer_get(handler, url):
    role = handler._key(handler.headers.get('X-Room-Key'))
    if role is None:
        return handler.respond({}, 403)
    room = handler.server
    asset = re.fullmatch(r'/made/([0-9a-f]{64})', url.path)
    if asset:
        try:
            mime, raw = made_assets(room).get(asset[1])
            return handler.respond(raw, kind=mime.partition(';')[0])
        except (OSError, ValueError):
            return handler.respond({}, 404)
    picture = re.fullmatch(r'/pc/(leo|nia)\.(json|jpg)', url.path)
    if not picture:
        return handler.respond({}, 404)
    query = parse_qs(url.query)
    if picture[2] == 'json':
        fps = (query.get('fps') or ['3'])[0]
        if not re.fullmatch('[0-8]', fps):
            return handler.respond({}, 400)
        return handler.respond(room.computers.monitor(picture[1], min(int(fps), 8 if role == 'host' else 3)))
    serial = (query.get('n') or [''])[0]
    if not re.fullmatch(r'[0-9]{1,16}', serial):
        return handler.respond({}, 404)
    raw = room.computers.jpeg(picture[1], int(serial))
    return handler.respond(raw, kind='image/jpeg') if raw else handler.respond({}, 404)


def read_body(handler, size):
    """A sender that stops in the middle must not hold its thread for good. Work and answers have no such limit."""
    line = getattr(handler, 'connection', None)
    if line:
        line.settimeout(BODY_WAIT)
    try:
        return handler.rfile.read(size)
    except TimeoutError:
        handler.close_connection = True
        raise
    finally:
        if line:
            line.settimeout(None)


def turn_away(handler, size, result, code):
    """Refuse before the body is read. Closing a line with unread bytes makes Windows drop it, and the sender
    then sees a broken connection instead of the answer. So the rest is read and thrown away, for a short time."""
    handler.close_connection = True
    answer = handler.respond(result, code)
    line = getattr(handler, 'connection', None)
    if not line or size == 0:
        return answer
    until, left = time.monotonic() + LINGER, size
    try:
        line.shutdown(socket.SHUT_WR)  # The answer is complete; the sender need not wait for the close.
        while left and (wait := until - time.monotonic()) > 0:  # An unknown size is negative: until the sender ends.
            line.settimeout(wait)
            part = handler.rfile.read1(65536)
            if not part:
                break
            left = left - len(part) if size > 0 else left
    except OSError:  # Also the end of the time.
        pass
    return answer


def computer_post(handler, size, resident):
    room = handler.server
    role = handler._key(handler.headers.get('X-Room-Key'))
    if role != ('worker' if resident else 'host') or handler.headers.get('Origin') != room.origin:
        return turn_away(handler, size, failure('This computer request is private.'), 403)
    if size > MAX_BODY:
        return turn_away(handler, size, failure('The computer request is too large.'), 413)
    try:
        data = json.loads(read_body(handler, size))
        if not isinstance(data, dict):
            return handler.respond(failure('The computer request must be an object.'), 400)
    except TimeoutError:
        return handler.respond(failure('The computer request did not arrive.'), 408)
    except (ValueError, RecursionError):
        return handler.respond(failure('The computer request must be valid JSON.'), 400)
    try:
        op = data.get('op')
        if op == 'libraryList' and not resident:
            return handler.respond({'ok': True, 'models': [
                {key: model[key] for key in ('id', 'name', 'triangles')} for model in library_models()]})
        if op == 'library' and not resident:
            return handler.respond(failure('This computer request is private.'), 403)
        if op in OWNER_FILES or op in RESIDENT_FILES:
            files = getattr(room, 'host_files', None)
            if resident != (op in RESIDENT_FILES):
                return handler.respond(failure('This computer request is private.'), 403)
            if files is None:
                return handler.respond(failure('Shared files are unavailable.'))
            return handler.respond((resident_files if resident else owner_files)(files, op, data))
        if resident and op in ('bring', 'export', 'library'):
            result = computer_transfer(room, op, data)
        else:
            result = room.computers.handle(data, resident=resident)
        return handler.respond(result)
    except (OSError, RecursionError, ValueError):
        return handler.respond(failure('The computer request could not be completed.'))


def computer_transfer(room, op, data):
    from imports import AssetError, validate_export, validate_indicator, validate_print_stl
    computers = room.computers
    try:
        if op == 'library':
            path, raw = library_file(data.get('id'))
            asset = made_assets(room).put(path, raw, used=lambda: used_made(room, data.get('used')))
            return {'ok': True, 'asset': asset}
        pc = data.get('pc')
        guest = data.get('guest') is True
        epoch = computers.guest_access(pc) if guest else None
        path = drive_path(data.get('path'), world=True)
        if op == 'export':
            raw = file_bytes(data.get('data'))
            validate_export(path, raw)
            if guest:
                computers.guest_access(pc, epoch)
            return computers.transfer('put', pc, path, raw)[0]
        result, raw = computers.transfer('get', pc, path)
        if guest:
            computers.guest_access(pc, epoch)
        if not result['ok']:
            return result
        if data.get('place') == 'printer':
            name = validate_print_stl(path, raw)
            return {'ok': True, 'name': name, 'stl': base64.b64encode(raw).decode('ascii')}
        if data.get('place') == 'indicator':
            solve = validate_indicator(path, raw)
            # The revision belongs to the resident's actual template, not a hash supplied on trust.
            result, deck = computers.transfer('get', pc, path.rsplit('/', 1)[0] + '/led.cir')
            if guest:
                computers.guest_access(pc, epoch)
            if not result['ok']:
                return failure('Keep led.cir beside the indicator result.')
            if hashlib.sha256(deck).hexdigest() != solve['netlistHash']:
                return failure('Indicator has a stale result. Solve again with the current netlist and R1.')
            return {'ok': True, 'indicator': solve}
        asset = made_assets(room).put(path, raw, used=lambda: used_made(room, data.get('used')))
        return {'ok': True, 'asset': asset}
    except (AssetError, ComputerError) as exc:
        return failure(str(exc))
