"""How machines are worked, looked up in SQL so that nobody has to find it out again.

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


def mentioned(text):
    """Machines named in an order. print( is Python and says nothing about the printer."""
    text = str(text or "").lower()
    return {row["machine"] for row in rows("select word, machine from alias")
            if re.search(r"(?<!\w)" + re.escape(row["word"]) + r"(?!\w|\s*\()", text)}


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


def manual(machine):
    """Everything, for wait "help NAME"."""
    head = rows("select purpose, basics from machine where id = ?", machine)
    if not head:
        return ""
    lines = [head[0]["purpose"], head[0]["basics"], "The step operate walks there first. Its operations:"]
    for row in _operations(machine):
        lines.append(f"{row['op']}: {row['does']} {row['example']}")
    return "\n".join(lines)


def guide(c, small=False):
    """Short instructions for the machine somebody stands at or was asked to use. Otherwise nothing."""
    if c.get("riding"):
        return ""
    asked = mentioned(" ".join(str(c.get(key) or "") for key in ("text", "task", "instruction")))
    result = (c.get("done") or [""])[-1] or c.get("feedback")
    out = []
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
        if station.get("near") and station.get("state"):
            lines.append("Now: " + str(station["state"])[:200 if small else 500])
        if fix := remedy(machine, result):
            lines.append("After that refusal: " + fix)
        out.append("\n".join(lines))
    return "\n".join(out)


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
    return {name: rows(f"select * from {name}") for name in ("machine", "operation", "uses", "argument", "fault")}
