"""Choose, check and copy saved worlds without changing their originals."""
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import socket
import stat
import sqlite3
import time
from datetime import datetime, timedelta
from urllib.parse import urlsplit

import archive
from imports import used_hashes


class WorldError(RuntimeError):
    """A save refusal the player can understand."""


DEFAULT_START = "continue"


def hold(path):
    """Take an exclusive lock, or return None when another process holds it."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = None
    try:
        connection = sqlite3.connect(path, timeout=0, isolation_level=None, check_same_thread=False)
        connection.execute("BEGIN EXCLUSIVE")
        return connection
    except sqlite3.OperationalError as exc:
        if connection:
            connection.close()
        if "locked" in str(exc).lower():
            return None
        raise OSError(str(exc)) from None
    except sqlite3.Error as exc:
        if connection:
            connection.close()
        raise OSError(str(exc)) from None


def claim(settings, world, port, wait=120):
    """Lock the world while checking its server and making its safe copy."""
    deadline = time.monotonic() + wait
    while True:
        active = running(world)
        if active == port:
            return None
        if active is not None:
            raise WorldError("This world is already open in another window of the game.")
        try:
            lock = hold(_copy_folder(settings, world) / "open.lock")
        except OSError as exc:
            raise WorldError("The safe copy could not be made, so the world was not opened. Reason: " + str(exc)) from None
        if lock:
            if running(world) is None:
                return lock
            lock.close()
        if time.monotonic() >= deadline:
            raise WorldError("This world is still being opened or closed by another start. Wait a moment and start again.")
        time.sleep(.25)


def main_window(settings, world, wait=20):
    """Lock the shared window profile, waiting only while its owner is closing."""
    settings = Path(settings)
    deadline = time.monotonic() + wait
    while True:
        try:
            lock = hold(settings / "window.lock")
        except OSError:
            return None
        if lock:
            try:
                write_json(settings / "window-user.json", {"world": str(world)})
            except OSError:
                pass
            return lock
        try:
            other = json.loads((settings / "window-user.json").read_text(encoding="utf-8"))["world"]
            active = running(other)
        except (OSError, ValueError, TypeError, KeyError):
            active = None
        if active is not None or time.monotonic() >= deadline:
            return None
        time.sleep(.25)


def check(state, opening=False):
    """Refuse a broken snapshot. Opening asks only for the parts, as every version did, so no old world is
    locked out. A new save must also have parts of the right kind before it may replace a good one."""
    if not isinstance(state, dict) or state.get("version") != 1 or any(k not in state for k in ("people", "items", "minds", "session", "chat")):
        raise ValueError("Invalid snapshot")
    if not opening and any(
            not isinstance(state.get(k), kind) for k, kind in (("people", dict), ("items", dict), ("minds", dict), ("session", (str, int, float)), ("chat", list))):
        raise ValueError("Invalid snapshot")


def write_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name("." + path.name + "." + secrets.token_hex(8) + ".writing")
    try:
        with temp.open("w", encoding="utf-8") as file:
            json.dump(value, file, ensure_ascii=False)
            file.flush()
            os.fsync(file.fileno())
        os.replace(temp, path)
    finally:
        try:
            temp.unlink()
        except FileNotFoundError:
            pass


def start_choice(settings):
    path = Path(settings) / "start.json"
    try:
        choice = json.loads(path.read_text(encoding="utf-8-sig"))["start"]
        if choice in ("fresh", "continue"):
            return choice
    except FileNotFoundError:
        write_json(path, {"start": DEFAULT_START})
        return DEFAULT_START
    except (OSError, ValueError, TypeError, KeyError):
        pass
    print("The start setting in " + str(path) + " must be \"fresh\" or \"continue\". The last world is opened.", flush=True)
    return DEFAULT_START


def remember_world(settings, world):
    settings, world = Path(settings).resolve(), Path(world).resolve()
    base = settings.parent
    try:
        value = world.relative_to(base).as_posix()
    except ValueError:
        value = str(world)
    write_json(settings / "last-world.json", {"world": value or "."})


def last_world(settings, *, for_copy=False):
    settings = Path(settings)
    base = settings.parent
    pointer = settings / "last-world.json"
    if pointer.exists() or pointer.is_symlink():
        try:
            value = json.loads(pointer.read_text(encoding="utf-8-sig")).get("world")
            if not isinstance(value, str) or not value:
                raise ValueError
            path = Path(value)
            path = (base / path).resolve() if not path.is_absolute() else path.resolve()
            if not path.is_dir() and not (for_copy and _copy_folder(settings, path).is_dir()):
                raise WorldError("The saved world folder is missing. For a new world, start with --world fresh.")
            return path
        except WorldError:
            raise
        except (OSError, ValueError, TypeError, AttributeError):
            raise WorldError("The saved world pointer cannot be read. For a new world, start with --world fresh.") from None
    candidates = list((base / "playtests").glob("*/egg.json")) + [base / "egg.json"]
    candidates = [p for p in candidates if p.is_file()]
    candidates = [p for p in candidates if not (p.parent / "demo.txt").is_file()]
    return max(candidates, key=lambda p: p.stat().st_mtime).parent if candidates else None


def running(world):
    try:
        data = json.loads((Path(world) / "session.json").read_text(encoding="utf-8"))
        url = data["studio"]
        parsed = urlsplit(url)
        if not isinstance(url, str) or parsed.scheme != "http" or parsed.hostname != "127.0.0.1" or not parsed.port:
            return None
        port, key = parsed.port, parsed.fragment
        if not key:
            return None
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
        try:
            conn.request("POST", "/api/connect", "{}", {"Content-Type": "application/json", "X-Room-Key": key, "Origin": f"http://127.0.0.1:{port}"})
            response = conn.getresponse()
            response.read()
            return port if response.status == 200 else None
        except (TimeoutError, socket.timeout):
            return port
        finally:
            conn.close()
    except (OSError, ValueError, TypeError, AttributeError, KeyError, http.client.HTTPException):
        return None


def _digest(path):
    digest = hashlib.sha256()
    with Path(path).open("rb") as file:
        for block in iter(lambda: file.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def verify(folder, earlier=None, hashed=()):
    folder = Path(folder)
    try:
        path = folder / "egg.json"
        if not path.is_file():
            raise WorldError("The save file is missing.")
        raw = path.read_text(encoding="utf-8")
        if not raw.strip():
            raise WorldError("The save file is empty.")
        if archive._torn_tail(folder / "archive" / "memories.jsonl") is not None:
            raise WorldError("Memories are missing.")
        if archive._torn_tail(folder / "vault" / "creations.jsonl") is not None:
            raise WorldError("A saved creation is missing.")
        state = json.loads(raw)
        archive.Vault(folder / "vault").restore_state(state)
        check(state, opening=True)
        made = folder / "made"
        for digest in used_hashes(state):
            asset = made / digest
            if not asset.is_file() or (hashed is not None and digest not in hashed and _digest(asset) != digest):
                raise WorldError("A saved creation is missing.")
        if earlier:
            for relative, label in (("archive/memories.jsonl", "memories"), ("vault/creations.jsonl", "creations")):
                if _size(folder / relative) < _size(Path(earlier) / relative):
                    raise WorldError(label.capitalize() + " are missing.")
    except WorldError:
        raise
    except (OSError, ValueError, TypeError, AttributeError, KeyError, OverflowError, RecursionError, archive.VaultError) as exc:
        msg = str(exc).lower()
        reason = "The save file is cut off or damaged."
        if "creation" in msg or "vault" in msg:
            reason = "A saved creation is missing."
        raise WorldError(reason) from None


def _size(path):
    try:
        return path.stat().st_size
    except OSError:
        return 0


def _copy_folder(settings, world):
    settings, world = Path(settings), Path(world).resolve()
    base = settings.parent.resolve()
    name = world.name
    if world.parent != base / "playtests":
        name += "-" + hashlib.sha256(str(world).encode()).hexdigest()[:8]
    return base / "copies" / name


def copies(settings, world):
    parent = _copy_folder(settings, world)
    pattern = re.compile(r"\d{8}-\d{6}-\d{6}\Z")
    try:
        found = [p for p in parent.iterdir() if p.is_dir() and pattern.fullmatch(p.name)]
    except OSError:
        return []
    return sorted(found, key=lambda p: p.name, reverse=True)


def good_copy(settings, world, quick=False):
    for path in copies(settings, world):
        try:
            verify(path, hashed=None if quick else ())
            return path
        except WorldError:
            pass
    return None


def _reparse(path):
    info = path.lstat()
    return stat.S_ISLNK(info.st_mode) or bool(getattr(info, "st_file_attributes", 0) & getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400))


def _raise_walk_error(exc):
    raise exc


def _copy_plain(source, destination, earlier=None):
    if _reparse(source):
        raise OSError("the world folder is a link or reparse point")
    excluded = {"window", "engine", "blackbox", "session.json", ".writer.lock", "playtests", "settings", "copies", "listen", "voice", "linux", "wsl", "linux-image"}
    linked = set()
    earlier_made = Path(earlier) / "made" if earlier else None
    for root, dirs, files in os.walk(source, onerror=_raise_walk_error, followlinks=False):
        current = Path(root)
        kept_dirs = []
        for name in dirs:
            item = current / name
            if current == source and name in excluded:
                continue
            if _reparse(item):
                raise OSError("a link or reparse point was found")
            kept_dirs.append(name)
        dirs[:] = kept_dirs
        target = destination / current.relative_to(source)
        target.mkdir(parents=True, exist_ok=True)
        for name in files:
            item = current / name
            if current == source and (name in excluded or name.endswith(".vhdx") or (name.startswith(".egg-") and name.endswith(".writing"))):
                continue
            if _reparse(item):
                raise OSError("a link or reparse point was found")
            if current == source / "made" and earlier_made and (earlier_made / name).is_file():
                old = earlier_made / name
                try:
                    if _digest(item) == name and _digest(old) == name:
                        os.link(old, target / name)
                        linked.add(name)
                        continue
                except OSError:
                    pass
            shutil.copy2(item, target / name)
            if (target / name).stat().st_size != item.stat().st_size:
                raise OSError("a file was only partly copied")
    return linked


def _stamp():
    return datetime.now().strftime("%Y%m%d-%H%M%S-%f")


def _date(path):
    stamp = path.name
    months = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")
    return f"{int(stamp[6:8])} {months[int(stamp[4:6])-1]} {stamp[:4]}, {stamp[9:11]}:{stamp[11:13]}"


def safe_copy(settings, world):
    """Make and verify a safe copy while the caller holds claim()'s world lock; every .part- folder found here is left over."""
    settings, world = Path(settings), Path(world).resolve()
    earlier = good_copy(settings, world, quick=True)
    parent = _copy_folder(settings, world)
    try:
        parent.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        raise WorldError("The safe copy could not be made, so the world was not opened. Reason: " + str(exc)) from None
    stamp = _stamp()
    # Names determine both retention and the first copy tried in recovery.
    # Keep that order even across clock rollback or a repeated timestamp.
    existing = copies(settings, world)
    if existing and stamp <= existing[0].name:
        try:
            fmt = "%Y%m%d-%H%M%S-%f"
            latest = datetime.strptime(existing[0].name, fmt)
            stamp = (latest + timedelta(microseconds=1)).strftime(fmt)
        except (ValueError, OverflowError):
            raise WorldError("A safe copy has an invalid date. The world was not opened.") from None
    part, final = parent / (".part-" + stamp), parent / stamp
    try:
        linked = _copy_plain(world, part, earlier)
        archive._repair_tail(part / "archive" / "memories.jsonl")
        archive._repair_tail(part / "vault" / "creations.jsonl")
    except (OSError, ValueError, TypeError, RecursionError) as exc:
        shutil.rmtree(part, ignore_errors=True)
        raise WorldError("The safe copy could not be made, so the world was not opened. Reason: " + str(exc)) from None
    try:
        verify(part, earlier, hashed=linked)
    except WorldError as exc:
        shutil.rmtree(part, ignore_errors=True)
        if earlier:
            earlier = good_copy(settings, world)
            if earlier is None:
                raise WorldError(f"This world could not be opened. There is no earlier copy.\n{exc} Nothing in {world} was changed.\nFor a new world, start with --world fresh.") from None
            raise WorldError(f"This world could not be opened. Your copy from {_date(earlier)} is safe: {earlier}\n{exc} Nothing in {world} was changed.\nTo go on from the copy, start with --world copy. For a new world, start with --world fresh.") from None
        raise WorldError(f"This world could not be opened. There is no earlier copy.\n{exc} Nothing in {world} was changed.\nFor a new world, start with --world fresh.") from None
    try:
        os.replace(part, final)
    except OSError as exc:
        shutil.rmtree(part, ignore_errors=True)
        raise WorldError("The safe copy could not be made, so the world was not opened. Reason: " + str(exc)) from None
    for old in copies(settings, world)[5:]:
        try:
            shutil.rmtree(old)
        except OSError:
            print("An older safe copy could not be removed. Check available disk space.", flush=True)
    for stale in parent.glob(".part-*"):
        shutil.rmtree(stale, ignore_errors=True)
    return final


def from_copy(settings, world):
    settings, world = Path(settings), Path(world)
    good = good_copy(settings, world)
    if not good:
        raise WorldError("There is no good safe copy of this world. Choose a new world with --world fresh.")
    base = settings.parent
    parent = base / "playtests"
    parent.mkdir(parents=True, exist_ok=True)
    target = parent / (secrets.token_hex(16) + "-" + secrets.token_hex(2))
    target.mkdir()
    try:
        _copy_plain(good, target)
        verify(target, good)
    except (OSError, WorldError) as exc:
        shutil.rmtree(target, ignore_errors=True)
        raise WorldError("The safe copy could not be opened. Reason: " + str(exc)) from None
    return target
