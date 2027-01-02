"""Read-only help built from the same operations and observations offered this turn."""
import abilities
import act
import hands
import knowledge
import manual
from safety import tidy

UNITS = {"seconds": "s", "tenths": "tenths of a second", "degrees": "degrees right", "forward": "m forward", "right": "m right"}
NEEDS = {
    "lie down": "You need enough clear floor to stretch out.",
    "catch": "Reach for a moving ball or fruit for two seconds with your right hand free.",
    "take": "A free hand and an available object are needed.",
    "give": "A held item and a recipient are needed. They decide whether to accept. The right hand gives first.",
    "throw": "Requires a held item.",
    "drop": "Requires a held item. Empties both hands.",
    "put on": "A held item and a supporting surface are needed. The right hand goes first.",
    "eat": "Requires held food.",
    "ride": "Requires an available vehicle.",
    "drive": "Requires riding a vehicle.",
    "get off": "Requires riding a vehicle.",
    "kick": "Requires the football.",
    "use": "Requires an accessible control or gadget. Power and connections determine the result.",
    "set text": "Requires a listed sign, chip or display.",
    "follow": "Requires a person. Duration 0 follows until stopped.",
    "teach": "To teach a skill that worked for you, say aloud near the other resident: “NAME, to SKILL: take red apple, then eat”. "
           "Use the skill's own words and its exact steps in order.",
    "ask": "Requires another resident and a public channel. Consent is theirs.",
    "greet": "Requires a free right hand, a person and their consent. A shoulder touch also works with a free left hand.",
    "start": "A shared station must be free. A partner must accept. Choose a listed target where required.",
    "examine": "Approach and inspect an available target.",
}
STATIONS = {"computer": "computer", "piano": "music", "kitchen": "cook", "telescope": "telescope", "hoop": "hoops",
            "big board": "draw", "rug": "build", "game table": "tic-tac-toe", "garden": "garden"}
TOOLS = {"stroke": hands.DRAW, "blocks": hands.BUILD, "phrase": hands.PLAY, "moves": hands.DANCE, "shot": hands.HOOP,
         "cook": act.COOK, "sky": act.SKY, "play": act.PLAY, "invent": act.INVENT}


def _spec(key, field):
    if "enum" in field:
        return "/".join(map(str, field["enum"]))
    if "minimum" in field:
        return f"{field['minimum']}–{field['maximum']} {UNITS.get(key, '')}".rstrip()
    if field.get("type") == "array":
        return f"{field['minItems']}–{field['maxItems']} entries: " + _spec(key, field["items"])
    if field.get("type") == "object":
        return ", ".join(k + "=" + _spec(k, v) for k, v in field["properties"].items())
    if "maxLength" in field:
        return f"up to {field['maxLength']} characters"
    return field.get("type", "listed options")


def _usage(row, target=None):
    props = row["properties"]
    args = ", ".join(k + "=" + (target if target and target in v.get("enum", []) else _spec(k, v))
                     for k, v in props.items() if k != "do")
    return props["do"]["enum"][0] + (" (" + args + ")" if args else "")


