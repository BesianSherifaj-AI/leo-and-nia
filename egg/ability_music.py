"""The resident chooses every note and action. Feedback comes from the worker."""
import json

INSTRUMENTS = "piano guitar bass drums marimba accordion synth clap voice nylon sax cello clarinet ebass epiano flute kalimba harp strings trumpet violin".split()
ACTIONS = "write append edit voice record layer inspect open save play solo studio join turn listen stop take put sound mix".split()
RULES = """Make your own music instead of copying an existing song. Silence, listening, doing nothing and giving up are choices. A small motif can invite an answer. Contrast in rhythm, register or loudness, a bass line, space and a deliberate ending can give it shape.
ABC, up to 16 written bars per voice. Defaults are common time, eighth notes, 96 bpm and C major. Omit default headers. Each changed header needs its OWN LINE before the voices. Q:100 is a whole tempo line. A bare Q:1/4 lacks the tempo. Each 4/4 bar totals 8 eighths per voice. An unnumbered strike or z costs one, a suffix 2 costs two, a chord counts once. Check each bar independently. Form only, one chord and rest:
K:C
[CE]2 z6 |
Lower octave C, higher c. ^ sharp, _ flat, = natural. - ties, (3 triplet, |: :| repeat. !p! !f! !ped! !ped-up!. Quoted chords are labels. V:LH and V:RH name hands. V:name instrument=bass assigns a track. w: aligns syllables below notes. Voice is a wordless instrument.
write starts a new draft without performing. A successful draft can be heard with studio and no abc. A failed write leaves the previous draft in place. append adds a part. edit replaces written bars from bar in one voice. voice adds a new V:. inspect shows a part. open by title and optional version. save keeps a shared version. play performs the draft, or new abc. solo selects one voice. studio plays on device computer, phone or radio (optional radio ID). record freezes your draft as a take. layer adds abc over it from the beginning with a new voice name. save stores a named version including the mix. join aligns with the next bar at the shared meter and tempo. turn follows the last bar. count gives 0–8 opening beats. stop leaves your part. simplify true explicitly keeps only the highest simultaneous pitch for this play. take or put guitar, bass, accordion or synth. mix level 0–1. sound saves named controls. Use sound with synth. To reuse one, sound plus block="x,y,z" assigns it to an existing note block. Chips can play(pitch, soundName).
Piano A0–C8, guitar E2–B5, bass E1–G4, marimba and synth C3–C6, accordion F3–F6. Recorded studio instruments also include nylon sax cello clarinet ebass epiano flute kalimba harp strings trumpet violin. Swing 0 straight to 1 triplet feel, tempo 24–300 overrides Q, touch .1–1.5 scales dynamics. Use lowercase swing, tempo, touch on write to save them or on playback for one pass. Start from bar with bar. Mix a specific track with instrument and voice. Listen reports sounding pitches and rests. Outside-key notes may be intentional. Drum C,, kick D,, snare ^F,, hat ^A,, open hat. clap is one strike per note."""


def request(context):
    def choice(items):
        return {"type": "string", "enum": items}

    def text(n):
        return {"type": "string", "maxLength": n}

    def integer(lo, hi):
        return {"type": "integer", "minimum": lo, "maximum": hi}

    controls = {"wave": choice(["sine", "triangle", "square", "sawtooth"])}
    for key in ("attack", "brightness", "wobble", "echo"):
        controls[key] = {"anyOf": [{"type": "number", "minimum": 0, "maximum": 2 if key == "attack" else 1}, text(12)]}
    fields = dict(action=choice(ACTIONS), title=text(46), instrument=choice(INSTRUMENTS),
                  abc=text(5200), voice=text(28), part=integer(1, 16), bar=integer(1, 16),
                  version=integer(1, 24), count=integer(0, 8), simplify={"type": "boolean"},
                  device=choice(["computer","phone","radio"]), radio=text(48),
                  swing={"type":"number","minimum":0,"maximum":1}, tempo=integer(24, 300),
                  touch={"type":"number","minimum":.1,"maximum":1.5},
                  level={"type": "number", "minimum": 0, "maximum": 1},
                  sound=text(32), block=text(32), controls={"type": "object", "properties": controls, "required": [], "additionalProperties": False},
                  notes={"type": "array", "minItems": 0, "maxItems": 24, "items": text(40)}, bpm=integer(50, 170),
                  then=choice(["keep going", "finished", "give up"]))
    evidence = json.dumps(context.get("music", {}), ensure_ascii=False, separators=(",", ":"))
    task = ("Songbook and live sound " + evidence +
            "\nChoose one music action. Omit unused fields. keep going lets you hear the result and revise. "
            "finished ends after this choice. give up leaves it unfinished.")
    return RULES, task, fields, dict(temperature=.78, tokens=1500)



def checked(reply):
    """Inspect display text without stripping ABC rhythm, ties or chord marks."""
    import re
    from safety import allowed
    source = str(reply.get("abc", "")).replace("\\n", "\n")
    labels = [str(reply.get(k, "")) for k in ("voice", "title", "sound")]
    labels.extend(re.findall(r"(?m)^\s*[TtVwW]:([^\n]*)", source))
    labels.extend(re.findall(r'"([^"]*)"', source))
    if any(not allowed(t[i:i + 600]) for t in labels for i in range(0, len(t), 560)):
        raise ValueError("Use stream-safe titles, voice names, chord symbols and lyrics.")
    return reply

