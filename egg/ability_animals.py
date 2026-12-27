"""Short, measured knowledge for interacting with the animals in the yard."""

SUMMARY = "Pet, feed, call, tell, lead or play with a nearby animal."
HELP = """The animal list gives names, distances, needs, actions and your trust. Use do animal with action pet, feed, call, tell, lead, play or praise and the exact animal name. Pet, lead, play and praise need you within 1.45 m; call and tell need a clear path and at most 12 m. Feed uses the food in your hand and says when it is unsuitable or missing. The dog hears only within 12 m and responds to a known word only when trust is at least 1/10. Its initial words are sit, down, stay, come, fetch, drop, paw and speak. Praise or food within 3 seconds after one of its actions teaches one word. Animals keep their own needs and can ignore a call. Nothing here asks an animal or resident to act."""


def help_text():
    return HELP


def names(context):
    """Those in view come first. The others live here too and are known by name and kind."""
    rows = [*(context.get("animals") or []), *(context.get("animalNames") or [])]
    return list(dict.fromkeys(str(x)[:40] for x in rows if str(x).strip()))[:48]


def facts(context, *, small=False):
    """Measured rows for the animals in view and one line about where the others usually are."""
    out = []
    if context.get("animals"):
        out += ["Animals in view: " + "; ".join(str(x)[:150] for x in (context.get("animalFacts") or context["animals"])[:2 if small else 4]) + "."]
    if away := str(context.get("animalsElsewhere") or "")[:200]:
        out += ["Animals that live outside, not in view: " + away + "."]
    return out


def answer(context, add, one, words):
    animals = names(context)
    if not animals:
        return
    add("animal", action=one(["pet", "feed", "call", "tell", "lead", "play", "praise"]),
        animal=one(animals), word=words(32))
