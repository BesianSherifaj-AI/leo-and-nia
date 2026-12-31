"""Drawing turn contract. Geometry is checked again by the physical drawing code."""
from safety import speech, tidy

RULES = """You can leave the sheet untouched, stop, be silent or decline. You decide every mark. The sheet is 150 wide × 100 high, x right, y down, upper left (0,0). Nothing is auto-fitted. Stroke d is SVG path data M L H V C S Q T A Z, relative or absolute, or circle cx cy r, ellipse cx cy rx ry, rect left top width height, polygon x y ... , line x y x y, text left baseline height words. One M per pen lift. Give related marks a part name.
Ink defaults to a dark line width 1. Use CSS colour names or exactly six hex digits after # for color and fill, color none for fill only. Optional opacity 0–1, pressure [start,end] 0–2, pattern hatch or dots, layer background/main/details/guide. Guides are faint. Media include hard and soft pencil, ink, marker, chalk, charcoal, pastel, spray, neon, watercolour, oil, acrylic, knife, eraser and smudge. Wet paint can mix. Keep within the paper.
move [dx,dy], turn degrees clockwise, scale, mirror x or y operate around pivot [x,y] or the part centre. repeat includes the original, step transforms each copy. Use group for several d entries sharing a transform. Commands in d: look, undo (your last mark), guides off, remove or change (name the part, supply changes), scrap, return, keep page, study page (part names a saved page). Scrap is private practice on a spare sheet. note and series are yours to keep. Write signatures and dates as text strokes only if you want them.
Save a brush with d "save brush", part for its private name, and tool, color, width and opacity. On a stroke, brush "name" reuses it. Stroke settings can override it.
Drawing knowledge: big masses and their relative sizes can establish proportion. Overlap and a common horizon suggest depth. A consistent light direction ties shadows together. A few strong colours, quiet spaces and details near the end can help legibility. Choose your own method. No hateful, sexual or gory work. Draw your own picture instead of copying an existing character."""

def words(n):
    return dict(type="string", maxLength=n)


def one(options):
    return dict(type="string", enum=options.split())


def number(low, high):
    return dict(type="number", minimum=low, maximum=high)


def array(item, low, high):
    return dict(type="array", items=item, minItems=low, maxItems=high)


def obj(fields, required=()):
    return dict(type="object", properties=fields, required=list(required), additionalProperties=False)


def request(c):
    pair = array(number(-1000, 1000), 2, 2)
    transforms = dict(move=pair, turn=number(-360, 360), scale=number(.01, 30), mirror=one("x y both"), pivot=pair)
    style = dict(part=words(40), color=words(24), width=number(.05, 20), fill=words(24), opacity=number(0, 1),
                 pressure=array(number(0, 2), 2, 2), pattern=one("solid hatch dots"), layer=one("background main details guide"),
                 tool=one("pencil hard soft ink marker chalk charcoal pastel watercolour oil acrylic spray neon eraser smudge knife"))
    basic = dict(d=words(2400), brush=words(32), **style)
    fields = dict(**basic, **transforms, repeat=dict(type="integer", minimum=1, maximum=24), step=obj(transforms),
                  group=array(obj(basic, ["d"]), 1, 24))
    # A named group uses d="group". Optional knobs cost no tokens when omitted.
    options = dict(see=words(120), strokes=array(obj(fields, ["d"]), 0, 24),
                   then=dict(type="string", enum=["keep going", "finished", "give up"]), title=words(46),
                   paper=one("whiteboard sketch watercolour canvas black wood wall"), place=one("board easel table wall floor tablet"),
                   grid=dict(type="boolean"), zoom=array(number(0, 150), 4, 4), observe=dict(type="boolean"), lookAt=words(32), turnView=number(-180, 180),
                   shared=dict(type="boolean"), series=words(48), note=words(180))
    place = c.get("surface")
    if place:
        options["place"] = one(c.get("surfacePlace", place))
        task = "This drawing goes on the " + str(place) + ", chosen when you started. Nothing goes on another surface. "
    else:
        task = ""
    task += ("Draw up to 24 related strokes (48 with copies, 4500 pen points). Use d group with group entries. "
            "Each batch adds to all earlier marks. A stopped stream can leave a partial picture. "
            "Check the existing marks first. A fill still gets a dark outline unless color is none. "
            "Later layers cover earlier ones. Use change on a named part to revise it without drawing it twice. "
            "keep going returns a measured look. finished ends your work after the last stroke. "
            "The finished picture is in the album and the gallery. It stays on the board until a new separate picture starts there. "
            "To finish an existing sheet you can use then finished with no more strokes. "
            "For the next look you may set grid, zoom [left,top,width,height] "
            "or observe for your current view. lookAt names an object or partner, turnView turns your body by degrees to look before the next observation. Choose place and paper on a fresh sheet. " +
            str(c.get("studio") or "")[:1450])
    if c.get("brushes"):
        task += " Your saved brushes: " + ", ".join(tidy(b["name"], 32) for b in c["brushes"][:12]) + "."
    if c.get("mate"):
        task += f" Drawing with {tidy(c['mate'], 24)}. Your area is {tidy(c.get('side'), 12)}. shared true uses the common full sheet."
    return RULES, task, options, dict(temperature=.6, tokens=1650)


def checked(r):
    for k, n in (("series", 48), ("note", 180)):
        if k in r:
            r[k] = speech(r[k], n)
    def clean(row):
        if "part" in row:
            row["part"] = tidy(row["part"], 40)
        if "brush" in row:
            row["brush"] = tidy(row["brush"], 32)
        d = row.get("d", "").strip()
        if d.lower().startswith("text "):
            pieces = d.split(maxsplit=4)
            if len(pieces) != 5 or not speech(pieces[-1], 64):
                raise ValueError("Text needs a safe short inscription.")
            row["d"] = " ".join(pieces[:4] + [speech(pieces[4], 64)])
        for child in row.get("group", []):
            clean(child)
    for row in r.get("strokes", []):
        clean(row)
    return r
