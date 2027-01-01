"""How machines and other things are used, looked up in SQL so that nobody has to find it out again.

knowledge.sql is the source and is loaded into a read-only SQLite database in memory at first use.
It holds instructions, never the state of the world: that stays in the save, and the engine still
decides whether an operation succeeds."""
import json
import re
import sqlite3
import threading
from functools import lru_cache
from pathlib import Path

SOURCE = Path(__file__).with_name("knowledge.sql")
MACHINE, TOTAL = (850, 520), 1400  # characters of guide: one subject with a roomy and a small model, all together
IDLE = set("a an and are at can do for from how i in into is it me my of on or please some that the this to use what with you your".split())
_lock = threading.Lock()


@lru_cache(None)
def _open():
    db = sqlite3.connect(":memory:", check_same_thread=False)
    db.row_factory = sqlite3.Row
    db.execute("pragma foreign_keys = on")
    db.executescript(SOURCE.read_text(encoding="utf-8"))
    db.execute("pragma query_only = on")
    return db


def rows(sql, *values):
    """Decisions of several residents are prepared in parallel threads, so one reads at a time."""
    with _lock:
        return [dict(row) for row in _open().execute(sql, values)]


def find(name):
    """The machine with this name, or an empty string. A word for its work is not its name."""
    word = re.sub(r"^(?:thing:)?(?:place:)?(?:the )?", "", str(name or "").strip().lower())
    found = rows("select machine from alias where word = ? and names = 1", word)
    return found[0]["machine"] if found else ""


def place(name):
    found = rows("select place from machine where id = ?", find(name))
    return found[0]["place"] if found else ""


def here(c):
    """Machines the engine reports for this turn, by id."""
    known = {row["id"] for row in rows("select id from machine")}
    return {s["id"]: s for s in c.get("stations") or [] if s.get("id") in known}


def mentioned(text, names=0):
    """Machines and topics in an order, with names=1 only those called by name. print( is Python and says nothing about the printer."""
    text = str(text or "").lower()
    return {row["machine"] for row in rows("select word, machine from alias where names >= ?", names)
            if re.search(r"(?<!\w)" + re.escape(row["word"]) + r"(?!\w|\s*\()", text)}


def lookup(text, here=(), limit=3):
    """The machines and topics that fit these words, best first. A name counts most, then a word for its work,
    then words in the instructions. What is in here, by id, wins between equals."""
    text = str(text or "")
    score = {id: 1 for id in mentioned(text)} | {id: 2 for id in mentioned(text, 1)}
    words = [w for w in re.findall(r"\w+(?!\w|\s*\()", text.lower()) if w not in IDLE and len(w) > 1][:40]
    if words:
        for row in rows("select id, -bm25(search) as fits from search where search match ?", " OR ".join(f'"{w}"' for w in words)):
            if row["fits"] > .01:  # Less than that is a word that stands everywhere.
                score[row["id"]] = score.get(row["id"], 0) + row["fits"] / (1 + row["fits"])
    known = {row["id"]: row for row in rows("select id, 'machine' as kind, purpose from machine union all select id, kind, purpose from topic")}
    found = [{**known[id], "score": round(n + (.5 if id in here else 0), 3)} for id, n in score.items()]
    return sorted(found, key=lambda row: (-row["score"], row["id"]))[:max(0, limit)]


def prerequisites(id):
    return rows("select needs, get from prerequisite where subject = ? order by position", id)


def procedure(id):
    return rows("select step, feedback from procedure where subject = ? order by position", id)


def first_step(id, c, order=""):
    """The step that comes first where the resident is now. None when the topic is not told there, and "" when it
    makes no difference between places."""
    places = {row["place"]: row["step"] for row in rows(
        "select place, step from scene join procedure using (subject, position) where subject = ?", id)}
    if not places:
        return ""
    if "controls" in places:
        return places["controls"] if c.get("controls") else None
    rides = c.get("rides") or []
    step = places.get("aboard") if c.get("riding") else (places.get("parked") if rides else None) or places.get("foot")
    if step and rides and json.loads(step)["do"] in ("ride", "passenger"):  # The vehicle that is here, and the one asked for if several are.
        what = next((r for r in rides if str(r).lower() in str(order).lower()), rides[0])
        step = json.dumps({**json.loads(step), "what": what}, ensure_ascii=False, separators=(",", ":"))
    return step


def _operations(machine):
    return rows("select op, does, example from operation where machine = ? order by position", machine)


def _arguments(machine, op):
    return rows("""select a.*, u.required from uses u join argument a on a.machine = u.machine and a.name = u.argument
                   where u.machine = ? and u.op = ? order by a.rowid""", machine, op)


