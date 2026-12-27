"""The ordinary step menu expands only while the resident is at the mirror."""
from hands import words

MENU = "Use do wear with outfit casual, sporty, evening. Or do wardrobe with command open to reach the mirror, choose pieces, make prints or lend."
SUMMARY = "The wardrobe mirror. Choose clothes, shoes and hair, design own prints, lend a piece or put it away."
HELP = """At the wardrobe mirror. Consider the weather, your work and the occasion if useful. You can leave, decline, wait or do nothing.
Use do wardrobe with one command. look checks the mirror. close puts the rack away. wear tee jeans boots replaces your outfit. put scarf adds or replaces that layer. off scarf removes it. fold scarf puts it away. Empty returns to casual. Changes are private.
design coast tee #236775 stripes long print=42 saves a new cut under a one-word name. Options are optional. Use any hex colour and plain, checks or stripes. Tops accept short or long and your own drawing ID. put coast wears it. lend coast Nia lends an unworn piece. return leo-coast returns a loan. These examples are only the syntax."""


def fields():
    return dict(command=words(240))


def describe(rack):
    return HELP + "\n" + "\n".join(str(k) + " " + str(v)[:1800] for k, v in rack.items() if v is not None)
