"""What a resident keeps between tasks: checkpoints, sequences that worked, promises, and what went wrong.

One SQLite file per world. The engine decides what happened and sends rows here; nothing in this file
is the state of the world. Every read goes through Mind, which belongs to one resident and can only
return that resident's own rows and the shared rows they took part in."""
import hashlib
import json
import math
import re
from contextlib import contextmanager
import sqlite3
import threading
from pathlib import Path

from archive import Archive

SCHEMA = """
create table if not exists task_context (
  owner text not null, task text not null,
  machine text not null default '', kind text not null default '', title text not null default '',
  status text not null check (status in ('open', 'suspended', 'done')),
  summary text not null default '',
  checkpoint text not null default '{}' check (json_valid(checkpoint)),
  results text not null default '[]' check (json_valid(results)),
  version integer not null default 1, opened real not null, at real not null, stale integer not null default 0,
  secret integer not null default 0,     -- from an order given in private: shown in private turns only
  primary key (owner, task)
);
create table if not exists task_history (       -- earlier versions of a checkpoint
  owner text not null, task text not null, version integer not null,
  status text not null, summary text not null, checkpoint text not null, at real not null,
  primary key (owner, task, version)
);
create table if not exists skill_run (          -- a sequence the engine confirmed
  id integer primary key, owner text not null, machine text not null, intent text not null,
  steps text not null check (json_valid(steps)), result text not null,
  uses integer not null default 1, at real not null, stale integer not null default 0, secret integer not null default 0,
  failed integer not null default 0, failed_at real,  -- failures since the last success, and when the last one happened
  told integer not null default 0,  -- explicitly communicated to this owner, awaiting their own receipt
  unique (owner, machine, steps)
);
create table if not exists social (
  id text primary key,
  kind text not null check (kind in ('promise', 'project', 'conversation', 'lesson')),
  text text not null, made_by text not null, made_to text not null default '',
  private integer not null default 0 check (private in (0, 1)),
  status text not null default 'open' check (status in ('open', 'kept', 'broken', 'dropped', 'noted')),
  source text not null default '', due real, at real not null, closed real,
  version integer not null default 1, stale integer not null default 0
);
create table if not exists social_seen (        -- who may recall a social row
  id text not null references social, owner text not null, primary key (id, owner)
);
create table if not exists observer_event (
  id integer primary key, owner text not null, cause text not null,
  evidence text not null check (json_valid(evidence)), advice text not null,
  outcome text not null default '', at real not null, stale integer not null default 0
);
create table if not exists metric (
  id integer primary key, owner text not null, kind text not null,
  calls integer not null, chars integer not null, prompt_tokens integer not null, output_tokens integer not null,
  model_ms real not null, at real not null
);
create table if not exists applied (            -- rows already taken in, so a batch sent twice counts once
  owner text not null, seq integer not null, at real not null, primary key (owner, seq, at)
);
create table if not exists forgotten (          -- words a resident let go: what was written up to then stays hidden from them
  owner text not null, word text not null, at real not null, primary key (owner, word, at)
);
create index if not exists task_by_owner on task_context (owner, status, at);
create index if not exists skill_by_owner on skill_run (owner, machine, at);
create index if not exists seen_by_owner on social_seen (owner);
create index if not exists observer_by_owner on observer_event (owner, at);
"""

_OWNER = re.compile(r"[0-9a-fA-F-]{8,64}")
_WORD = re.compile(r"[^\W\d_]{3,}", re.UNICODE)
_COMMON = frozenset("the and for with from that this then into your you have has are was were not but can will "
                    "its their them they she him her his our out one two all any get got make made use used".split())
HALF_LIFE = 1200     # world seconds, also the window for a recent failed reuse

# The limits of the file, each for one resident. A batch that writes to a table brings it back to its limit.
HISTORY = 8          # versions kept for one task
TASKS_DONE = 200     # finished tasks, newest first; an open or suspended task is never pruned
SKILLS = 400         # sequences that worked; above this the least used go, oldest first
SKILLS_NEW = 50      # of those, the newest are safe, or nothing new could be learned in a full store
SOCIAL_OPEN = 200    # settled social rows a resident may recall; open ones are never pruned
EVENTS = 400         # observer rows
METRICS = 300        # single counts; older ones are added up into one row per kind
FORGOTTEN = 200      # forgotten words, but a word stays as long as a row it hides exists
HIDDEN = 50          # finished rows of a later save, per table: they take no place from the rows that count

# What is compared with a forgotten word, by table.
SAID = {"task_context": ("title", "summary", "results"), "skill_run": ("machine", "intent", "steps", "result"),
        "social": ("text",), "observer_event": ("evidence", "advice")}


