"""Short, measured knowledge for interacting with the animals in the yard."""

SUMMARY = "Animals Â· pet, feed, call, tell, lead or play with a nearby animal."
HELP = """The animal list gives names, distances, needs, actions and your trust. Use do animal with action pet, feed, call, tell, lead, play or praise and the exact animal name. Pet, lead, play and praise need you within 1.45 m; call and tell need a clear path and at most 12 m. Feed uses the food in your hand and says when it is unsuitable or missing. The dog hears only within 12 m and responds to a known word only when trust is at least 1/10. Its initial words are sit, down, stay, come, fetch, drop, paw and speak. Praise or food within 3 seconds after one of its actions teaches one word. Animals keep their own needs and can ignore a call. Nothing here asks an animal or resident to act."""


def help_text():
    return HELP


def answer(context, add, one, words):
    animals = list(dict.fromkeys(str(x)[:40] for x in context.get("animals", []) if str(x).strip()))[:12]
    if not animals:
        return
    add("animal", action=one(["pet", "feed", "call", "tell", "lead", "play", "praise"]),
        animal=one(animals), word=words(32))
