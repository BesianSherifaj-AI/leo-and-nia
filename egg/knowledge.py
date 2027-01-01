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
LINE = 180  # one machine nearby in a talk turn during other work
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


def lookup(text, here=(), limit=3, tools=False):
    """The machines and topics that fit these words, best first. A name counts most, then a word for its work,
    then words in the instructions. What is in here, by id, wins between equals. A topic about tools that must lie
    nearby counts only with tools=True, so that it takes no other row's place in a turn without them."""
    text = str(text or "")
    score = {id: 1 for id in mentioned(text)} | {id: 2 for id in mentioned(text, 1)}
    words = [w for w in re.findall(r"\w+(?!\w|\s*\()", text.lower()) if w not in IDLE and len(w) > 1][:40]
    if words:
        for row in rows("select id, -bm25(search) as fits from search where search match ?", " OR ".join(f'"{w}"' for w in words)):
            if row["fits"] > .01:  # Less than that is a word that stands everywhere.
                score[row["id"]] = score.get(row["id"], 0) + row["fits"] / (1 + row["fits"])
    known = {row["id"]: row for row in rows("select id, 'machine' as kind, purpose from machine union all select id, kind, purpose from topic")}
    found = [{**known[id], "score": round(n + (.5 if id in here else 0), 3)} for id, n in score.items()]
    if not tools:
        found = [row for row in found if not needs_tools(row["id"])]
    return sorted(found, key=lambda row: (-row["score"], row["id"]))[:max(0, limit)]


def needs_tools(id):
    """Whether this topic is about tools, told only where the turn has them."""
    return bool(rows("select 1 from scene where subject = ? and place = 'tools'", id))


def prerequisites(id):
    return rows("select needs, get from prerequisite where subject = ? order by position", id)


def procedure(id):
    return rows("select step, feedback from procedure where subject = ? order by position", id)


CARS = ("electric", "offroad", "pickup", "sports", "van")
KINDS = CARS + ("kart", "bicycle", "scooter", "boat", "tractor")


def _said(**step):
    return json.dumps(step, ensure_ascii=False, separators=(",", ":"))


def _boarding(id, c, order):
    """The step into a free seat of the vehicle that is meant, else of the nearest. None when none could serve."""
    found = c.get("vehicles") or [{"name": name} for name in c.get("rides") or []]
    if id == "passenger":
        found = [v for v in found if v.get("seats", 2) > 1]
    text = str(order).lower()
    named = [v for v in found if str(v["name"]).lower() in text]
    kinds = {kind for kind in KINDS if re.search(rf"\b{kind}\b", text)} | set(CARS if re.search(r"\bcar\b", text) else ())
    meant = named or [v for v in found if v.get("kind") in kinds] or found
    for v in meant:
        if id != "passenger" and not v.get("driver"):
            return _said(do="ride", what=v["name"])
        if v.get("seats", 2) > 1 and not v.get("passenger"):
            return _said(do="passenger", what=v["name"])
    return _said(do="go", to=meant[0]["name"]) if meant else None  # Every seat is taken.


def _input(c, order):
    """The step for a machine input that is listed now, the one the order names if several are."""
    values = {"joystick": {"x": 0, "y": 1}, "remote": {"x": 0, "y": 1}, **dict.fromkeys(("button", "slider", "lever", "switch", "dimmer"), 1)}
    found = [p for p in c.get("controls") or [] if p.get("kind") in values]
    text = str(order).lower()
    found.sort(key=lambda p: p["kind"] not in text)
    return _said(do="control", thing=found[0]["thing"], part=found[0]["part"], value=values[found[0]["kind"]]) if found else None


def _bench(c, order):
    """The next step with the bench pieces that are here now, by their real names. None when nothing fits together."""
    bench = c.get("bench") or {}

    def first(key, kind):
        return next((row["name"] for row in bench.get(key) or [] if row.get("kind") == kind and not row.get("full")), "")

    block = next((row["name"] for row in bench.get("blocks") or [] if row.get("clamped")), "")
    pairs = [("nail", "hammer"), ("screw", "driver")]
    if re.search(r"screw|schraub|vidë", str(order).lower()):
        pairs.reverse()
    for piece, tool in pairs:
        if (at := first("seated", piece)) and (what := first("tools", tool)):
            return _said(do="use", what=what, at=at)
        if block and (what := first("tools", piece)):
            return _said(do="use", what=what, at=block)
    return None