def help_for(c, target):
    """Unknown names never fall through to a different target or to execution."""
    key = str(target or "").strip()
    if key.lower() in ("say", "teach"):
        key = "say"
    if text := manual.linux_help(key):
        return text
    if key == "python screen":
        return manual.CODE.partition("Design example:")[0].strip()
    if key in ("workshop machine", "workshop solid"):
        from make import SHEET
        machine, divider, solid = SHEET.partition("Solid editor")
        return machine.rstrip() if key == "workshop machine" else divider + solid
    if key == "workshop parts":
        from ability_machine import help_for as workshop_help
        return workshop_help("assembly")
    if key == "operate" and knowledge.here(c):
        return "\n".join(map(knowledge.manual, knowledge.here(c)))
    if (machine := knowledge.find(key)) in knowledge.here(c):
        return knowledge.manual(machine)
    steps = act.steps_schema(c, listed=True)["anyOf"]
    rows = {row["properties"]["do"]["enum"][0]: row for row in steps}
    if key == "say":
        usage = _usage(rows[key]) if key in rows else "say unavailable"
        return usage + ". " + NEEDS["teach"]
    if key == "console":
        if key not in rows or c.get("app") or c.get("linux"):
            return "Game console unavailable here."
        # The help request supplies the topic. An earlier order may belong to a private turn.
        next_step = knowledge._console(c, knowledge.WIRE)
        if next_step:
            return next_step
        if c["console"].get("picture") == "play":
            if c.get("full") and not c["console"].get("pressed"):
                return "Free a hand first. " + knowledge._said(do="drop")
            button = next(row for row in steps if row["properties"]["do"]["enum"] == ["console"]
                          and row["properties"]["op"]["enum"] == ["button"])
            return _usage(button) + ". Set down=true to press a button, down=false to release it."
        return "No console setup or play step is available now."
    if key == "wear" or key == "push resident" and key in rows:
        forms = [r for r in steps if r["properties"]["do"]["enum"] == [key]]
        detail = (c.get("helpByTarget") or {}).get(key, "") if key == "wear" else (
            "For hand or forearm pressure, hand chooses your own free hand. Omit it for automatic choice. "
            "Strength 0.04 is a gentle press, 0.3 firm, 1 all you have.")
        return (" or ".join(map(_usage, forms)) + ". " + detail).strip()
    if key == "arena":
        return abilities.help_for(key) + act.ability_arena.menu(c)
    if key.lower() in abilities.ABILITIES:
        return "\n".join(t for t in (_usage(rows[key]) + "." if key in rows else "", abilities.help_for(key)) if t)
    if key in rows:
        return (_usage(rows[key]) + ". " + NEEDS.get(key, "")).strip()
    if key in NEEDS:
        return key + " unavailable. " + NEEDS[key] + (" Both hands are full." if key == "take" and c.get("full") else "")
    if key in ("code", "run", "program"):
        result = c.get("feedback") or (c.get("done") or [""])[-1]
        return ("At the computer: run executes Python (program up to 6000 characters). Omit program to keep it. "
                "print shows output. save(name, text), load(name) and data() access Egg files and data. "
                "Build it requests construction. Leave is available immediately." +
                ("\nLast result: " + str(result)[-700:] if result else ""))
    if key == "design":
        return act.SITE_PROGRAM if c.get("w") and c.get("d") else act.DESIGN
    if key == "chip":
        return act.CHIP
    if key == "power":
        return act.POWER
    if key in TOOLS:
        return TOOLS[key]
    if key in ("operations", "steps"):
        return "Available steps: " + ", ".join(rows) + ". Ask help for one operation to see its parameters."
    if key == "workshop":
        return ("At the computer use ops. list what=parts, pins, library, devices, files, code or limits. Units are metres and degrees."
                if c.get("workshop") is not None else "Workshop unavailable here.") + "\n" + knowledge.manual(key)
    att = c.get("attention") or {}
    targets = {x["id"]: x["label"] for x in att.get("targets") or []}
    fact = (c.get("helpByTarget") or {}).get(key)
    name = (c.get("helpName") if c.get("help") == key else "") or targets.get(key) or key
    if name.startswith("thing:") and name[len("thing:"):] in (c.get("heldNames") or []):
        name = name[len("thing:"):]
    if name.startswith("thing:place:"):
        name = name[len("thing:place:"):]
    lines = []
    if fact:
        lines.append(tidy(fact, 600))
    elif att.get("focus") == key:
        lines.extend(tidy(v, 200) for v in att.get("detail") or [])
    if name in STATIONS:
        lines.append("start activity=" + STATIONS[name] + ". " + NEEDS["start"])
    if name in (c.get("heldNames") or []):
        lines.append("Already held. " + "; ".join(_usage(rows[verb]) for verb in ("give", "put on", "drop", "throw", "eat") if verb in rows))
    for verb in ("take", "use", "set text", "ride", "ask", "examine", "go", "look"):
        row = rows.get(verb)
        if row and any(name in field.get("enum", []) for k, field in row["properties"].items() if k in ("what", "who", "to", "at") and not (verb == "use" and k == "at")):
            lines.append(_usage(row, name))
    if name in c.get("small", []) and "take" not in rows:
        lines.append("take unavailable. " + ("Both hands are full." if c.get("full") else NEEDS["take"]))
    if not lines and key in targets:
        lines.append("Available for focus. No other operation confirmed.")
    if lines:
        return key + ": " + "\n".join(lines)
    if machine and knowledge.rows("select 1 from topic where id = ?", machine) and (c.get("bench") or not knowledge.needs_tools(machine)):
        return knowledge.manual(machine)
    if deeper := _catalogue(key, c):
        return deeper
    return "Unavailable or unknown id: " + tidy(key, 96)


def _catalogue(key, c):
    """help WORDS that names no known manual: the catalogue entry those words mean, or a short list of names."""
    here = tuple(knowledge.here(c))
    found = [row for row in knowledge.lookup(key, here=here, limit=3, tools=bool(c.get("bench"))) if row["score"] >= 1.0]
    if not found:
        return ""
    if len(found) >= 2 and found[1]["score"] >= found[0]["score"] * 0.85:
        return "Several things match. Ask help for one of: " + ", ".join(row["id"] for row in found) + "."
    best = found[0]
    lines = [best["purpose"]]
    for row in knowledge.prerequisites(best["id"]):
        lines.append("Needed: " + row["needs"] + " " + row["get"])
    steps = knowledge.procedure(best["id"])
    if steps:
        lines.append("Step by step, with what you read when it worked:")
        lines.extend(row["step"] + " → " + row["feedback"].strip() for row in steps)
    return "\n".join(lines)