def words(text):
    return {w for w in (m.group().casefold() for m in _WORD.finditer(str(text or ""))) if w not in _COMMON}


# An order for the body is the same order only when it says the same, apart from these.
_POLITE = frozenset("please kindly just again now the a an can could will would you".split())
# Such a word points at something that may be another thing next time.
_POINTS = frozenset("it this that these those them there here he she they him her his hers their one ones other another else same".split())


def body_key(order):
    """The place of one order among the remembered body sequences, or nothing when its words do not stand alone."""
    said = [w for w in re.findall(r"\w+", str(order or "").casefold()) if w not in _POLITE]
    if not said or _POINTS.intersection(said):
        return ""
    return "body:" + hashlib.sha256(" ".join(said).encode()).hexdigest()[:16]


# Only the colour may change in a single-object order. Negations, quantities,
# pronouns, compound orders and unknown modifiers never enter this fallback.
_COLOURS = frozenset("red green blue yellow orange purple pink brown white black grey gray".split())


def _object_order(order):
    match = re.fullmatch(r"(?:(?:can|could|will|would) you )?(?:please |kindly )?"
                         r"(eat) (?:the |a |an )?([a-z]+) ([a-z]+)(?: again)?[.!?]?",
                         " ".join(str(order or "").casefold().split()))
    if match and match[2] in _COLOURS and match[3] not in _POINTS:
        return match.groups()


def _adapt_steps(row, requested, target):
    source = _object_order(row["intent"])
    if not source or source[0] != requested[0] or source[2] != requested[2] or source[1] == requested[1]:
        return None
    steps = json.loads(row["steps"])
    if not isinstance(steps, list) or not all(isinstance(step, dict) for step in steps):
        return None
    ops = [step.get("do") for step in steps]
    end = ["take", "eat"]
    if ops[-len(end):] != end or any(op not in ("go", "look", "examine") for op in ops[:-len(end)]):
        return None
    adapted = []
    for step in steps:
        op = step["do"]
        if op == "eat" and set(step) == {"do"}:
            adapted.append(step)
            continue
        field = {"go": "to", "look": "at", "take": "what", "examine": "what"}.get(op)
        if not field or set(step) != {"do", field} or str(step[field]).casefold() not in (source[2], " ".join(source[1:])):
            return None
        adapted.append({"do": op, field: target})
    return adapted


def _text(value, limit):
    return " ".join(str(value or "").split())[:limit]


def _number(value, default=0.0):
    return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) and value == value else default


def _said(value):
    """The words inside a stored value, without the names of its fields."""
    if isinstance(value, dict):
        value = list(value.values())
    return " ".join(map(_said, value)) if isinstance(value, list) else str(value)


def _terms(row, table):
    """The words of a row by which it can be forgotten."""
    return Archive._terms(" ".join(_said(json.loads(row[f]) if f in ("steps", "results", "evidence") else row[f]) for f in SAID[table]))


def _spoken_step(step):
    if not isinstance(step, dict):
        return None
    keys = set(step)
    if step.get("do") == "wait" and keys == {"do", "seconds"}:
        return f"wait {step['seconds']} seconds"
    if step.get("do") == "operate":
        if keys == {"do", "what", "op"} and step["op"] == "take":
            return f"take from {step['what']}"
        if keys == {"do", "what", "op", "name", "count"} and step["op"] == "print":
            return f"print {step['count']} {step['name']} at {step['what']}"
    if isinstance(step.get("do"), str) and keys <= {"do", "what", "who", "to"} and len(keys) <= 2:
        fields = [step[k] for k in ("do", "what", "who", "to") if k in step]
        if all(isinstance(v, str) and v for v in fields):
            return " ".join(fields)
    return None


def _owner(value):
    if not isinstance(value, str) or not _OWNER.fullmatch(value):
        raise ValueError("Unknown resident.")
    return value


def _json(value, limit):
    raw = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    if len(raw) > limit:
        raise ValueError("That record is too large to keep.")
    return raw


