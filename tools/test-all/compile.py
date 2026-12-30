"""Compile every Python file in memory."""
from pathlib import Path

failures = []
for base in ('egg', 'room'):
    for file in Path(base).rglob('*.py'):
        try:
            compile(file.read_bytes(), str(file), 'exec')
        except Exception as error:
            failures.append(f'{file}: {error}')
if failures:
    print('\n'.join(failures))
    raise SystemExit(1)
