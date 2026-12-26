"""Only the building question needs the detailed block vocabulary."""
FAMILIES = ("Wood, stone, brick, concrete, plaster, metal, glass, roof, floor, fabric, nature and light. "
            "Use plain names like oak plank, slate, red brick, steel, pane, stair, beam, window, gate or roof slope")

BLOCKS = """
block takes one command object. For advanced fields you can also write one JSON command as a string in program instead of Python. Do not mix the two. No see command is needed. The site map, bag and queue are shown each turn.
{"op":"list","family":"wood"} lists materials. Other families include stone, brick, concrete, plaster, metal, glass, roof, floor, fabric, nature, light, machine, forms, library and design (all design fields).
For a new block use block with op design with your own name, form and material. Optional color and glow are #rrggbb. faces maps any of north/east/south/west/up/down to a material and color. rules can include "when stepped on: glow 2 s", "when powered: note 12" or "when touched: glow 1 s". Save the same name again for a new version.
To print use op print with name and count. This spends stock. For a part, drawing, build or solid give kind and size in metres (0.08–0.62). Check op queue, pause, resume, cancel or refill. Once on the tray, {"op":"take"} walks there and collects it. Each own block placed costs one from your bag. Use its name in place.
Use op undo for your last block turn. To mark a part give op mark, name, from and to corners. Use that name to copy or move to a new corner (to), turn clockwise or mirror. You can also name a finished building.
Silence, resting or stopping are always possible.
"""