class Store:
    """The file of one world. A world without it, or with a damaged one, runs as before."""

    def __init__(self, folder):
        self.path = Path(folder) / "mind.sqlite"
        self.lock = threading.RLock()
        self.off = ""
        self.db = None
        self.depth = 0
        try:
            self._open()
        except (sqlite3.Error, OSError) as exc:
            self.off = f"Task memory is off ({type(exc).__name__})."

    def _open(self, first=True):
        db = sqlite3.connect(self.path, timeout=2, isolation_level=None, check_same_thread=False)
        db.row_factory = sqlite3.Row
        try:
            # A rollback journal leaves one file to copy. The world folder is copied while the game runs.
            db.execute("pragma journal_mode = delete")
            db.execute("pragma synchronous = normal")
            db.execute("pragma foreign_keys = on")
            if first:
                if db.execute("pragma quick_check").fetchone()[0] != "ok":
                    raise sqlite3.DatabaseError("damaged")
                db.executescript(SCHEMA)
            elif db.execute("pragma quick_check").fetchone()[0] != "ok":
                raise sqlite3.DatabaseError("damaged")
            self._migrate(db)
        except BaseException:
            db.close()  # A damaged file is left as it is, and unlocked.
            raise
        if first:
            db.close()
        return db

    @staticmethod
    def _migrate(db):
        cols = {row[1] for row in db.execute("pragma table_info(skill_run)")}
        if "secret" not in cols:
            # The earliest stores did not record which orders were private.
            db.execute("alter table skill_run add column secret integer not null default 1")
            if "secret" not in {row[1] for row in db.execute("pragma table_info(task_context)")}:
                db.execute("alter table task_context add column secret integer not null default 1")
        if "told" not in cols:
            db.execute("alter table skill_run add column told integer not null default 0")
        if "failed" not in cols:
            db.execute("alter table skill_run add column failed integer not null default 0")
        if "failed_at" not in cols:
            db.execute("alter table skill_run add column failed_at real")
            # Previously a failure overwrote the time of the last success.
            db.execute("update skill_run set failed_at = at where failed > 0")

    @contextmanager
    def session(self):
        """The file is open only while one request runs, so a world folder can be moved or deleted at any other time."""
        with self.lock:
            opened = False
            try:
                if self.depth == 0:
                    if not self.path.exists():
                        raise sqlite3.DatabaseError("missing")
                    self.db = self._open(False)
                self.depth += 1
                opened = True
                yield self.db
            finally:
                if opened:
                    self.depth -= 1
                    if self.depth == 0 and self.db is not None:
                        self.db.close()
                        self.db = None

    def close(self):
        pass  # Nothing stays open between requests.

    def mind(self, owner):
        return Mind(self, _owner(owner))

    def rebase(self, time):
        """The world was loaded at this time. Whatever was written after it did not happen there."""
        if self.off:
            return 0
        time = math.ceil(_number(time))  # Rows carry whole seconds, rounded: the second of the save still counts.
        try:
            return self._rebase(time)
        except (sqlite3.Error, OSError) as exc:
            self._disable(exc)
            return 0

    def _rebase(self, time):
        with self.session():
            self.db.execute("begin")
            self.db.execute("delete from applied where at > ?", (time,))
            self.db.execute("delete from forgotten where at > ?", (time,))  # In this save it is not forgotten yet.
            self.db.execute("update skill_run set failed = 0, failed_at = null where failed_at > ?", (time,))
            count = 0
            for table in ("task_context", "skill_run", "social", "observer_event"):
                count += self.db.execute(f"update {table} set stale = 1 where stale = 0 and at > ?", (time,)).rowcount
            # An earlier version of a checkpoint that is still true comes back.
            for row in self.db.execute("select owner, task from task_context where stale = 1").fetchall():
                old = self.db.execute("select * from task_history where owner = ? and task = ? and at <= ? "
                                      "order by version desc limit 1", (row["owner"], row["task"], time)).fetchone()
                if old:
                    self.db.execute("update task_context set stale = 0, status = ?, summary = ?, checkpoint = ?, version = ?, at = ? "
                                    "where owner = ? and task = ?", (old["status"], old["summary"], old["checkpoint"],
                                                                    old["version"], old["at"], row["owner"], row["task"]))
                    self.db.execute("delete from task_history where owner = ? and task = ? and version > ?",
                                    (row["owner"], row["task"], old["version"]))
                    count -= 1
            self.db.execute("commit")
            return count

    def _disable(self, exc):
        """The game goes on. Task memory stays off and no handle stays open."""
        self.off = f"Task memory is off ({type(exc).__name__})."
        db, self.db = self.db, None
        if db is not None:
            try:
                db.close()
            except sqlite3.Error:
                pass

    def handle(self, data):
        """The engine's one door. An unknown request is refused, never guessed."""
        if not isinstance(data, dict):
            raise ValueError("Invalid memory request.")
        if self.off:
            return {"off": self.off}
        try:
            with self.session():
                op = data.get("op")
                if op == "rebase":
                    return {"hidden": self.rebase(data.get("time"))}
                mind = self.mind(data.get("owner"))
                if op == "event":
                    rows = data.get("rows")
                    if not isinstance(rows, list) or len(rows) > 64:
                        raise ValueError("Invalid memory request.")
                    stored = mind.write(rows)
                    return {"stored": stored, "refused": mind.refused}
                if op == "recall":
                    private = bool(data.get("private"))  # A turn others hear carries nothing from an order given in private.
                    found = mind.recall(_text(data.get("machine"), 24), _text(data.get("words"), 600), _number(data.get("time")), private,
                                        _text(data.get("order"), 240), data.get("foods"))
                    if data.get("task"):
                        found["resume"] = mind.task(_text(data["task"], 40), private)
                    return found
                raise ValueError("Invalid memory request.")
        except (sqlite3.Error, OSError) as exc:
            self._disable(exc)
            return {"off": self.off}