def remedy(machine, result):
    """The next move after the engine's own refusal. Only the latest result counts."""
    if "Cannot " not in str(result or "") and "I need " not in str(result or ""):
        return ""
    found = rows("select remedy from fault where machine = ? and instr(lower(?), lower(says)) > 0 "
                 "order by length(says) desc limit 1", machine, str(result))
    return found[0]["remedy"] if found else ""


def after(id, result):
    """One next move for a topic after its refusal: the remedy, else what was missing, else the step left out."""
    if not re.search(r"did not work( out)?\.|Workshop error: ", str(result or "")):
        return ""
    found = rows("""select move from (
                      select 1 as rank, says, remedy as move from fault where machine = ?1
                      union all select 2, says, get from prerequisite where subject = ?1
                      union all select 3, says, step from procedure where subject = ?1)
                    where instr(lower(?2), lower(says)) > 0 order by rank, length(says) desc limit 1""", id, str(result))
    return found[0]["move"] if found else ""


def manual(machine):
    """Everything, for wait "help NAME"."""
    if topic := rows("select purpose, basics from topic where id = ?", machine):
        return "\n".join([topic[0]["purpose"], topic[0]["basics"]]
                         + [f"Needed: {row['needs']} {row['get']}" for row in prerequisites(machine)]
                         + ["Step by step, with what you read when it worked:"]
                         + [f"{row['step']} → {row['feedback'].strip()}" for row in procedure(machine)])
    head = rows("select purpose, basics from machine where id = ?", machine)
    if not head:
        return ""
    lines = [head[0]["purpose"], head[0]["basics"], "The step operate walks there first. Its operations:"]
    for row in _operations(machine):
        lines.append(f"{row['op']}: {row['does']} {row['example']}")
    return "\n".join(lines)


def _linux_remedy(receipt):
    """A failed step or command can suggest a catalogue fix. The receipt stays private."""
    last = re.split(r"(?m)^(?=Step \d+ failed\. |Terminal exit code |Command still running\.)", receipt)[-1]
    if not re.match(r"Step \d+ failed\. |Terminal exit code [1-9]", last):
        return ""
    fixes = rows("""select remedy from fault join topic on topic.id = fault.machine
                    where json_extract(example, '$.do') = 'linux' and instr(lower(?), lower(says)) > 0
                    order by length(says) desc limit 1""", last)
    return fixes[0]["remedy"] if fixes else ""


# A failed press is not always a refusal: silence, a break, a missed reach and a failed retry are results too.
# The remedy itself says "Accept the refusal" where somebody did refuse.
HEADING = {"pressing": "After that result: "}


def _topics(c, order, result, small):
    """A topic called by name, its open editor while that is empty, or one line after its refusal."""
    named, out = mentioned(order, 1), []
    help_key = str(c.get("help") or "")
    manual_id = find(help_key) if help_key else ""
    linux = c.get("linux") or {}
    if linux.get("input") == "linux" and (fix := _linux_remedy(str(linux.get("text") or ""))):
        return ["After that refusal: " + fix]
    for topic in rows("select *, json_extract(example, '$.do') as action from topic order by rowid"):
        id = topic["id"]
        # A reach or stock refusal outside Linux can also be ordinary workshop or printer work.
        if topic["action"] == "linux" and id not in named:
            continue
        editor = c.get(id) if isinstance(c.get(id), dict) else None  # The engine sends an open editor under its name.
        if editor is not None and (c.get("app") or id) != id:
            continue
        if fix := after(id, result):
            return [HEADING.get(id, "After that refusal: ") + fix]
        if help_key.startswith(id) or manual_id == id:
            continue
        if editor is not None:
            if editor.get("kind"):
                continue
        elif id not in named:
            continue
        start = first_step(id, c, order)
        if start is None:
            continue
        at_desk = linux and topic["action"] == "linux"
        offered = not topic["activity"] or topic["activity"] in c.get("available", [topic["activity"]])
        if editor is None and not at_desk and (c.get("app") or not offered):
            continue
        first = prerequisites(id)[:1] if editor is None and not at_desk else []
        out.append("\n".join(filter(None, [f"About the {id}: " + topic["purpose"], "" if small else topic["basics"],
                                           "Example " + (first[0]["get"] if first else start or topic["example"])])))
    return out