# Only these words speak of it. "console", "power", "light" or "play" alone mean other things here.
GAME_CONSOLE = re.compile(r"\b(?:game|gaming|video ?game) console\b|\bspiel(?:e)?konsole\b|\bkonsol(?:ë|a|ën|ës) e? ?lojërave\b", re.I)
WIRE, SWITCH, VIDEO, BEACON = "wire the game console", "switch on the game console", "select game console video", "light a game console beacon"


def _console_help(intent):
    return [{**json.loads(row.pop("fields")), **row} for row in
            rows("select instruction, device_role, cable_role, fields from console_help where intent = ? order by position", intent)]


def _console_wire(c, game):
    """(instruction, step) for the next lead. Both ends of a lead and the two power leads can change places,
    and a connection that is right stays. None when every lead is in or somebody else has what is missing."""
    ids = {d["role"]: d["id"] for d in game["devices"]}
    help_rows, leads = _console_help(WIRE), game["leads"]
    at = lambda lead: {end["deviceId"] for end in lead["ends"] if end}
    for pair in zip(help_rows[::2], help_rows[1::2]):
        ends = {ids[row["device_role"]] for row in pair}
        if any(at(lead) == ends for lead in leads):
            continue
        fits = [lead for lead in leads if not all(lead["ends"]) and at(lead) <= ends and not lead.get("by") and not lead.get("gone")
                and any(fit["deviceId"] in ends for fit in lead["fits"])]
        if not fits:
            continue
        lead = max(fits, key=lambda row: (bool(row.get("hand")), bool(at(row)), row["role"] == pair[0]["cable_role"]))
        if not lead.get("hand"):
            if c.get("full"):
                return "Free a hand first.", _said(do="drop")
            return f"Take the lead {lead['name']}.", _said(do="take", what=lead["name"])
        row = next(row for row in pair if ids[row["device_role"]] not in at(lead))
        ident = ids[row["device_role"]]
        ports = [fit["port"] for fit in lead["fits"] if fit["deviceId"] == ident]
        if not ports:
            continue
        port = row["port"] if row["port"] in ports else ports[0]
        end = row["end"] if not lead["ends"][row["end"]] else 1 - row["end"]
        same = (row["cable_role"], row["end"], row["port"]) == (lead["role"], end, port)
        return (row["instruction"] if same else f"Plug the loose end into {row['device_role']} {port}.",
                _said(do="console", rig=game["rig"], op="plug", cableId=lead["id"], end=end, deviceId=ident, port=port))
    return None


def _console(c, order):
    """The next missing step of the game console that is here, when the order speaks of it. Otherwise nothing."""
    game = c.get("console")
    if not game or c.get("app") or c.get("linux") or not GAME_CONSOLE.search(order):
        return ""
    device = {d["role"]: d for d in game["devices"]}

    def contact(row):
        fields = {k: v for k, v in row.items() if k not in ("instruction", "device_role", "cable_role")}
        return row["instruction"], _said(do="console", rig=game["rig"], op=fields.pop("op"), deviceId=device[row["device_role"]]["id"], **fields)

    def connected(a, b):
        return any({end["deviceId"] for end in lead["ends"] if end} == {device[a]["id"], device[b]["id"]} for lead in game["leads"])

    move = _console_wire(c, game)
    if not move:
        if not all(connected(*pair) for pair in (("supply", "console"), ("supply", "tv"), ("controller", "console"), ("console", "tv"))):
            return ""  # Somebody else has the lead that is missing.
        off = [row for row in _console_help(SWITCH) if not device[row["device_role"]]["on"]]
        press, release = _console_help(BEACON)
        if off:
            move = contact(off[0])
        elif game.get("input") != "video":
            move = contact(_console_help(VIDEO)[0])
        elif re.search(r"\bbeacons?\b", order, re.I):
            move = contact(release if "light" in game.get("pressed", []) else press)
        if move and c.get("full") and '"down":false' not in move[1]:
            move = "Free a hand first.", _said(do="drop")
    return f"About the game console, next: {move[0]} {move[1]}" if move else ""


