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
    if (not stat.S_ISDIR(info.st_mode) or getattr(info, "st_file_attributes", 0) & getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400)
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
base = root / "egg" / "data"
for folder in (base, base / "settings"):
    folder.mkdir(exist_ok=True)
    directory(folder)
settings = base / "settings"
sys.path.insert(0, str(root / "egg"))
import worlds

def open_world(*, for_copy=False):
    data = worlds.last_world(settings, for_copy=for_copy)
    if data is not None:
        folder = worlds._copy_folder(settings, data) if for_copy and not data.exists() else data
        for part in (*reversed(folder.parents), folder):
            directory(part)
    return data

parser = argparse.ArgumentParser(add_help=False, allow_abbrev=False)
parser.add_argument("--data")
parser.add_argument("--world", choices=("fresh", "continue", "copy"))
parser.add_argument("--port", type=int, default=18960)
parser.add_argument("--model")
options, other = parser.parse_known_args()
forwarded = []
args = sys.argv[1:]
index = 0
while index < len(args):
    arg = args[index]
    if arg == "--world":
        index += 2
        continue
    if arg.startswith("--world="):
        index += 1
        continue
    forwarded.append(arg)
    index += 1
if any(arg.split("=", 1)[0] in ("--d", "--da", "--dat") for arg in other):
    parser.error("Use the full --data option to resume a world.")
if any(arg.split("=", 1)[0] in ("--w", "--wo", "--wor", "--worl") for arg in other):
    parser.error("Use the full --world option to choose a world.")
if any(arg.split("=", 1)[0] in ("--m", "--mo", "--mod", "--mode") for arg in other):
    parser.error("Use the full --model option.")
if options.data is not None and options.world is not None:
    parser.error("Use either --data or --world, not both.")
if options.data is not None:
    if not options.data.strip():
        parser.error("--data requires a folder.")
    data = Path(os.path.abspath(options.data))
    for part in (*reversed(data.parents), data):
        try:
            directory(part)
        except FileNotFoundError:
            break
else:
    if options.model == "none" and options.world is None:
        choice = "fresh"
        print("The scripted demo gets a world of its own.", flush=True)
    else:
        choice = options.world or worlds.start_choice(settings)
    try:
        if choice == "fresh":
            data = fresh(root / "egg")
            print("Fresh Egg:", data, flush=True)
        elif choice == "continue":
            data = open_world()
            if data is None:
                print("There is no saved world yet. A fresh one starts.", flush=True)
                data = fresh(root / "egg")
                print("Fresh Egg:", data, flush=True)
            else:
                world_lock = worlds.claim(settings, data, options.port)
                if world_lock is not None:
                    # Keep this lock referenced until the server in this process ends.
                    safe = worlds.safe_copy(settings, data)
                    print("Continuing your last world:", data, flush=True)
                    print("Safe copy:", safe, flush=True)
                else:
                    forwarded.append("--existing-only")
        else:
            data = open_world(for_copy=True)
            if data is None:
                raise worlds.WorldError("There is no saved world to copy yet.")
            copy_lock = worlds.claim(settings, data, options.port)
            if copy_lock is None:
                raise worlds.WorldError("This world is already open in another window of the game.")
            try:
                data = worlds.from_copy(settings, data)
            finally:
                copy_lock.close()
            print("Starting from safe copy:", data, flush=True)
    except worlds.WorldError as error:
        raise SystemExit(str(error)) from None
    forwarded.extend(["--data", str(data)])
forwarded.extend(["--settings", str(settings)])
sys.argv = [str(server), *forwarded]
runpy.run_path(str(server), run_name="__main__")
