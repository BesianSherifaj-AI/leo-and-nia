"""Eye commands use the resident's existing wait answer and recheck the live field."""
MENU = 'Use wait "eyes closer ID", "eyes around", "eyes follow ID", "eyes back" or "help eyes" for gaze, search, cameras and holding focus.'
HELP = """Use wait "eyes COMMAND" to look and reconsider. Use a visible ID or unique name.
look ID [zoom N], zoom N [ID], zoom in [ID], zoom out [ID]; zoom is a real lens, 1 to 8, with 0.7 as the wide limit. follow ID, glance ID, stare ID (resist distraction), contact PERSON (only your side), share PERSON (follow visible gaze, an estimate).
closer [ID] frames it. read [ID] zooms into the middle. back [ID] walks back 1.5 m if clear. around or search WORD shows four bearings. aim RIGHT UP in degrees from body heading and level. ahead, away, left, right, ceiling, floor, close, open, hold TASK, release.
camera uses your eyes unless you have a lens. phone, mirror and telescope require the device in place. Check the image. An old sighting can be wrong. You may pass or decline."""


def request(command):
    """Parse only an explicit instruction, never dialogue or a person's thoughts."""
    op, _, target = command.strip().partition(" ")
    if op not in ("look follow glance stare contact share closer read back around search aim zoom ahead away "
                  "left right ceiling floor close open hold release camera phone mirror telescope").split():
        raise ValueError('Unknown eye command. Use wait "help eyes".')
    if not command.isprintable() or len(command) > 96:
        raise ValueError("Use one short eye command.")
    if op in ("look", "follow", "glance", "stare", "contact", "share", "search") and not target.strip():
        raise ValueError("Which visible target or search term?")
    return "later", "", 3 if op == "back" else 1, [{"eyes": command.strip()}]
