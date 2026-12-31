"""Small, append-only resident memory archive with a hard disk ceiling."""
import hashlib
import io
import json
import math
import os
import re
import threading
import unicodedata
from pathlib import Path


def _torn_tail(path):
    if not path.exists() or not path.stat().st_size:
        return
    with path.open("rb") as file:
        size = file.seek(0, 2)
        file.seek(size - 1)
        if file.read(1) == b"\n":
            return
        end = size
        while end:
            start = max(0, end - 4096)
            file.seek(start)
            data = file.read(end - start)
            newline = data.rfind(b"\n")
            if newline >= 0:
                end = start + newline + 1
                break
            end = start
        file.seek(end)
        try:
            json.loads(file.read())
        except (json.JSONDecodeError, UnicodeDecodeError):
            return end


def _repair_tail(path):
    end = _torn_tail(path)
    if end is None:
        return
    with path.open("r+b") as file:
        file.truncate(end)
        file.flush()
        os.fsync(file.fileno())


def _prepare_append(path, raw):
    """Return the rollback size, first new record offset and bytes to append."""
    if not path.exists():
        if raw:
            path.parent.mkdir(parents=True, exist_ok=True)
        return 0, 0, raw
    if raw:
        # Never repair on open or lookup. Under the writer lock reclaim
        # only an incomplete record before applying the archive ceiling.
        _repair_tail(path)
    with path.open("rb") as file:
        size = file.seek(0, 2)
        if size and raw:
            file.seek(-1, 2)
            if file.read(1) != b"\n":
                return size, size + 1, b"\n" + raw
        return size, size, raw


def _time(value):
    """A usable number, or None. A huge whole number cannot be a time and breaks every comparison."""
    try:
        return value if type(value) in (int, float) and math.isfinite(value) else None
    except OverflowError:
        return None


