"""Local design pass for an arbitrary subject. drawing.js validates the geometry."""
import json
import re

import inference

PAPER = """Draw the subject as a recognizable line icon. Ignore mentions of drawing surfaces and tools. Choose a flat view and name the actual components, not the geometry. Use 2 to 6 related components that touch. Imagine each part's position and relative size before choosing its coordinates. Keep straight edges straight. Use separate shapes for parts at different heights, avoid concentric ovals. The silhouette should fill the grid.
"vertical": vehicles pointing UP from above, or other tall objects. Start with a centered vertical body, e.g. ellipse 50 50 10 94 for a slender body. For horizontally extended features draw full-width thin bars across the body in single mode. Attach distinctive details at separate heights. Make the length of the body at least as long as the width of the largest bar. Front y=5, rear y=95.
"radial": round objects, celestial icons. Start with a centered disk e.g. circle 50 50 26, then add distinctive details.
"face": animals. Start with large centered head, add characteristic details like ears above and eyes.
"free": other objects like buildings, trees or tools. Prefer fitted shapes. Adjacent parts share a boundary (e.g. a triangle above a rectangle touches where the triangle ends and the rectangle starts).
Use the full 100x100 grid. x=50 center; y=0 TOP, y=50 middle, y=100 BOTTOM. Each named part is one command string d:
ellipse cx cy width height     CENTER and full dimensions
circle cx cy radius
rect cx cy width height        CENTER and full dimensions
triangle cx cy width height    upward triangle, centered box
rays cx cy innerRadius outerRadius count    6-12 radial lines
M x y L x y ...  freehand SVG (absolute M L H V C Q Z)
mode "single" for all centered pieces including horizontal bars. "pair" for ONE right detail mirrored across x=50. No labels or decoration. Outline only."""

FORMAT = {
    "type": "object",
    "properties": {
        "layout": {"type": "string", "enum": ["vertical", "radial", "face", "free"]},
        "parts": {
            "type": "array", "minItems": 1, "maxItems": 6,
            "items": {
                "type": "object",
                "properties": {
                    "part": {"type": "string"},
                    "mode": {"type": "string", "enum": ["single", "pair"]},
                    "d": {"type": "string"},
                },
                "required": ["part", "mode", "d"],
                "additionalProperties": False,
            },
        },
    },
    "required": ["layout", "parts"],
    "additionalProperties": False,
}


def design(subject):
    messages = [
        {"role": "system", "content": PAPER},
        {"role": "user", "content": subject[:240]},
    ]
    # Ask for one correction of malformed primitives. Never infer missing numbers.
    counts = {"circle": 3, "rays": 5, "ellipse": 4, "rect": 4, "triangle": 4}
    for attempt in range(2):
        result = inference.decide(messages, FORMAT, temperature=0)
        errors = []
        for part in result["parts"]:
            op, *args = re.split(r"[,\s]+", part["d"].lower().strip())
            if op in counts and len(args) != counts[op]:
                errors.append(f'{op} requires exactly {counts[op]} numbers, got {len(args)}.')
        if not errors:
            return result["parts"]
        if attempt:
            raise ValueError("Malformed sketch. " + " ".join(errors))
        messages.extend([
            {"role": "assistant", "content": json.dumps(result)},
            {"role": "user", "content": " ".join(errors) + " Correct only those commands and return the complete design."},
        ])
