"""Voluntary contractions in the resident's movement editor."""
SUMMARY = "Dance opens your movement editor to tense or relax your own muscles and check strain and fatigue."
NAMES = """deltoid_front deltoid_middle deltoid_back pectoralis latissimus trapezius
biceps triceps brachialis forearm_flexors forearm_extensors brachioradialis
abdominals external_oblique internal_oblique erector gluteus_maximus gluteus_medius
adductors rectus_femoris vastus_lateralis vastus_medialis biceps_femoris
semitendinosus gastrocnemius soleus tibialis neck_front neck_back hand""".split()

HELP = """For a muscle action use one item in moves, for example
{"cmd":"tense","muscle":"biceps","side":"left","level":0.8,"seconds":2}.
Choose left, right or both. Level is effort from 0 to 1. After 0.1 to 20 seconds the added effort releases.
Use cmd relax without level to rest that muscle for the chosen time. A load or posture may still need it.
Tensing alone holds a contraction without moving a joint. Use keys for movement. Strain and fatigue are estimates.
You can stay silent, refuse, or do nothing with an empty moves list. Muscle names are """ + ", ".join(NAMES) + "."


def forms():
    def choice(*items):
        return {"type": "string", "enum": list(items)}

    for cmd in ("tense", "relax"):
        fields = dict(cmd=choice(cmd), muscle=choice(*NAMES), side=choice("left", "right", "both"),
                      seconds={"type": "number", "minimum": .1, "maximum": 20})
        if cmd == "tense":
            fields["level"] = {"type": "number", "minimum": 0, "maximum": 1}
        yield {"type": "object", "properties": fields, "required": list(fields), "additionalProperties": False}


def checked(move):
    seconds, level = move.get("seconds"), move.get("level", 0 if move["cmd"] == "relax" else None)
    if move.get("muscle") not in NAMES or move.get("side") not in ("left", "right", "both"):
        raise ValueError("Choose a listed muscle and left, right or both.")
    if type(seconds) not in (int, float) or not .1 <= seconds <= 20:
        raise ValueError("Choose a muscle duration from 0.1 to 20 seconds.")
    if type(level) not in (int, float) or not 0 <= level <= 1 or move["cmd"] == "relax" and "level" in move:
        raise ValueError("Tense takes a level from 0 to 1. Relax takes no level.")
