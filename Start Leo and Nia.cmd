@echo off & goto :batch
r"""
:batch
setlocal EnableExtensions DisableDelayedExpansion
title Leo and Nia
cd /d "%~dp0" || exit /b 1
set "PY="
if exist ".venv\Scripts\python.exe" set "PY=.venv\Scripts\python.exe"
if not defined PY where py >nul 2>nul && set "PY=py -3.11"
if not defined PY set "PY=python"
%PY% -c "import playwright, websockets, psutil, win32com" 2>nul
if errorlevel 1 (
  echo Some Python packages are missing. Run this once, then start again:
  echo   %PY% -m pip install -r requirements.txt
  pause
  exit /b 1
)
rem Python -x skips the first line and treats the batch section as a docstring.
%PY% -X utf8 -x "%~f0" %*
if errorlevel 1 (
  pause
  exit /b 1
)
exit /b 0
"""
import argparse
import os
from pathlib import Path
import runpy
import secrets
import stat
import sys
import tempfile


def directory(path):
    info = path.lstat()
    if (not stat.S_ISDIR(info.st_mode) or info.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT
            or path.resolve(strict=True) != path):
        raise SystemExit("Unsafe Egg directory. Launch stopped.")


def fresh(egg):
    base = egg / "data"
    for folder in (base, base / "playtests"):
        folder.mkdir(exist_ok=True)
        directory(folder)
    parent = base / "playtests"
    data = Path(tempfile.mkdtemp(dir=parent, prefix=secrets.token_hex(16) + "-"))
    directory(data)
    if data.parent != parent or any(data.iterdir()):
        raise SystemExit("Expected an empty playtest directory. Launch stopped.")
    return data


root = Path(__file__).absolute().parent
directory(root)
directory(root / "egg")
server = root / "egg" / "server.py"
if not server.is_file() or server.resolve(strict=True) != server:
    raise SystemExit("Missing or redirected Egg server. Launch stopped.")

parser = argparse.ArgumentParser(add_help=False, allow_abbrev=False)
parser.add_argument("--data")
options, other = parser.parse_known_args()
if any(arg.split("=", 1)[0] in ("--d", "--da", "--dat") for arg in other):
    parser.error("Use the full --data option to resume a world.")
if options.data is None:
    data = fresh(root / "egg")
    print("Fresh Egg:", data, flush=True)
    sys.argv.extend(["--data", str(data)])
elif not options.data.strip():
    parser.error("--data requires a folder.")
else:
    # Preserve explicit paths, including new folders, but reject redirected parents.
    target = Path(os.path.abspath(options.data))
    for part in (*reversed(target.parents), target):
        try:
            directory(part)
        except FileNotFoundError:
            break
runpy.run_path(str(server), run_name="__main__")
