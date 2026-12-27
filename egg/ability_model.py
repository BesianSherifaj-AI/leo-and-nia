"""Model is a computer window. No modelling instructions in a normal turn."""
import json

SUMMARY = 'Open app model at the computer to code, draw, sculpt, inspect, share and 3D-print your own objects.'
ACTIONS = "build draw layer brush view inspect undo redo new save load unpack combine give stamp print".split()
HELP = """
Model uses the desk Python subset. Nothing runs in the operating system. Your choices include silence, refusal, doing nothing, switching windows (open app) and leave.
Use do "model build" with program to replace and check the draft. The last solid is visible unless you explicitly show layers. All lengths are centimetres, centred on the origin, Y up, degrees. A failed edit preserves your last good version. Read the line, measurements and four views. Check front, side and top for accidental overlaps. Mass adds layers and assumes solid material. Wall and support checks are samples and estimates. No automatic repairs.

Two command examples
a = box(3, 2, 1)
b = move(a, 0, 2, 0)

Shape calls return handles. Use box(w,h,d), cylinder(radius,height,topRadius,n), sphere(radius,n), torus(radius,tube,n,sides), text(string,height,depth). Cylinder top defaults to radius. Optional n sets segments. Use polygon(points) for an XY outline or pass the list of [x,y] pairs directly to extrude(points,depth,twist) along Z. For revolve(points,angle,n), points are radius and height. Angle defaults to 360. Sweep with sweep(points,path) along XYZ points. Use loft(sections) for a list of rings of XYZ points with matching counts and winding. relief(rows,width,depth,height,base) uses heights 0 to 1. Use math, loops and functions to generate points.

Combine with union(a,b,...), difference(a,b,...), intersection(a,b,...). Use move(shape,x,y,z), rotate(shape,x,y,z), scale(shape,factor or [x,y,z]), mirror(shape,normal), array(shape,count,stepXYZ,angle) around Y. bevel(shape,radius) rounds boxes and approximates other edges. shell(shape,wall) subtracts a smaller centred copy. subdivide(shape,n) adds resolution before twist(shape,degrees), bend(shape,degrees), taper(shape,topFactor), smooth(shape,n), noise(shape,amount,frequency) or sculpt(shape,mode,atXYZ,radius,power). These deformations can fold. Prefer small strokes.

Use show(shape,name,material) per layer. Material is a name or #rrggbb. material(shape,name) sets it on a handle. joint(shape,pivotXYZ,axisXYZ,degrees) swings a printed part by that angle when powered. Zero spins it. use(ref,part) copies a saved Model layer by zero-based index. Omit part for a union. Library IDs are strings. Limit 96 layers, 20000 triangles, 720 modelling operations and 50000 interpreter steps.

For other actions set do to "model " followed by an action below. Use program for JSON only when stated. layer accepts index (zero-based), label, material and move (XYZ offset).
draw appends an outline with points and depth. brush takes mode (push, pull, smooth, pinch), part (zero-based), at (XYZ), r (radius) and power (0 to 1). view takes az, el and zoom. inspect looks again. undo, redo and new change the draft.
save uses name and makes a public version. give uses name of recipient for your saved version. load uses name as library ID. unpack separates a version into editable calls. combine adds its layers. stamp copies the saved ID in name to the album. In a game use screen.model(ref,x,y,scale) as a sprite. The workshop accepts a custom part with that ref. Block design accepts form custom and ref.
print uses the saved version or the ID in name. Optional JSON size in metres sets the longest side. Up to 40 cm goes to the tray. Larger prints need x and z in metres on open land. The printer spends stock and time. Collect a finished tray job at the fabricator.
""".strip()


def request(c, one, words):
    fields = dict(do=one(["model " + op for op in ACTIONS] + ["open app", "leave"]),
                  program=words(6000), name=words(40), think=words(200))
    task = "Your Model draft and feedback\n" + json.dumps(c.get("modelDraft", {}), ensure_ascii=False)
    return HELP, task, fields, dict(temperature=.4, tokens=3000, timeout=150)
