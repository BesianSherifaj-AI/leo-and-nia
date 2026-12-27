"""Plan help is read only in the outside building activity."""
import json

SUMMARY = "Outside build · draw or write a measured plan, preview, inspect, share, print or build by hand. You can lock your work."
GROUPS = {
    "plans": """Use editor instead of block or program for metric work. Give op and name. Save with source, then check, preview, hide, share, build by flying printer or hand by walking. list finds plans, by names a shared maker. inspect shows top/front/side of the preview or a build number (make). Check the result and change the source if needed. Do nothing or give up freely.
Source is short lines separated by semicolons. Local x east, z south in metres from your site centre. Optional world x,z set the origin, turn is degrees clockwise, scale multiplies the drawing. level y sets the bottom for following lines. A final material is optional (oak, walnut, steel, brick, concrete, slate, grass, glass or a named surface).""",
    "structure": """room, tower, hollow, foundation, floor, fill, cut, box, stairs, arch, column, gable, flat, roof, dome, pyramid, pond or hill followed by x z width depth height. Centres in plan. A room is four walls only. Set level before a roof. Stairs climb north, append degrees to turn. model REF x z width depth height for a saved solid. cut subtracts from earlier aligned boxes.
wall x1 z1 x2 z2 height thickness. door or window x z clearWidth clearHeight [sill degrees count spacing] cuts matching walls and fits frames. Example wall -2 0 2 0 2.5 .16;window 0 0 1.4 1 .9. Doorways stay open.""",
    "land": """path, street, fence, bridge, hedge x1 z1 x2 z2 width (height for fence/hedge). lights, trees, arches, columns x1 z1 x2 z2 count height. tree x z height. furniture x z places a table and benches. The existing pond is at world x 17 z 8, radius 4.2. Cross it with a bridge reaching both banks.
After a part use repeat count dx dz, circle count centreX centreZ, mirror axisX or copy dx dz. replace oldMaterial newMaterial changes the whole drawing.""",
    "edit": """move or copy id with at {x,y,z,yaw,tilt,size} in world metres, radians and size multiplier. remove id, bin, restore id, undo and redo. lock id with on true or false protects your own work. Move id arena with at {x,z} between matches. People, other landmarks and fixed furniture are protected."""
}
OPS = "save check preview hide share list build hand inspect lock move copy remove restore bin undo redo".split()


def help_text(group=None, *, compact=False):
    if compact:
        return GROUPS["plans"] + "\n" + (
            "room, stairs, tower, floor, foundation, box, gable or hill x z width depth height. "
            "wall, fence, bridge, street or lights x1 z1 x2 z2. door or window x z width height. "
            "Use circle count x z or repeat count dx dz after a part. A room needs its own roof.")
    return GROUPS[group] if group else "\n".join(GROUPS.values())


def answer_form():
    text = {"type": "string", "maxLength": 64}
    number = {"type": "number"}
    props = dict(op={"enum": OPS, "type": "string"}, name=text, by=text, id=text,
                 source={"type": "string", "maxLength": 16000}, on={"type": "boolean"},
                 x=number, z=number, y=number, turn=number, scale=number, make={"type": "integer"},
                 at={"type": "object", "properties": dict.fromkeys("x y z yaw tilt size".split(), number),
                     "additionalProperties": False})
    return {"type": "object", "required": ["op"], "properties": props, "additionalProperties": False}


def checked(cmd):
    if cmd.get("op") not in OPS:
        raise ValueError("Choose a listed editor operation.")
    return json.dumps({"op": "editor", "cmd": cmd}, allow_nan=False, separators=(",", ":"))

ALIASES = {"gable": "roof", "gable roof": "roof", "cube": "box", "sphere": "ball",
           "cylinder": "tube", "wedge": "ramp", "plank": "box", "beam": "box",
           "steps": "stairs", "column": "tube", "block": "box"}
_PLAN = set(("room tower wall hollow floor foundation fill box roof gable flat pyramid dome door window "
             "doors windows cut stairs column columns arches bridge fence path street hedge lights tree trees "
             "furniture hill pond cone tube ball model level repeat circle copy mirror replace arch ramp ring").split())


def plan_lines(text):
    """Return a metric plan only if each non-comment row is plan syntax."""
    import re
    rows = []
    for row in re.split(r"[;\n]|\s+/\s+", text):
        row = row.partition("#")[0].strip()
        if not row:
            continue
        match = re.fullmatch(r"([A-Za-z]+)\s+(.+)", row)
        if not match:
            return None
        op, args = match[1].lower(), match[2]
        if op == "gable":
            args = re.sub(r"^roof\s+", "", args, flags=re.I)
        elif op in ALIASES:
            op = ALIASES[op]
        if op not in _PLAN or args.startswith("="):
            return None
        if op not in ("model", "replace") and not re.match(r"[\[(-]*[+.\d-]", args):
            return None
        args = re.sub(r"[\[\](),]", " ", args).split()
        for i, token in enumerate(args):
            unit = re.fullmatch(r"([-+]?(?:\d+\.?\d*|\.\d+))(mm|cm|m)", token, re.I)
            if unit:
                args[i] = str(float(unit[1]) / {"m": 1, "cm": 100, "mm": 1000}[unit[2].lower()])
        rows.append(" ".join([op, *args]))
    return ";".join(rows) or None


def route(row):
    import re
    cmd = row.pop("editor", None)
    if cmd is not None:
        if row.get("program") or "block" in row:
            raise ValueError("Choose just one editor, program or block command.")
        source = cmd.get("source", "")
        if re.match(r"^\s*(?:place|shape|fill|clear|see|cell|line|sphere|cylinder)\s*\(", source):
            if cmd["op"] != "hand":
                raise ValueError("This is a block program. Use program for site work or editor source for a metric plan.")
            return source
        if source:
            cmd = {**cmd, "source": plan_lines(source) or source}
        return checked(cmd)
    source = row.get("program", "")
    if "\n" not in source:
        # Line breaks that were escaped twice between two calls.
        source = re.sub(r"\)(?:\\n)+(?=[A-Za-z#])", ")\n", source)
    plan = plan_lines(source)
    if plan:
        # Checking a drawing cannot save, print, or replace anyone's work.
        return checked(dict(op="check", name=row.get("title") or "Unsaved plan", source=plan))
    return source