class Mind:
    """One resident's view. There is no way from here to another resident's private rows."""

    def __init__(self, store, owner):
        self.store, self.owner = store, owner

    # ---------- writing ----------
    def write(self, rows):
        """Takes a batch in. A row the store cannot keep is counted and left out; it never holds the others back."""
        self.refused = 0
        written = set()
        with self.store.session() as db:
            db.execute("begin")
            try:
                for row in rows:
                    kind = row.get("type") if isinstance(row, dict) else None
                    write = {"task": self._task, "skill": self._skill, "teach": self._teach, "social": self._social,
                             "observer": self._observer, "metric": self._metric, "forget": self._forget}.get(kind)
                    seq, at = (row.get("seq"), _number(row.get("at"))) if write else (None, 0)
                    if not write:
                        self.refused += 1
                        continue
                    if isinstance(seq, int) and db.execute("select 1 from applied where owner = ? and seq = ? and at = ?",
                                                           (self.owner, seq, at)).fetchone():
                        continue  # This very row came before: the answer was lost on the way back.
                    db.execute("savepoint one")
                    try:
                        write(db, row)
                        if isinstance(seq, int):
                            db.execute("insert into applied values (?,?,?)", (self.owner, seq, at))
                        db.execute("release one")
                        written.add(kind)
                    except (ValueError, TypeError, sqlite3.IntegrityError):
                        db.execute("rollback to one")
                        db.execute("release one")
                        self.refused += 1
                db.execute("delete from applied where owner = ? and rowid not in "
                           "(select rowid from applied where owner = ? order by rowid desc limit 600)", (self.owner, self.owner))
                self._prune(db, written)
                db.execute("commit")
            except BaseException:
                db.execute("rollback")
                raise
        return len(rows)

    def _task(self, db, row):
        task, status = _text(row.get("id"), 40), row.get("status")
        if not task or status not in ("open", "suspended", "done"):
            raise ValueError("Invalid task record.")
        at = _number(row.get("at"))
        summary = _text(row.get("summary"), 700)
        checkpoint = _json(row.get("checkpoint") if isinstance(row.get("checkpoint"), dict) else {}, 6000)
        results = row.get("results") if isinstance(row.get("results"), list) else []
        results = _json([_text(r, 240) for r in results[-12:]], 4000)
        old = db.execute("select * from task_context where owner = ? and task = ?", (self.owner, task)).fetchone()
        if not old:
            db.execute("insert into task_context (owner, task, machine, kind, title, status, summary, checkpoint, results, opened, at, secret) "
                       "values (?,?,?,?,?,?,?,?,?,?,?,?)",
                       (self.owner, task, _text(row.get("machine"), 24), _text(row.get("kind"), 24), _text(row.get("title"), 160),
                        status, summary, checkpoint, results, at, at, 1 if row.get("secret") else 0))
            return
        db.execute("insert or replace into task_history values (?,?,?,?,?,?,?)",
                   (self.owner, task, old["version"], old["status"], old["summary"], old["checkpoint"], old["at"]))
        db.execute("delete from task_history where owner = ? and task = ? and version <= ?",
                   (self.owner, task, old["version"] - HISTORY))
        old = self._inherited(db, old)
        db.execute("update task_context set status = ?, summary = ?, checkpoint = ?, results = ?, machine = ?, title = ?, "
                   # A task that became private on the way, as one that used the host's files does, stays private.
                   "version = version + 1, at = ?, stale = 0, secret = max(secret, ?) where owner = ? and task = ?",
                   (status, summary or old["summary"], checkpoint if "checkpoint" in row else old["checkpoint"],
                    results if "results" in row else old["results"], _text(row.get("machine"), 24) or old["machine"],
                    _text(row.get("title"), 160) or old["title"], at, 1 if row.get("secret") else 0, self.owner, task))

    def _inherited(self, db, old):
        """What a later row of this task may carry on. Words let go in the meantime stay behind with the earlier version,
        or the later time would bring them back. That version keeps them for a save from before the forgetting."""
        gone = [Archive._terms(r["word"]) for r in db.execute("select word from forgotten where owner = ? and at >= ?", (self.owner, old["at"]))]
        have = _terms(old, "task_context")
        if not any(terms <= have for terms in gone):
            return old
        title = Archive._terms(old["title"])
        return {"summary": "", "checkpoint": "{}", "results": "[]", "machine": old["machine"],
                "title": "" if any(terms <= title for terms in gone) else old["title"]}

    def _skill(self, db, row):
        steps = row.get("steps")
        machine = _text(row.get("machine"), 24)
        if not machine or not isinstance(steps, list) or not 1 <= len(steps) <= 12:
            raise ValueError("Invalid skill record.")
        if machine == "body":
            machine = body_key(_text(row.get("intent"), 240))
            if not machine:
                return  # "Bring it there" worked once, but says nothing about the next time.
        raw = _json(steps, 2400)
        if re.search(r'"host(?:files|read)"|/host/', raw):
            return  # The host's files are opened by him each time. They are no habit to remember.
        at = _number(row.get("at"))
        if row.get("failed") or row.get("ok") is False:
            # A refusal can only count against an existing success, without refreshing it.
            db.execute("update skill_run set failed = failed + 1, failed_at = ? "
                       "where owner = ? and machine = ? and steps = ? and stale = 0 and (uses > 0 or told = 1)",
                       (at, self.owner, machine, raw))
            return
        db.execute("insert into skill_run (owner, machine, intent, steps, result, at, secret) values (?,?,?,?,?,?,?) "
                   "on conflict (owner, machine, steps) do update set uses = uses + 1, at = excluded.at, "
                   "result = excluded.result, intent = excluded.intent, secret = excluded.secret, stale = 0, told = 0, failed = 0, failed_at = null",
                   (self.owner, machine, _text(row.get("intent"), 240), raw, _text(row.get("result"), 240), at, 1 if row.get("secret") else 0))

    def _teach(self, db, row):
        """A named listener heard the complete sequence. Only the speaker's public receipts can ground it."""
        recipient = _owner(row.get("to"))
        if recipient == self.owner or row.get("private") or row.get("secret"):
            raise ValueError("Invalid skill recipient.")
        intent, said = row.get("intent"), row.get("said")
        if not isinstance(intent, str) or not isinstance(said, str) or len(intent) > 240 or len(said) > 1500:
            raise ValueError("Invalid spoken lesson.")
        at = _number(row.get("at"))
        rows = db.execute("select machine, intent, steps, result, at from skill_run where owner = ? "
                          "and intent = ? collate nocase and secret = 0 and stale = 0 and uses > 0 "
                          "and failed = 0 and result != '' and at <= ?", (self.owner, intent, at))
        matches = []
        for source in self._kept([dict(r) for r in rows], "skill_run"):
            steps = json.loads(source["steps"])
            # Simple named actions can be said in ordinary words. The full JSON form also
            # preserves counts, waits, or nested options in more involved instructions.
            phrases = [_spoken_step(step) for step in steps]
            if (all(phrases) and ", then ".join(phrases).casefold() == said.casefold()
                    or source["steps"] == said):
                matches.append(source)
        if len(matches) != 1:
            raise ValueError("No matching public success.")
        source = matches[0]
        listener = self.store.mind(recipient)
        # What the listener let go comes back only by being told again, and then untried.
        mine = db.execute("select * from skill_run where owner = ? and machine = ? and steps = ?",
                          (recipient, source["machine"], source["steps"])).fetchone()
        again = bool(mine) and not listener._kept([dict(mine)], "skill_run")
        db.execute("insert into skill_run (owner, machine, intent, steps, result, at, uses, told) values (?,?,?,?,'',?,0,1) "
                   "on conflict (owner, machine, steps) do update set intent = excluded.intent, at = excluded.at, "
                   "result = '', uses = 0, told = 1, failed = 0, failed_at = null, secret = 0, stale = 0 where stale = 1 or ?",
                   (recipient, source["machine"], source["intent"], source["steps"], at, again))
        listener._prune(db, {"skill"})

    def _social(self, db, row):
        ident, kind = _text(row.get("id"), 48), row.get("kind")
        status = row.get("status", "open")
        if not ident or status not in ("open", "kept", "broken", "dropped", "noted"):
            raise ValueError("Invalid social record.")
        at = _number(row.get("at"))
        old = db.execute("select kind, made_by, made_to, private, stale from social where id = ?", (ident,)).fetchone()
        if old and old["stale"] and kind:
            # An older save was loaded and this number is given out again: the new record takes its place.
            db.execute("delete from social_seen where id = ?", (ident,))
            db.execute("delete from social where id = ?", (ident,))
            old = None
        if not old and not kind:
            return  # A close for a record the store never had: nothing to close.
        if old:
            # Only somebody who takes part may close it, and nobody can widen who sees it.
            if not db.execute("select 1 from social_seen where id = ? and owner = ?", (ident, self.owner)).fetchone():
                raise ValueError("That record belongs to somebody else.")
            db.execute("update social set status = ?, closed = ?, version = version + 1, stale = 0 where id = ?",
                       (status, at if status != "open" else None, ident))
            # How far a project is changes with the work. Only its maker writes that.
            if kind == old["kind"] == "project" and old["made_by"] == self.owner and _text(row.get("text"), 300):
                db.execute("update social set text = ? where id = ?", (_text(row["text"], 300), ident))
            return
        if kind not in ("promise", "project", "conversation", "lesson"):
            raise ValueError("Invalid social record.")
        private = 1 if row.get("private") else 0
        to = row.get("to") or ""
        seen = {self.owner}
        if not private:
            if to:
                seen.add(_owner(to))
            for other in row.get("present") or []:
                seen.add(_owner(other))
        due = row.get("due")
        db.execute("insert into social (id, kind, text, made_by, made_to, private, status, source, due, at) values (?,?,?,?,?,?,?,?,?,?)",
                   (ident, kind, _text(row.get("text"), 300), self.owner, "" if private else to, private, status,
                    _text(row.get("source"), 120), _number(due) if isinstance(due, (int, float)) else None, at))
        db.executemany("insert into social_seen values (?, ?)", [(ident, owner) for owner in sorted(seen)])

    def _observer(self, db, row):
        cause = _text(row.get("cause"), 40)
        if not cause:
            raise ValueError("Invalid observer record.")
        db.execute("insert into observer_event (owner, cause, evidence, advice, outcome, at) values (?,?,?,?,?,?)",
                   (self.owner, cause, _json(row.get("evidence") if isinstance(row.get("evidence"), dict) else {}, 3000),
                    _text(row.get("advice"), 300), _text(row.get("outcome"), 80), _number(row.get("at"))))
        db.execute("delete from observer_event where owner = ? and id not in "
                   "(select id from observer_event where owner = ? order by id desc limit ?)", (self.owner, self.owner, EVENTS))

    def _forget(self, db, row):
        """Hides matching rows from this resident by the archive's rule: every word must occur, and later rows count again.
        Nothing is erased: somebody who took part still recalls a shared row, and it can still be closed for them."""
        word = _text(row.get("word"), 120)
        if Archive._terms(word):
            db.execute("insert or replace into forgotten values (?,?,?)", (self.owner, word, _number(row.get("at"))))

    def _metric(self, db, row):
        whole = lambda key: max(0, int(_number(row.get(key))))
        db.execute("insert into metric (owner, kind, calls, chars, prompt_tokens, output_tokens, model_ms, at) values (?,?,?,?,?,?,?,?)",
                   (self.owner, _text(row.get("kind"), 24), whole("calls"), whole("chars"), whole("promptTokens"),
                    whole("outputTokens"), _number(row.get("modelMs")), _number(row.get("at"))))

    # ---------- limits ----------
    def _prune(self, db, written):
        """Brings the tables this batch wrote to back to their limits, in the same transaction. Only this resident's rows count and go.
        Rows of a later save are counted apart (HIDDEN), so they never push out a row that is true in this one."""
        me = self.owner
        if "task" in written:
            for stale, keep in ((0, TASKS_DONE), (1, HIDDEN)):
                for row in db.execute("select task from task_context where owner = ? and status = 'done' and stale = ? "
                                      "order by at desc, rowid desc limit -1 offset ?", (me, stale, keep)).fetchall():
                    db.execute("delete from task_history where owner = ? and task = ?", (me, row["task"]))
                    db.execute("delete from task_context where owner = ? and task = ?", (me, row["task"]))
        if "skill" in written:
            db.execute("delete from skill_run where id in (select id from skill_run where owner = ? and stale = 1 "
                       "order by at desc, id desc limit -1 offset ?)", (me, HIDDEN))
            over = db.execute("select count(*) from skill_run where owner = ? and stale = 0", (me,)).fetchone()[0] - SKILLS
            if over > 0:
                db.execute("delete from skill_run where id in (select id from (select id, uses, at from skill_run where owner = ? and stale = 0 "
                           "order by at desc, id desc limit -1 offset ?) order by uses, at, id limit ?)", (me, SKILLS_NEW, over))
        if "social" in written:
            for stale, keep in ((0, SOCIAL_OPEN), (1, HIDDEN)):
                for row in db.execute("select s.id from social s join social_seen n on n.id = s.id where n.owner = ? and s.status != 'open' "
                                      "and s.stale = ? order by s.at desc, s.rowid desc limit -1 offset ?", (me, stale, keep)).fetchall():
                    # A shared row goes from this resident's memory, and from the file once nobody has it any more.
                    db.execute("delete from social_seen where id = ? and owner = ?", (row["id"], me))
                    db.execute("delete from social where id = ? and not exists (select 1 from social_seen where id = ?)", (row["id"], row["id"]))
        if "metric" in written:
            old = ("from metric where owner = ? and id <= (select id from metric where owner = ? order by id desc limit 1 offset ?)",
                   (me, me, METRICS))
            for row in db.execute("select kind, min(id) id, count(*) n, sum(calls) calls, sum(chars) chars, sum(prompt_tokens) prompts, "
                                  f"sum(output_tokens) outputs, sum(model_ms) ms, max(at) at {old[0]} group by kind having n > 1", old[1]).fetchall():
                db.execute(f"delete {old[0]} and kind = ? and id != ?", (*old[1], row["kind"], row["id"]))
                db.execute("update metric set calls = ?, chars = ?, prompt_tokens = ?, output_tokens = ?, model_ms = ?, at = ? where id = ?",
                           (row["calls"], row["chars"], row["prompts"], row["outputs"], row["ms"], row["at"], row["id"]))
        if "forget" in written:
            self._prune_forgotten(db)

    def _prune_forgotten(self, db):
        """The oldest words above the limit go, but only those that hide nothing. Rows of a later save and earlier
        versions of a task count as well: loading another save can bring them back."""
        gone = db.execute("select rowid, word, at from forgotten where owner = ? order by at, rowid", (self.owner,)).fetchall()
        over = len(gone) - FORGOTTEN
        if over <= 0:
            return
        kept = []
        for table, sql in (("task_context", "select title, summary, results, at from task_context where owner = ?"),
                           ("task_context", "select c.title, h.summary, c.results, h.at from task_history h "
                                            "join task_context c on c.owner = h.owner and c.task = h.task where h.owner = ?"),
                           ("skill_run", "select machine, intent, steps, result, at from skill_run where owner = ?"),
                           ("social", "select s.text, s.at from social s join social_seen n on n.id = s.id where n.owner = ?"),
                           ("observer_event", "select evidence, advice, at from observer_event where owner = ?")):
            kept += [(row["at"], _terms(row, table)) for row in db.execute(sql, (self.owner,))]
        for word in gone:
            terms = Archive._terms(word["word"])
            if not any(at <= word["at"] and terms <= have for at, have in kept):
                db.execute("delete from forgotten where rowid = ?", (word["rowid"],))
                over -= 1
                if over == 0:
                    return

    # ---------- reading ----------
    def _rows(self, sql, *values):
        with self.store.session() as db:
            return [dict(row) for row in db.execute(sql, values)]

    def _kept(self, rows, table):
        """Without the rows this resident was told to forget."""
        gone = [(r["at"], Archive._terms(r["word"])) for r in self._rows("select word, at from forgotten where owner = ?", self.owner)]
        if not gone:
            return rows

        def hidden(row):
            have = _terms(row, table)
            return any(row["at"] <= at and terms <= have for at, terms in gone)
        return [row for row in rows if not hidden(row)]

    def task(self, task, private=True):
        found = self._kept(self._rows("select * from task_context where owner = ? and task = ? and stale = 0", self.owner, str(task)),
                           "task_context")
        return self._shape(found[0]) if found and (private or not found[0]["secret"]) else None

    def tasks(self, status=None, private=True):
        rows = self._kept(self._rows("select * from task_context where owner = ? and stale = 0 and status != 'done' order by at desc", self.owner),
                          "task_context")[:12]
        return [self._shape(r) for r in rows if (not status or r["status"] == status) and (private or not r["secret"])]

    @staticmethod
    def _shape(row):
        return {"id": row["task"], "machine": row["machine"], "kind": row["kind"], "title": row["title"], "status": row["status"],
                "summary": row["summary"], "checkpoint": json.loads(row["checkpoint"]), "results": json.loads(row["results"]),
                "version": row["version"], "at": row["at"]}

    def skills(self, machine, text="", now=0.0, limit=1, private=True, target=None):
        """Recent failures rank last until a success or twenty minutes of world time pass.
        Within each group, shared intent words and up to five successes count, weighted by recency
        and by failures once they outnumber the successes."""
        requested = _object_order(text) if target else None
        keys = [machine]
        if requested:
            keys.extend(body_key(f"{requested[0]} {colour} {requested[2]}") for colour in _COLOURS if colour != requested[1])
        scope = "machine in (" + ",".join("?" for _ in keys) + ")"
        rows = self._rows("select machine, intent, steps, result, uses, failed, at, "
                          "case when failed_at > ? then failed else 0 end as recent from skill_run "
                          f"where owner = ? and {scope} and stale = 0 and (uses > 0 or told = 1)" + ("" if private else " and secret = 0"),
                          now - HALF_LIFE, self.owner, *keys)
        rows = self._kept(rows, "skill_run")
        if requested:
            exact = [r for r in rows if r["machine"] == machine]
            if not exact:
                best = sorted((r for r in rows if r["uses"] and not r["recent"]), key=lambda r: (_skill_rank(r, words(text), now), r["at"]), reverse=True)
                for row in best:
                    adapted = _adapt_steps(row, requested, target)
                    if adapted and self._kept([{**row, "intent": text, "steps": json.dumps(adapted)}], "skill_run"):
                        return [{"machine": "body", "intent": row["intent"], "steps": adapted, "result": "", "uses": 0}]
                return []
            rows = exact
        want = words(text)
        ranked = sorted(rows, key=lambda r: (r["recent"], not r["uses"], -_skill_rank(r, want, now), -r["at"]))
        if ranked and ranked[0]["recent"]:
            return []  # Every choice just failed. Do not recommend retrying it immediately.
        return [{"machine": r["machine"].split(":")[0], "intent": r["intent"], "steps": json.loads(r["steps"]), "result": r["result"], "uses": r["uses"],
                 **({"told": True} if not r["uses"] else {})}
                for r in ranked[:limit]]

    def social(self, text="", now=0.0, limit=3, own=True):
        """Rank = relevance × recency. Relevance is shared words, plus 1.5 while a promise or project is still open.
        Recency is the same half-life as for skills. A settled row with no shared word is left out.
        own=False leaves out the resident's own open projects: the engine brings those itself, with their progress."""
        rows = self._rows("select s.* from social s join social_seen n on n.id = s.id where n.owner = ? and s.stale = 0 "
                          "order by s.at desc", self.owner)
        rows = self._kept(rows, "social")[:120]
        if not own:
            rows = [r for r in rows if not (r["kind"] == "project" and r["status"] == "open"
                                            and r["source"] == "own project" and r["made_by"] == self.owner)]
        want = words(text)

        def score(r):
            return _social_rank(r, want, now)
        ranked = [r for r in sorted(rows, key=lambda r: (-score(r), -r["at"])) if score(r) > 0]
        return [{"id": r["id"], "kind": r["kind"], "text": r["text"], "by": r["made_by"], "to": r["made_to"],
                 "mine": r["made_by"] == self.owner, "status": r["status"], "at": r["at"], "private": bool(r["private"])}
                for r in ranked[:limit]]

    def events(self, limit=20):
        rows = self._rows("select cause, evidence, advice, outcome, at from observer_event where owner = ? and stale = 0 "
                          "order by id desc", self.owner)
        return [{**r, "evidence": json.loads(r["evidence"])} for r in self._kept(rows, "observer_event")[:limit]]

    def metrics(self):
        return self._rows("select kind, sum(calls) calls, sum(chars) chars, sum(prompt_tokens) promptTokens, "
                          "sum(output_tokens) outputTokens, sum(model_ms) modelMs from metric where owner = ? group by kind", self.owner)

    def recall(self, machine="", text="", now=0.0, private=True, order="", foods=None):
        """What one turn may carry. Small on purpose: the store is never poured into a prompt."""
        suspended = self.tasks("suspended", private)
        key = body_key(order)  # The very same order comes before something similar at a machine.
        requested = _object_order(order)
        target = None
        if requested and isinstance(foods, list):
            label = " ".join(requested[1:])
            matches = [name for name in foods if isinstance(name, str) and name.casefold() == label]
            if len(matches) == 1:
                target = matches[0]
        body = self.skills(key, order, now, private=private, target=target) if key else []
        return {"tasks": [{k: t[k] for k in ("id", "machine", "title", "summary", "version", "at")} for t in suspended[:3]],
                "skills": body + (self.skills(machine, text, now, private=private) if machine else []),
                "social": self.social(text, now, own=False)}


def _fresh(now, at):
    """Half as strong after twenty minutes of world time, never nothing."""
    return 1 / (1 + max(0.0, now - at) / HALF_LIFE)


def _skill_rank(row, want, now):
    """Relevance times recency: more shared words and more successes win, then the more recent row.
    Failures since the last success weigh only once they outnumber the successes."""
    relevance = len(want & words(row["intent"])) + min(row["uses"], 5) * .2
    reliable = (row["uses"] + 1) / (row["failed"] + 1) if row["failed"] > row["uses"] else 1
    return relevance * _fresh(now, row["at"]) * reliable


def _social_rank(row, want, now):
    """Relevance times recency: shared words, and a bonus while a promise or project is still open."""
    shared = len(want & words(row["text"]))
    waiting = row["status"] == "open" and row["kind"] in ("promise", "project")
    return (shared + (1.5 if waiting else 0)) * _fresh(now, row["at"])