class Archive:
    LIMIT = 200 * 1024 * 1024
    ROW_LIMIT = 620
    BATCH_LIMIT = 80

    def __init__(self, folder):
        self.folder = Path(folder)
        self.path = self.folder / "memories.jsonl"
        self.lock = threading.RLock()
        self.seen = None

    @staticmethod
    def _owner(owner):
        if not isinstance(owner, str) or not owner.strip() or len(owner) > 64 or any(ord(ch) < 32 for ch in owner):
            raise ValueError("Choose a valid resident.")
        return owner.strip()

    @staticmethod
    def _terms(text):
        text = unicodedata.normalize("NFKC", str(text or "")).casefold()
        return set(re.findall(r"[^\W_]{3,}", text, re.UNICODE))

    def append(self, owner, rows):
        owner = self._owner(owner)
        if not isinstance(rows, list):
            raise ValueError("Archive rows must be a list.")
        rows = rows[:self.BATCH_LIMIT]
        packed = []
        for row in rows:
            if not isinstance(row, dict):
                continue
            text = " ".join(str(row.get("text") or "").split())[:self.ROW_LIMIT]
            if not text:
                continue
            at = _time(row.get("at"))
            private = row.get("private") is True or bool(re.match(r"^\d{1,2}:\d{2}(?::\d{2})? (?:Your host told only you, private|You answered your host, private):", text))
            key = hashlib.sha256((owner + "\0" + str(private) + "\0" + str(at) + "\0" + text).encode("utf-8", "replace")).hexdigest()[:24]
            packed.append({"id": key, "owner": owner, "at": at, "text": text, "private": private})
        if not packed:
            return {"stored": 0, "bytes": self.path.stat().st_size if self.path.exists() else 0}
        raw = b"".join((json.dumps(row, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8", "replace") for row in packed)
        with self.lock:
            if self.seen is None:
                self.seen = {row.get("id") for row in self._rows() if row.get("op") != "forget" and row.get("id")}
            requested = len(packed)
            additions, new_ids = [], set()
            for row in packed:
                if row["id"] not in self.seen and row["id"] not in new_ids:
                    additions.append(row)
                    new_ids.add(row["id"])
            raw = b"".join((json.dumps(row, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8", "replace") for row in additions)
            size, _, raw = _prepare_append(self.path, raw)
            if size + len(raw) > self.LIMIT:
                raise ValueError("The 200 MB memory archive is full; these rows remain in the save.")
            if raw:
                try:
                    with self.path.open("ab") as file:
                        file.write(raw)
                        file.flush()
                        os.fsync(file.fileno())
                except OSError:
                    try:
                        with self.path.open("r+b") as repair:
                            repair.truncate(size)
                            repair.flush()
                            os.fsync(repair.fileno())
                    finally:
                        raise
            self.seen.update(new_ids)
            return {"stored": requested, "bytes": size + len(raw)}

    def _rows(self):
        if not self.path.exists():
            return
        with self.path.open("rb") as file:
            for line in file:
                try:
                    row = json.loads(line.decode("utf-8"))
                    if isinstance(row, dict):
                        yield row
                except (ValueError, TypeError):
                    continue

    def search(self, owner, word, limit=5, include_private=False):
        owner = self._owner(owner)
        query = self._terms(word)
        if not query:
            return []
        limit = min(5, max(1, int(limit)))
        with self.lock:
            forgotten, forgotten_words = set(), []
            for index, row in enumerate(self._rows()):
                if row.get("op") == "forget" and row.get("owner") == owner:
                    if row.get("id"):
                        forgotten.add(row["id"])
                    if row.get("word"):
                        forgotten_words.append((index, self._terms(row["word"])))
            ranked, seen = [], set()
            for index, row in enumerate(self._rows()):
                private = row.get("private") or bool(re.match(r"^\d{1,2}:\d{2}(?::\d{2})? (?:Your host told only you, private|You answered your host, private):", str(row.get("text") or "")))
                if row.get("owner") != owner or row.get("op") == "forget" or private and not include_private or row.get("id") in forgotten or row.get("id") in seen:
                    continue
                words = self._terms(row.get("text"))
                if any(index < marker and terms and terms.issubset(words) for marker, terms in forgotten_words):
                    continue
                score = sum(1 for term in query if term in words)
                if score:
                    seen.add(row.get("id"))
                    ranked.append((score, _time(row.get("at")) or 0, row))
                    if len(ranked) > limit:
                        ranked.sort(key=lambda item: (-item[0], -item[1]))
                        del ranked[limit:]
        ranked.sort(key=lambda item: (-item[0], -item[1]))
        return [{"id": row["id"], "text": row["text"], "at": row.get("at")} for _, _, row in ranked[:limit]]

    def forget(self, owner, ids=None, word=None, dry=False):
        """Hide rows from recall. `dry` only checks that the mark for a word would fit."""
        owner = self._owner(owner)
        word = " ".join(str(word or "").split())[:120]
        if word:
            if not self._terms(word):
                return {"forgotten": 0}  # Too short to match any row, so no mark is written.
            with self.lock:
                raw = (json.dumps({"op": "forget", "owner": owner, "word": word}, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8", "replace")
                size, _, raw = _prepare_append(self.path, raw)
                if size + len(raw) > self.LIMIT:
                    raise ValueError("The 200 MB memory archive is full; nothing was forgotten.")
                if dry:
                    return {"forgotten": 0}
                with self.path.open("ab") as file:
                    try:
                        file.write(raw)
                        file.flush()
                        os.fsync(file.fileno())
                    except OSError:
                        file.close()
                        try:
                            with self.path.open("r+b") as repair:
                                repair.truncate(size)
                                repair.flush()
                                os.fsync(repair.fileno())
                        finally:
                            raise
            return {"forgotten": "word"}
        if not isinstance(ids, list):
            raise ValueError("Archive ids must be a list.")
        ids = list(dict.fromkeys(str(value)[:40] for value in ids if value))[:self.BATCH_LIMIT]
        if not ids:
            return {"forgotten": 0}
        with self.lock:
            raw = b"".join((json.dumps({"op": "forget", "owner": owner, "id": value}, separators=(",", ":")) + "\n").encode() for value in ids)
            size, _, raw = _prepare_append(self.path, raw)
            if size + len(raw) > self.LIMIT:
                raise ValueError("The 200 MB memory archive is full; nothing was forgotten.")
            with self.path.open("ab") as file:
                try:
                    file.write(raw)
                    file.flush()
                    os.fsync(file.fileno())
                except OSError:
                    file.close()
                    try:
                        with self.path.open("r+b") as repair:
                            repair.truncate(size)
                            repair.flush()
                            os.fsync(repair.fileno())
                    finally:
                        raise
        return {"forgotten": len(ids)}

    def handle(self, data):
        if not isinstance(data, dict):
            raise ValueError("Invalid archive request.")
        op, owner = data.get("op"), data.get("owner")
        if op == "store":
            return self.append(owner, data.get("rows"))
        if op == "search":
            return {"rows": self.search(owner, data.get("word"), data.get("limit", 5), bool(data.get("includePrivate")))}
        if op == "forget":
            return self.forget(owner, data.get("ids"), data.get("word"))
        raise ValueError("Unknown archive request.")


class VaultError(RuntimeError):
    pass


class Vault:
    """Persist bulky creations separately while the save keeps ordered references."""
    LIMIT = 200 * 1024 * 1024
    KINDS = ("world", "modelLibrary", "history", "album", "paint", "files", "workShelf", "gridMakes")

    def __init__(self, folder):
        self.folder = Path(folder)
        self.path = self.folder / "creations.jsonl"
        self.lock = threading.RLock()
        self.index = None
        self.latest = {}
        self.forget_words = {}
        self.staged = []  # The creations of a save that is still being written.
        self.kept = []  # The creations of the save on the disk. Search shows these versions.

    @staticmethod
    def _data(row):
        return json.dumps(row, ensure_ascii=False, allow_nan=False, sort_keys=True, separators=(",", ":"))

    def _key(self, row):
        digest = hashlib.sha256(self._data(row).encode("utf-8", "replace")).hexdigest()[:32]
        ident = row.get("id")
        return str(ident)[:120] if ident is not None else digest, digest

    def _marker(self, record, check=True):
        """The identity of a stored creation, or None when the record is damaged."""
        if not isinstance(record, dict) or record.get("op") != "row" or not isinstance(record.get("row"), dict):
            return None
        kind, ident, digest = (record.get(key) for key in ("kind", "id", "hash"))
        if kind not in self.KINDS or not isinstance(ident, str) or check and self._key(record["row"])[1] != digest:
            return None
        if record["row"].get("id") is None:
            ident = digest  # Older files also stored the place in the list, which changes when a row moves.
        return kind, ident, digest

    @staticmethod
    def _sum(markers):
        return hashlib.sha256("\n".join(json.dumps(marker) for marker in markers).encode()).hexdigest()[:32]

    def _load_index(self):
        if self.index is not None:
            return
        # Published together at the end: a read that breaks off must not leave half an index behind.
        index, latest, forget_words = {}, {}, {}
        try:
            file = self.path.open("rb")
        except FileNotFoundError:
            file = io.BytesIO()
        with file:
            while True:
                offset = file.tell()
                line = file.readline()
                if not line:
                    break
                try:
                    record = json.loads(line)
                    if isinstance(record, dict) and record.get("op") == "forget" and record.get("owner") and record.get("word"):
                        forget_words.setdefault(record["owner"], []).append((offset, Archive._terms(record["word"])))
                        continue
                    # A damaged row gets no entry, so the next save writes it again.
                    marker = self._marker(record)
                    if marker:
                        index.setdefault(marker, offset)
                        latest[marker[:2]] = marker
                except (ValueError, TypeError, RecursionError):
                    continue
        self.index, self.latest, self.forget_words = index, latest, forget_words
        self._show(self.kept)

    def _show(self, markers):
        self.latest.update((marker[:2], marker) for marker in markers if marker in self.index)

    def commit(self):
        """The save that uses the staged creations is on the disk. Only now search may show them."""
        with self.lock:
            self.kept, self.staged = self.staged, []
            if self.index is not None:
                self._show(self.kept)

    def pack_state(self, state, commit=True):
        """Return a save copy with large lists replaced by file-backed ordered references.
        With commit=False the caller calls commit() once that copy is safely on the disk."""
        if not isinstance(state, dict):
            raise ValueError("Invalid snapshot")
        arrays = {
            "world": state.get("world", []),
            "modelLibrary": state.get("modelLibrary", []),
            "history": state.get("history", []),
            "album": state.get("album", []),
            "paint": state.get("paint", []),
            "files": [{"id": key, "value": value} for key, value in (state.get("files") or {}).items()],
            "workShelf": [{"id": key, "value": value} for key, value in ((state.get("work") or {}).get("shelf") or {}).items()],
            "gridMakes": (state.get("grid") or {}).get("makes", []),
        }
        for kind, rows in arrays.items():
            if not isinstance(rows, list):
                raise ValueError("Invalid creation list: " + kind)
        if not any(arrays.values()) and "_vault" not in state:
            return state
        with self.lock:
            self._load_index()
            references, additions, new = {}, [], set()
            for kind, rows in arrays.items():
                references[kind] = []
                for row in rows:
                    if not isinstance(row, dict):
                        raise ValueError("Invalid creation row: " + kind)
                    key, digest = self._key(row)
                    marker = (kind, key, digest)
                    references[kind].append(marker)
                    if marker not in self.index and marker not in new:
                        new.add(marker)
                        record = {"op": "row", "kind": kind, "id": key, "hash": digest, "row": row}
                        additions.append((marker, (self._data(record) + "\n").encode("utf-8", "replace")))
            raw = b"".join(line for _, line in additions)
            size, offset, raw = _prepare_append(self.path, raw)
            if size + len(raw) > self.LIMIT:
                raise VaultError("The 200 MB creations archive is full; the current save was kept intact.")
            if raw:
                try:
                    with self.path.open("ab") as file:
                        file.write(raw)
                        file.flush()
                        os.fsync(file.fileno())
                except OSError:
                    try:
                        with self.path.open("r+b") as repair:
                            repair.truncate(size)
                            repair.flush()
                            os.fsync(repair.fileno())
                    finally:
                        raise
                for marker, line in additions:
                    self.index[marker] = offset
                    offset += len(line)
            self.staged = [marker for markers in references.values() for marker in markers]
            if commit:
                self.commit()
            sums = {kind: self._sum(markers) for kind, markers in references.items()}
            references = {kind: [self.index[marker] for marker in markers] for kind, markers in references.items()}
            packed = state.copy()
            packed["world"] = []
            packed["modelLibrary"] = []
            packed["history"] = []
            packed["album"] = []
            packed["paint"] = []
            packed["files"] = {}
            if isinstance(state.get("work"), dict):
                packed["work"] = state["work"].copy()
                packed["work"]["shelf"] = {}
            packed["grid"] = (state.get("grid") or {}).copy()
            packed["grid"]["makes"] = []
            packed["_vault"] = {"version": 1, "rows": references, "sums": sums}
            return packed

    def search(self, word, limit=5, owner=None):
        query = Archive._terms(word)
        if not query:
            return []
        limit = min(5, max(1, int(limit)))
        owner = Archive._owner(owner) if owner is not None else None
        with self.lock:
            self._load_index()
            if not self.latest:
                return []
            ranked = []
            forgotten = self.forget_words.get(owner, [])
            try:
                with self.path.open("rb") as file:
                    for marker in self.latest.values():
                        offset = self.index[marker]
                        file.seek(offset)
                        record = json.loads(file.readline())
                        kind, ident, digest = marker
                        if self._marker(record, check=False) != marker:  # The index checked the content.
                            raise ValueError("record changed")
                        row = record["row"]
                        text = " ".join(str(row.get(key) or "") for key in ("id", "name", "title", "text", "what", "by"))
                        words = Archive._terms(text)
                        if forgotten and any(offset < stamp and terms and terms.issubset(words) for stamp, terms in forgotten):
                            continue
                        score = sum(term in words for term in query)
                        if not score:
                            continue
                        label = row.get("name") or row.get("title") or row.get("text") or row.get("what") or row.get("id") or "an item"
                        description = f"Saved {kind}: {str(label)[:220]}"
                        ranked.append((score, _time(row.get("at")) or 0, {"id": kind + ":" + ident + ":" + digest, "text": description, "at": row.get("at")}))
            except (OSError, ValueError, KeyError, TypeError) as exc:
                raise VaultError("A saved creation could not be read from its local file archive.") from exc
        ranked.sort(key=lambda item: (-item[0], -item[1]))
        return [row for _, _, row in ranked[:limit]]

    def forget(self, owner, word, dry=False):
        owner = Archive._owner(owner)
        word = " ".join(str(word or "").split())[:120]
        terms = Archive._terms(word)
        if not terms:
            return {"forgotten": 0}
        with self.lock:
            self._load_index()
            raw = (json.dumps({"op": "forget", "owner": owner, "word": word}, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8", "replace")
            size, offset, raw = _prepare_append(self.path, raw)
            if size + len(raw) > self.LIMIT:
                raise VaultError("The 200 MB creations archive is full; nothing was forgotten.")
            if dry:
                return {"forgotten": 0}
            with self.path.open("ab") as file:
                try:
                    file.write(raw)
                    file.flush()
                    os.fsync(file.fileno())
                except OSError:
                    file.close()
                    try:
                        with self.path.open("r+b") as repair:
                            repair.truncate(size)
                            repair.flush()
                            os.fsync(repair.fileno())
                    finally:
                        raise
            self.forget_words.setdefault(owner, []).append((offset, terms))
        return {"forgotten": "word"}

    @staticmethod
    def _inside(state, kind):
        """The rows of a list that a save holds itself, in the form pack_state gives them."""
        part, key = {"gridMakes": ("grid", "makes"), "workShelf": ("work", "shelf")}.get(kind, (None, kind))
        box = state.get(part) if part else state
        held = box.get(key) if isinstance(box, dict) else None
        if key in ("files", "shelf"):
            return [{"id": name, "value": value} for name, value in held.items()] if isinstance(held, dict) else []
        return held if isinstance(held, list) else []

    def restore_state(self, state):
        """Rehydrate a save from its exact row places, so newer orphan records cannot leak in.
        A check sum that does not fit never locks a world out: the content opens as it is stored, one line
        says so, and the next save writes right sums. Only content that cannot be read at all is refused."""
        if not isinstance(state, dict) or "_vault" not in state:
            return state
        vault = state.get("_vault")
        if not isinstance(vault, dict) or vault.get("version") != 1 or not isinstance(vault.get("rows"), dict):
            raise VaultError("Saved creation references are invalid.")
        with self.lock:
            rows, sums = vault["rows"], vault.get("sums")
            checked = sums is not None  # Older saves carry no sums, which is no fault.
            sums = sums if isinstance(sums, dict) else {}
            restored, kept, odd = state.copy(), [], []
            for kind in self.KINDS:
                values, markers, claims, changed = [], [], [], 0
                if kind in rows:
                    refs = rows[kind]
                    if not isinstance(refs, list):
                        raise VaultError("Saved creation references are invalid.")
                else:
                    refs, values = [], self._inside(state, kind)
                    # The first vault format kept these three inside the save itself.
                    if checked or kind not in ("paint", "files", "workShelf"):
                        odd.append(f"{kind} (no list, {len(values)} found in the save)")
                if refs:
                    try:
                        with self.path.open("rb") as file:
                            size = file.seek(0, 2)
                            for ref in refs:
                                if type(ref) is not int or not 0 <= ref < size:
                                    raise VaultError("Saved creation references are invalid.")
                                file.seek(ref)
                                record = json.loads(file.readline())
                                if (not isinstance(record, dict) or record.get("op") != "row" or record.get("kind") != kind
                                        or not isinstance(record.get("row"), dict)):
                                    raise ValueError("record changed")
                                values.append(record["row"])
                                claims.append(self._marker(record, check=False))
                                try:
                                    marker = self._marker(record)
                                except (ValueError, RecursionError):
                                    marker = None
                                if marker:
                                    markers.append(marker)
                                else:
                                    changed += 1
                    except (OSError, ValueError, TypeError, RecursionError) as exc:
                        raise VaultError("A saved creation could not be read from its local file archive.") from exc
                if changed:
                    odd.append(f"{kind} ({changed} of {len(refs)} changed)")
                elif checked and kind in rows and sums.get(kind) != self._sum(claims):
                    odd.append(f"{kind} (list of {len(refs)} has another check sum)")
                kept += markers
                if kind == "gridMakes":
                    if not isinstance(restored.get("grid"), dict):
                        raise VaultError("Saved creation references are invalid.")
                    restored["grid"] = restored["grid"].copy()
                    restored["grid"]["makes"] = values
                elif kind == "files":
                    restored["files"] = {str(row.get("id")): row.get("value") for row in values}
                elif kind == "workShelf":
                    if not isinstance(restored.get("work"), dict):
                        restored["work"] = {}
                    restored["work"] = restored["work"].copy()
                    restored["work"]["shelf"] = {str(row.get("id")): row.get("value") for row in values}
                else:
                    restored[kind] = values
            self.kept = kept
            if self.index is not None:
                self._show(kept)
            if odd:
                try:
                    print("Warning: saved creations do not fit their check sums and were opened as stored: "
                          + ", ".join(odd) + ". The next save writes new sums.", flush=True)
                except (OSError, ValueError):
                    pass  # A closed console must not keep a world shut either.
            return restored
