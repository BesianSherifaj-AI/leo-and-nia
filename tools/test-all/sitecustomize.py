"""Loaded into every Python test: no network, no writes outside the throwaway folders, no foreign programs."""
import os
import sys

_tmp = os.environ.get('TEST_ALL_TMP')
_tree = os.environ.get('TEST_ALL_TREE')
if _tmp:
    import socket
    _roots = tuple(os.path.normcase(os.path.abspath(p)) for p in (_tmp, _tree) if p)
    _bound = set()

    def _inside(value):
        if isinstance(value, int) or str(value).lower() == os.devnull:
            return True
        try:
            full = os.path.normcase(os.path.abspath(os.fsdecode(value)))
            return any(full == root or full.startswith(root + os.sep) for root in _roots)
        except (TypeError, ValueError):
            return False

    def _block(kind, value=''):
        try:
            with open(os.path.join(_tmp, 'blocked.txt'), 'a', encoding='utf-8') as stream:
                stream.write(f'test-all: blocked {kind} {value}\n')
        except Exception:
            pass
        raise RuntimeError(f'test-all: blocked {kind} {value}')

    def _local(host):
        return host in ('127.0.0.1', '::1', 'localhost')

    _bind = socket.socket.bind
    def _safe_bind(sock, address):
        host, port = address[:2]
        if not _local(host) or port != 0:
            _block('socket.bind', address)
        result = _bind(sock, address)
        _bound.add(sock.getsockname()[1])
        return result
    socket.socket.bind = _safe_bind

    def _first_program(executable, args):
        if executable:
            return os.path.basename(os.fsdecode(executable)).lower().removesuffix('.exe')
        if isinstance(args, (tuple, list)) and args:
            value = os.fsdecode(args[0])
        else:
            value = str(args or '').lstrip()
            if value.startswith(('"', "'")):
                quote = value[0]
                value = value[1:].split(quote, 1)[0]
            else:
                value = value.split(None, 1)[0] if value else ''
        return os.path.basename(value).lower().removesuffix('.exe')

    def _audit(event, args):
        if event == 'open':
            target = args[0] if args else ''
            mode = args[1] if len(args) > 1 else 'r'
            flags = args[2] if len(args) > 2 and isinstance(args[2], int) else 0
            writes = any(c in str(mode) for c in 'wax+') or flags & (
                os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC | os.O_APPEND)
            if writes and not _inside(target):
                _block('file write', target)
        elif event in ('socket.connect', 'socket.sendto'):
            addr = args[1]
            if len(addr) < 2 or not _local(addr[0]) or addr[1] not in _bound:
                _block(event, addr)
        elif event in ('socket.getaddrinfo', 'socket.gethostbyname'):
            if not _local(args[0]):
                _block(event, args[0])
        elif event in ('os.system', 'os.startfile', 'webbrowser.open'):
            _block(event, args[0] if args else '')
        elif event.startswith('winreg.') and any(x in event.lower() for x in ('create', 'set', 'delete')):
            _block(event, args[0] if args else '')
        elif event == 'subprocess.Popen':
            executable = args[0] if args else None
            command = args[1] if len(args) > 1 else ''
            name = _first_program(executable, command)
            argv = command if isinstance(command, (tuple, list)) else ()
            allowed = name in ('node', 'py', 'python', 'python3', 'python3.11') or (
                name == 'git' and os.environ.get('TEST_ALL_SELF') == '1' and
                any(str(x) in ('rev-parse', 'ls-files', 'status', 'init', 'add', 'commit') for x in argv))
            # platform.version() asks Windows for its number this way. numpy and torch need it.
            allowed = allowed or name == 'cmd' and str(command).endswith('/c "ver"')
            if not allowed:
                _block('subprocess', executable or command)
        elif event in ('os.posix_spawn', 'os.exec', 'os.spawn'):
            name = _first_program(args[0] if args else None, args[0] if args else '')
            if name not in ('node', 'py', 'python', 'python3', 'python3.11'):
                _block(event, args[0] if args else '')
        elif event in ('os.remove', 'os.rename', 'os.mkdir', 'os.rmdir', 'os.link', 'os.symlink', 'os.chmod', 'os.chown'):
            for value in args[:2]:
                if isinstance(value, (str, bytes, os.PathLike)) and not _inside(value):
                    _block('file write', value)
    sys.addaudithook(_audit)
