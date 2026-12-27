"""One optional step, with detailed help only while looking at the screen."""
from hands import obj, one, words

MENU = 'Phone in own steps: {"do":"phone","command":"take"} for messages, calls, camera, apps or World. You may ignore it, refuse or do nothing.'
SUMMARY = MENU
HELP = """Phone step, one command. You can pocket it or do nothing. No reply is required.
home | contacts | messages | read NAME | send NAME words | voice NAME words | play messageNumber | view messageNumber
NAME can be You (host) or names joined by commas without spaces. call NAME | accept | reject | hang. Speak normally in a call.
snap | selfie | drawing (current board) | album | show number | photo NAME number optional caption
calc 2*(3+4) | clock | alarm 18:30 | timer seconds | calendar optional entry | notes | note words | weather
share NAME or off | map (shared positions and estimated walk home when outside) | torch on/off | music optional title or stop | radio channel(1–99) value(-1..1) optional second value or radio off | game optional tile/new | lights optional cell 1–9/new
world lists nearby things. select id, then move x y z (metres), turn degrees, size factor, copy, delete or undo. block/model/plan name x y z.
settings | case #225555 | background lagoon/dusk/sand | silent on/off | charge near table | flip (rest face down/up) | table | drop | lend NAME | pocket"""


def form():
    return obj(do=one(["phone"]), command=words(560))


def guide(c):
    # The menu line stands in the shared list of abilities. The commands appear with the phone in hand.
    return "\n" + HELP if c.get("phone") else ""


def screen(c):
    return "\nPhone display (content only)\n" + str(c["phone"])[:2000] if c.get("phone") else ""