def guide(c, small=False):
    """Short instructions for what somebody stands at or was asked to use. Otherwise nothing."""
    if c.get("riding"):  # Aboard only the way out of a refusal by a step that is taken there.
        result = (c.get("done") or [""])[-1] or c.get("feedback")
        moves = (after(row["subject"], result) for row in rows("select subject from scene where place = 'aboard' order by rowid"))
        return next(("After that refusal: " + move for move in moves if move), "")
    order = " ".join(str(c.get(key) or "") for key in ("text", "task", "instruction"))
    asked = mentioned(order)
    result = (c.get("done") or [""])[-1] or c.get("feedback")
    out, told = [], False  # told: a machine's remedy is in this turn, so no topic adds a second advice.
    for machine, station in here(c).items():
        if not station.get("near") and machine not in asked:
            continue
        if find(c.get("help")) == machine:
            continue  # The whole manual is in this turn already.
        info = rows("select purpose, basics from machine where id = ?", machine)[0]
        operations = _operations(machine)
        lines = [f"How to use the {machine}: " + info["purpose"]]
        if not small:
            lines.append(info["basics"])
        lines.append(f"Example {operations[0]['example']} then later op {operations[1]['op']}. Operations: "
                     + ", ".join(row["op"] for row in operations) + f'. Fields: wait "help {machine}".')
        fix = remedy(machine, result)
        if fix:
            lines.append("After that refusal: " + fix)
            told = True
        if station.get("near") and station.get("state"):
            room = MACHINE[small] - len("\n".join(lines)) - len("\nNow: ")
            lines.insert(-1 if fix else len(lines), "Now: " + str(station["state"])[:max(0, min(room, 200 if small else 500))])
        out.append("\n".join(lines))
    if not told:
        out += _topics(c, order, result, small)
    kept = ""
    for text in out:  # A whole block or none, half an instruction misleads.
        if len(text) <= MACHINE[small] and len(kept) + len(text) < TOTAL:
            kept += "\n" * bool(kept) + text
    return kept


def step(c):
    """The fields of the step operate for the machines of this turn, or None."""
    machines = list(here(c))
    if not machines:
        return None
    marks = ",".join("?" * len(machines))
    names = [r["op"] for r in rows(f"select op from operation where machine in ({marks}) group by op order by min(position)", *machines)]
    fields = {"do": {"type": "string", "enum": ["operate"]}, "what": {"type": "string", "enum": machines},
              "op": {"type": "string", "enum": names}}
    for a in rows(f"select * from argument where machine in ({marks}) order by rowid", *machines):
        if a["type"] == "choice":
            new = {"type": "string", "enum": json.loads(a["choices"])}
        elif a["type"] == "text":
            new = {"type": "string", "minLength": int(a["low"]), "maxLength": int(a["high"])}
        else:
            cast = int if a["type"] == "integer" else float
            new = {"type": a["type"], "minimum": cast(a["low"]), "maximum": cast(a["high"])}
        old = fields.get(a["name"])
        if old and "enum" in old and "enum" in new:
            new["enum"] = list(dict.fromkeys(old["enum"] + new["enum"]))
        elif old and "minimum" in old and "minimum" in new:
            new.update(minimum=min(old["minimum"], new["minimum"]), maximum=max(old["maximum"], new["maximum"]))
        fields[a["name"]] = new
    return {"type": "object", "properties": fields, "required": ["do", "what", "op"], "additionalProperties": False}


def check(value):
    """Refuse a wrong combination before anybody walks, and show the right form."""
    machine, op = value.get("what"), value.get("op")
    known = {row["op"]: row for row in _operations(machine)}
    if op not in known:
        raise ValueError(f"The {machine} has no operation {op}. Use " + ", ".join(known) + ".")
    takes = {a["name"]: a for a in _arguments(machine, op)}
    given = value.keys() - {"do", "what", "op"}
    form = " Example: " + known[op]["example"]
    if missing := [k for k, a in takes.items() if a["required"] and value.get(k) in (None, "")]:
        raise ValueError(f"{op} needs " + ", ".join(missing) + "." + form)
    if extra := sorted(given - takes.keys()):
        raise ValueError(f"{op} does not take " + ", ".join(extra) + ". It takes " + (", ".join(takes) or "no fields") + "." + form)
    for key in given:
        a, v = takes[key], value[key]
        if a["type"] == "choice" and v not in json.loads(a["choices"]):
            raise ValueError(f"{key} must be one of " + ", ".join(json.loads(a["choices"])) + ".")
        if a["type"] == "text" and not a["low"] <= len(str(v).strip()) <= a["high"]:
            raise ValueError(f"{key} needs {a['low']:g} to {a['high']:g} characters.")
        if a["type"] in ("integer", "number") and not a["low"] <= v <= a["high"]:
            raise ValueError(f"{key} must be {a['low']:g} to {a['high']:g}.")
    return value


def dump():
    """For the test that holds these rows against the engine."""
    return {name: rows(f"select * from {name}") for name in
            ("machine", "topic", "alias", "operation", "uses", "argument", "fault", "prerequisite", "procedure", "scene")}
