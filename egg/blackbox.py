"""Local, bounded flight recorder for the Egg."""
from __future__ import annotations

import argparse
import datetime as dt
import gzip
import json
import math
import re
import threading
import time
import zipfile
from pathlib import Path

MAX_BYTES = 300 * 1024 * 1024
ACTIVE_BYTES = 290 * 1024 * 1024
KEEP_DAYS = 14
EVENTS = {"question", "action", "speech", "meter", "pose", "hold", "limit", "viewer", "error", "host"}


# An answer that asks for the owner's files, or names one, is private even if its turn began in the Room.
_HOST_FILES = re.compile(r"\bhost[\s_-]?(?:files|read)\b|/host/", re.I)


def _text(value, limit=48):
    value = str(value or "")
    if re.search(r"\s", value) or len(value) > limit:
        return ""
    if re.search(r"api[\s_-]*key|token|secret|(?:sk-|hf_|gh[pousr]_|xox[baprs]-|AIza)|eyJ", value, re.I):
        return "[redacted]"
    return re.sub(r"[^\w./+-]", "", value, flags=re.UNICODE)[:limit]


def _answer(value):
    value = re.sub(r"[\x00-\x1f\x7f]", " ", value)
    return re.sub(r"\b(?:api[\s_-]*key|token|secret)\s*[:=]\s*[^\s,;]{4,}|\b(?:sk-[a-z0-9_-]{12,}|hf_[a-z0-9]{20,}|gh[pousr]_[a-z0-9]{20,}|xox[baprs]-[a-z0-9-]{20,}|AIza[a-z0-9_-]{20,})\b|\beyJ[a-z0-9_-]{10,}\.[a-z0-9_-]{8,}\.[a-z0-9_-]{8,}\b|\b[a-z0-9._-]{24,}\b", "[redacted]", value, flags=re.I)[:1200]


def _number(value, low=0, high=1_000_000):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        return None
    return round(max(low, min(high, value)), 3)


