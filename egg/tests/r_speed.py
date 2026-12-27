"""Run the actual worker callback on a revision without changing the working tree."""
import json
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[2]


def measure(mode='fixed', *args):
    rev = {'base': 'ee1d298', 'joined': 'HEAD', 'fixed': None}[mode]
    sources = {}
    if rev:
        names = subprocess.check_output(['git', 'diff', '--name-only', '--diff-filter=MD', rev,
                                         '--', 'egg/web/*.js'], cwd=root).decode().splitlines()
        data = subprocess.check_output(['git', 'cat-file', '--batch'], cwd=root,
                                       input=''.join(f'{rev}:{name}\n' for name in names).encode())
        for name in names:
            header, data = data.split(b'\n', 1)
            size = int(header.split()[-1])
            sources[name] = data[:size].decode()
            data = data[size + 1:]
    subprocess.run(['node', 'egg/tests/r-speed.mjs', mode, *args], cwd=root,
                   input=json.dumps(sources).encode(), check=True)


if __name__ == '__main__':
    measure(*sys.argv[1:])
