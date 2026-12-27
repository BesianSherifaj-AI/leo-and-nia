"""Optional material recipe editor. No action is filled in for the resident."""
import json

SUMMARY = 'material step, recipe is a JSON string to sample, save, treat or give a material. Use "help" for fields. You may decline or do nothing.'
HELP = """Use an action of list, sample, tap, save or give. A sample appears beside the printer.
Tap with name strikes the sample. List may filter by group (wood, metal, mineral, glass, land, fibre, polymer, finish).
For sample or save, choose base (such as oak, glass or jade) and any changes.
For save give your new name. An existing recipe can be the base and can be revised by its owner.
Optional color and ink are #rrggbb. metal, rough, clear (transmission), coat, sheen and iris run from 0 to 1.
glow 0 to 8, bumps 0 to 3, grain degrees, scale metres. pattern is plain, stripes, checks, twill, dots, rings or sin(3*x+2*y).
drawing is up to 32 equal rows of dots and #. layers is up to three objects with color and amount.
treat may be polish, sand, lacquer, glaze, burn, rust, dye or alloy. amount 0 to 1. other is dye colour or alloy metal.
Use a saved name in blocks and shapes or give your recipe with name and to.
You may do nothing. No sample is saved until you ask."""


def request(context):
    return (HELP, "Choose a material action or leave the recipe empty to stop.",
            {"recipe": {"type": "string", "maxLength": 2048}}, dict(temperature=.45, tokens=640))


def checked(reply):
    raw = reply.get("recipe", "")
    if raw and raw != "help":
        if not isinstance(raw, str) or len(raw) > 2048 or not isinstance(json.loads(raw), dict):
            raise ValueError("Use a JSON object as the recipe.")
    return reply