def for_reader(step, c):
    """The examples speak of Nia. Nia herself reads the name of somebody else who is here."""
    people = c.get("people") or []
    other = next((who for who in people if who != "You"), "")
    return startable(re.sub(r"\bNia\b", lambda _: other, step) if other and "Nia" not in people else step, c)


def startable(step, c):
    """The form of some turns asks for more than the activity: minutes for sleep and rest, a place for a drawing."""
    fields = json.loads(step) if step.startswith('{"do":"start"') else {}
    activity = fields.get("activity")
    if activity in ("sleep", "rest awake") and c.get("explicitPause"):
        return _said(**fields, minutes=10)
    places = (c.get("targetsByActivity") or {}).get("draw") if activity == "draw" else None
    if places:
        text = " ".join(str(c.get(key) or "") for key in ("text", "task", "instruction")).lower()
        return _said(**fields, target=next((p for p in places if re.search(rf"\b(?:on|at) (?:the |your )?{p}\b", text)), places[0]))
    return step


def first_step(id, c, order=""):
    """The step that comes first where the resident is now. None when the topic is not told there, and "" when it
    makes no difference between places."""
    places = {row["place"]: row["step"] for row in rows(
        "select place, step from scene join procedure using (subject, position) where subject = ?", id)}
    if not places:
        return ""
    activity = rows("select activity from topic where id = ?", id)
    if activity and activity[0]["activity"] and activity[0]["activity"] not in c.get("available", [activity[0]["activity"]]):
        return None
    if "controls" in places:
        return _input(c, order)
    if "tools" in places:
        return None if c.get("riding") else _bench(c, order)
    if not c.get("riding"):
        return "parked" in places and _boarding(id, c, order) or places.get("foot")
    if "aboard" not in places:  # Somebody aboard has a seat already. Other steps of the ground stay told.
        return None if "parked" in places else places["foot"]
    if id == "drive" and c.get("seat") == "passenger":
        driver = c.get("wheel")
        if driver in (c.get("people") or []) and driver != "You" and not c.get("private"):
            return _said(do="ask", who=driver, text="Please drive us there.")
        return _said(do="get off")
    return places["aboard"]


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
                                           "Example " + for_reader(first[0]["get"] if first else start or topic["example"], c)])))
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
        operations, fix = _operations(machine), remedy(machine, result)
        if c.get("atWork") and machine not in asked and not fix:  # Somebody speaks to them at other work: one line, no manual.
            head, tail = f"At the {machine}: " + ", ".join(row["op"] for row in operations) + ".", f' Manual: wait "help {machine}".'
            state, room = " ".join(str(station.get("state") or "").split()), LINE - len(head) - len(tail) - len(" Now: ")
            out.append(head + (" Now: " + state[:room] if state and room > 0 else "") + tail)
            continue
        info = rows("select purpose, basics from machine where id = ?", machine)[0]
        lines = [f"How to use the {machine}: " + info["purpose"]]
        if not small:
            lines.append(info["basics"])
        lines.append(f"Example {operations[0]['example']} then later op {operations[1]['op']}. Operations: "
                     + ", ".join(row["op"] for row in operations) + f'. Fields: wait "help {machine}".')
        if fix:
            lines.append("After that refusal: " + fix)
            told = True
        if station.get("near") and station.get("state"):
            room = MACHINE[small] - len("\n".join(lines)) - len("\nNow: ")
            lines.insert(-1 if fix else len(lines), "Now: " + str(station["state"])[:max(0, min(room, 200 if small else 500))])
        out.append("\n".join(lines))
    if not told:
        out += _topics(c, order, result, small)
    if game := _console(c, order):
        out.append(game)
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