def _row(source):
    if not isinstance(source, dict) or source.get("event") not in EVENTS:
        return None
    kind = source["event"]
    row = {"event": kind, "at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="milliseconds")}
    world = _number(source.get("world"), 0, 1e12)
    if world is not None:
        row["world"] = world
    if kind in ("question", "speech") and type(source.get("id")) is int and 0 <= source["id"] < 2**53:
        row["id"] = source["id"]
    if kind == "question":
        row.update(phase=_text(source.get("phase"), 12), name=_text(source.get("name"), 20),
                   kind=_text(source.get("kind"), 24),
                   private=bool(source.get("private")) or bool(_HOST_FILES.search(str(source.get("answer") or ""))))
        for key, high in (("promptChars", 1_000_000), ("answerChars", 1_000_000), ("waitMs", 86_400_000)):
            value = _number(source.get(key), 0, high)
            if value is not None:
                row[key] = int(value)
        if type(source.get("refused")) is bool:
            row["refused"] = source["refused"] and not row["private"]
        if source.get("errorType"):
            row["errorType"] = _text(source["errorType"], 32)
        if source.get("outcome"):
            row["outcome"] = _text(source["outcome"], 16)
        answer = source.get("answer")
        if not row["private"] and isinstance(answer, str):
            row["answer"] = _answer(answer)
    elif kind == "action":
        row.update(phase=_text(source.get("phase"), 12), name=_text(source.get("name"), 20), op=_text(source.get("op"), 24))
        if type(source.get("ok")) is bool:
            row["ok"] = source["ok"]
        value = _number(source.get("resultChars"), 0, 10_000)
        if value is not None:
            row["resultChars"] = int(value)
    elif kind == "speech":
        row.update(phase=_text(source.get("phase"), 12), name=_text(source.get("name"), 20))
        value = _number(source.get("characters"), 0, 100_000)
        if value is not None:
            row["characters"] = int(value)
        digest = source.get("hash")
        if isinstance(digest, str) and re.fullmatch(r"[a-f0-9]{8}", digest):
            row["hash"] = digest
    elif kind == "meter":
        row.update(name=_text(source.get("name"), 20))
        for key in ("energy", "focus"):
            value = _number(source.get(key), 0, 100)
            if value is not None:
                row[key] = value
    elif kind == "pose":
        row.update(name=_text(source.get("name"), 20), op=_text(source.get("op"), 24))
        for key in ("x", "y", "z", "yaw"):
            value = _number(source.get(key), -1e7, 1e7)
            if value is not None:
                row[key] = value
    elif kind in ("hold", "limit"):
        row.update(source=_text(source.get("source"), 24), kind=_text(source.get("kind"), 24),
                   name=_text(source.get("name"), 20), op=_text(source.get("op"), 24))
        value = _number(source.get("durationMs"), 0, 86_400_000)
        if value is not None:
            row["durationMs"] = value
    elif kind == "viewer":
        row.update(page=source.get("page") if source.get("page") in ("studio", "stream") else "viewer")
        for key, high in (("fps", 1000), ("longestMs", 86_400_000), ("memoryMB", 1_000_000)):
            value = _number(source.get(key), 0, high)
            if value is not None:
                row[key] = value
    elif kind == "error":
        categories = {"Error", "TypeError", "ReferenceError", "SyntaxError", "RangeError", "rejection", "error"}
        row.update(page=source.get("page") if source.get("page") in ("studio", "stream", "engine") else "viewer",
                   category=source.get("category") if source.get("category") in categories else "error")
        value = _number(source.get("characters"), 0, 1_000_000)
        if value is not None:
            row["characters"] = int(value)
    elif kind == "host":
        row.update(operation=_text(source.get("operation"), 24))
        field = source.get("field")
        if row["operation"] == "settings.apply" and isinstance(field, dict):
            scope, keys, tick = field.get("scope"), field.get("keys"), field.get("tick")
            if (scope in ("world.sim", "world.sky", "world.settings") and isinstance(keys, list)
                    and type(tick) is int and 0 <= tick <= 2**53 - 1):
                row["field"] = {"scope": scope, "tick": tick,
                                "keys": [safe for key in keys[:32] if isinstance(key, str) and (safe := _text(key))]}
        elif field:
            row["field"] = _text(field, 24)
    return row


def _stamp(path):
    match = re.fullmatch(r"(\d{4}-\d\d-\d\d-\d\d)\.jsonl(?:\.gz)?", path.name)
    if not match:
        return None
    try:
        return dt.datetime.strptime(match.group(1), "%Y-%m-%d-%H").replace(tzinfo=dt.timezone.utc)
    except ValueError:
        return None


class Recorder:
    def __init__(self, data):
        self.folder = Path(data) / "blackbox"
        self.folder.mkdir(parents=True, exist_ok=True)
        self.lock = threading.RLock()
        self.tidied = None  # The hour file and the clock of the last tidying.
        with self.lock:
            self._trim(dt.datetime.now(dt.timezone.utc))

    def add(self, rows):
        now = dt.datetime.now(dt.timezone.utc)
        active = self.folder / (now.strftime("%Y-%m-%d-%H") + ".jsonl")
        safe = [row for item in list(rows or [])[:128] if (row := _row(item))]
        if not safe:
            return 0
        with self.lock:
            # Pages write twice a second. Reading the whole folder each time only wears a slow disk.
            tidy = self.tidied is None or self.tidied[0] != active or time.monotonic() - self.tidied[1] >= 60
            if tidy:
                self._pack_old(active)
                self.tidied = active, time.monotonic()
            lines = b"".join((json.dumps(row, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8") for row in safe)
            current_size = active.stat().st_size if active.exists() else 0
            if current_size + len(lines) > ACTIVE_BYTES:
                self._trim(now)
                return 0
            with active.open("ab") as handle:
                handle.write(lines)
                handle.flush()
            if tidy:
                self._trim(now)
        return len(safe)

    def _pack_old(self, active):
        for path in self.folder.glob("*.jsonl"):
            if path == active:
                continue
            target = path.with_suffix(path.suffix + ".gz")
            temp = target.with_name(target.name + ".writing")
            try:
                with path.open("rb") as source, temp.open("wb") as raw:
                    with gzip.GzipFile(fileobj=raw, mode="wb", mtime=0) as packed:
                        while part := source.read(1024 * 1024):
                            packed.write(part)
                temp.replace(target)
                path.unlink(missing_ok=True)
            except OSError:
                self._drop(temp)

    @staticmethod
    def _drop(path):
        """A file held open by another program stays for the next round. It must never stop the game."""
        try:
            path.unlink(missing_ok=True)
            return True
        except OSError:
            return False

    def _trim(self, now):
        for path in self.folder.glob("*.writing"):
            self._drop(path)
        cutoff = now - dt.timedelta(days=KEEP_DAYS)
        sizes = []
        for path in self.folder.iterdir():
            stamp = _stamp(path)
            if not stamp or stamp < cutoff and self._drop(path):
                continue
            try:
                sizes.append((stamp, path, path.stat().st_size))
            except OSError:
                pass
        sizes.sort(key=lambda row: row[0])
        total = sum(size for _, _, size in sizes)
        for _, path, size in sizes:
            if total <= MAX_BYTES:
                break
            if self._drop(path):
                total -= size

    def files(self, hours):
        now = dt.datetime.now(dt.timezone.utc)
        cutoff = now - dt.timedelta(hours=max(1, min(336, int(hours))))
        return sorted((p for p in self.folder.iterdir() if (stamp := _stamp(p)) and cutoff <= stamp <= now + dt.timedelta(hours=1)), key=lambda p: p.name)

    @staticmethod
    def _read(path):
        try:
            opener = gzip.open if path.suffix == ".gz" else open
            with opener(path, "rt", encoding="utf-8", errors="replace") as handle:
                for line in handle:
                    try:
                        row = json.loads(line)
                    except (ValueError, TypeError):
                        continue
                    if isinstance(row, dict) and row.get("event") in EVENTS:
                        yield row
        except (OSError, EOFError, gzip.BadGzipFile):
            return

    def diagnose(self, hours=1):
        rows = (row for path in self.files(hours) for row in self._read(path))
        issues = []
        refused = {}
        pending = {}
        poses = {}
        voices = {}
        sentences = {}
        view_memory = {}
        def add(rule, row, detail, evidence=None):
            if len(issues) >= 500:
                return
            issues.append({"time": row.get("at", "unknown"), "rule": rule, "detail": detail,
                           "rows": evidence or [row]})
        for row in rows:
            event = row.get("event")
            if event == "question":
                key = (row.get("name"), row.get("kind"), row.get("id"))
                if row.get("phase") == "start":
                    pending[key] = row
                elif row.get("phase") == "end":
                    start = pending.pop(key, None)
                    if row.get("refused"):
                        count, tail = refused.get((row.get("name"), row.get("kind")), (0, []))
                        refused[(row.get("name"), row.get("kind"))] = (count + 1, (tail + [row])[-3:])
                    if start and row.get("waitMs", 0) > 60_000:
                        add("no answer over 60 s", row, f"{row.get('name')} {row.get('kind')} waited {row.get('waitMs') / 1000:.1f} s", [start, row])
            elif event == "action":
                poses.pop(row.get("name"), None)
            elif event == "pose":
                name, op = row.get("name"), row.get("op")
                if not name or op not in {"walk", "go", "approach", "run", "sidestep", "station", "circle", "follow"}:
                    poses.pop(name, None)
                    continue
                point = tuple(round(float(row.get(k, 0)) / .08) for k in ("x", "y", "z"))
                old = poses.get(name)
                if not old or old[0] != point or old[1].get("op") != op:
                    poses[name] = (point, row, False)
                else:
                    first = _number(old[1].get("world"), 0, 1e12); last = _number(row.get("world"), 0, 1e12)
                    if first is not None and last is not None and last - first >= 20 and not old[2]:
                        add("action standing still over 20 s", row, f"{name} {op} stayed at one position", [old[1], row])
                        poses[name] = (point, old[1], True)
            elif event == "speech":
                name = row.get("name")
                key = (name, row.get("id"))
                if row.get("phase") == "start":
                    other = next((line for (speaker, _), line in voices.items() if speaker != name), None)
                    if other:
                        add("two voices at once", row, f"{other.get('name')} overlaps {name}", [other, row])
                    voices[key] = row
                    digest = row.get("hash")
                    if digest and row.get("characters", 0) >= 12:
                        old = sentences.get((name, digest))
                        first, last = _parse_at(old.get("at")) if old else None, _parse_at(row.get("at"))
                        if first and last and 0 <= (last - first).total_seconds() <= 60:
                            add("repeated sentence", row, f"{name} repeated sentence hash {digest}", [old, row])
                        sentences[(name, digest)] = row
                        if len(sentences) > 50_000:
                            sentences.pop(next(iter(sentences)))
                elif row.get("phase") == "end":
                    voices.pop(key, None)
            elif event == "viewer":
                if row.get("fps") is not None and row["fps"] < 45:
                    add("speed under 45 pictures/s", row, f"{row.get('page')} measured {row['fps']:.1f} pictures/s")
                if row.get("memoryMB") is not None:
                    first, last = view_memory.get(row.get("page"), (row, row))
                    if row["memoryMB"] - first["memoryMB"] >= 100:
                        add("growing memory", row, f"{row.get('page')} grew by {row['memoryMB'] - first['memoryMB']:.0f} MB", [first, row])
                        first = row
                    view_memory[row.get("page")] = (first, row)
            elif event == "limit":
                add("limits hit", row, f"{row.get('kind') or 'joint/speed'} limit during {row.get('op') or 'movement'}")
        for (name, kind), (count, items) in refused.items():
            if count >= 3:
                add("same refusal three times or more", items[-1], f"{name} refused {kind} {count} times", items)
        for (name, kind, _), start in pending.items():
            began = _parse_at(start.get("at"))
            if began and (dt.datetime.now(dt.timezone.utc) - began).total_seconds() > 60:
                add("no answer over 60 s", start, f"{name} {kind} has had no answer for over 60 s")
        return sorted(issues, key=lambda item: item["time"])

    def recent(self, hours=1, limit=5000):
        rows = [row for path in self.files(hours) for row in self._read(path)]
        return rows[-max(1, min(120_000, int(limit))):]

    def report(self, hours=24):
        reports = self.folder.parent / "reports"
        reports.mkdir(parents=True, exist_ok=True)
        now = dt.datetime.now(dt.timezone.utc)
        target = reports / ("blackbox-" + now.strftime("%Y%m%d-%H%M%S-%f") + ".zip")
        temp = target.with_name(target.name + ".writing")
        diagnosis = self.diagnose(hours)
        lines = [f"Blackbox report · last {hours} hours", ""]
        if not diagnosis:
            lines.append("No rule-based diagnosis found.")
        for item in diagnosis:
            lines.append(f"{item['time']} {item['rule']}: {item['detail']}")
            lines.extend("  " + json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in item["rows"])
        kept = []
        total = 0
        for path in reversed(self.files(hours)):
            size = path.stat().st_size
            if total + size <= MAX_BYTES - 5 * 1024 * 1024:
                kept.append(path)
                total += size
        try:
            with zipfile.ZipFile(temp, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
                archive.writestr("diagnosis.txt", "\n".join(lines) + "\n")
                for path in reversed(kept):
                    archive.write(path, "blackbox/" + path.name)
            temp.replace(target)
        except Exception:
            temp.unlink(missing_ok=True)
            raise
        for path in reports.glob("*.writing"):
            try:
                if now.timestamp() - path.stat().st_mtime > 3600:
                    path.unlink(missing_ok=True)
            except OSError:
                pass
        reports = sorted(reports.glob("blackbox-*.zip"), key=lambda path: path.stat().st_mtime)
        cutoff = now.timestamp() - KEEP_DAYS * 86400
        for path in reports:
            if path.stat().st_mtime < cutoff:
                path.unlink(missing_ok=True)
        reports = [path for path in reports if path.exists()]
        total = sum(path.stat().st_size for path in reports)
        for path in reports:
            if total <= MAX_BYTES:
                break
            size = path.stat().st_size
            path.unlink(missing_ok=True)
            total -= size
        return target


def _parse_at(value):
    try:
        parsed = dt.datetime.fromisoformat(value)
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=dt.timezone.utc)
    except (TypeError, ValueError):
        return None


def _print_diagnosis(items):
    if not items:
        print("No rule-based diagnosis found.")
        return
    for item in items:
        print(f"{item['time']} {item['rule']}: {item['detail']}")
        for row in item["rows"]:
            print("  " + json.dumps(row, ensure_ascii=False, separators=(",", ":")))


def main(argv=None):
    parser = argparse.ArgumentParser(description="Diagnose recent Egg recorder rows")
    parser.add_argument("--hours", type=int, default=1)
    args = parser.parse_args(argv)
    recorder = Recorder(Path(__file__).resolve().parent / "data")
    _print_diagnosis(recorder.diagnose(args.hours))


if __name__ == "__main__":
    main()
