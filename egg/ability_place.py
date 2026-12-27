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
