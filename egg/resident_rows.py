"""An alternate input notation. Translate only the notes and timing the player supplied."""
import re
from decimal import Decimal, InvalidOperation

HELP = """Two score formats. For easy timing use rows instead of abc. Each row is instrument NOTE start length, separated by ; or newline. The instrument stays until changed. Beats start at 1 across the entire song. Use multiples of 0.25. Four beats per bar, 16 bars maximum. Simultaneous notes are fine. Gaps are rests. Bars are counted for you. Example of simultaneous strikes:
{"action":"studio","rows":"piano C4 1 1; drums C2 1 0.5","tempo":100,"then":"keep going"}
studio plays all tracks. Use a new beat number to repeat a motif. Only sounding tracks count. For drums C2 kick, D2 snare, F#2 hat. Put tempo, swing and touch outside the score as JSON numbers. In abc use M:3/4 for metre and Q:96 for tempo."""


def _pitch(name):
    hit = re.fullmatch(r"([A-Ga-g])([#b]?)([0-8])", name)
    if not hit:
        written = re.fullmatch(r"([_=^]?)([A-Ga-g])([,']+)", name)  # the ABC spelling, e.g. C,,
        if written:
            return (written[1] or "=") + written[2] + written[3]
        raise ValueError(f"“{name[:12]}” is not a pitch with octave, e.g. F#4.")
    letter, sign, octave = hit.groups()
    delta = int(octave) - 4
    return {"#": "^", "b": "_", "": "="}[sign] + letter.upper() + "'" * delta + "," * -delta


def _ticks(value):
    try:
        v = Decimal(value)
        if v.is_finite() and Decimal(".25") <= v <= 65 and v * 4 == int(v * 4):
            return int(v * 4)
    except InvalidOperation:
        pass
    raise ValueError("beats and lengths must be positive quarter-beat multiples, e.g. 1.25.")


def score(rows, instruments):
    tracks = {}
    inst = None
    end = count = 0
    for i, line in enumerate(re.split(r"[;\n]", rows.replace("\\n", "\n")), 1):
        if not line.strip():
            continue
        count += 1
        fields = line.split()
        if len(fields) == 3 and inst:
            fields.insert(0, inst)
        if count > 160 or len(fields) != 4 or fields[0] not in instruments:
            raise ValueError(f"Row {i} needs instrument NOTE start length, e.g. piano C4 1 1. Maximum 160 notes.")
        inst, note, beat, length = fields
        try:
            start, duration, pitch = _ticks(beat)-4, _ticks(length), _pitch(note)
            if start < 0 or start + duration > 256:
                raise ValueError("start at beat 1 and end by beat 65.")
        except ValueError as error:
            raise ValueError(f"Row {i}: {error}") from error
        end = max(end, start+duration)
        tracks.setdefault(inst, []).append((start, start+duration, pitch))
    if not tracks:
        raise ValueError("Rows are empty. Use a row like piano C4 1 1.")
    bars = (end+15)//16
    # Separate overlapping events into voices. Split only at bar lines and tie
    # the two halves so that a sustained note is never attacked a second time.
    lines = ["M:4/4", "L:1/16", "K:C"]
    voices = 0
    for inst, events in tracks.items():
        parts = []
        for row in sorted(events):
            for part in parts:
                if part[-1][1] <= row[0]:
                    part.append(row)
                    break
            else:
                parts.append([row])
        for part in parts:
            voices += 1
            if voices > 8:
                raise ValueError("More than eight overlapping voices. Split the score or reduce overlaps.")
            lines.append(f"V:r{voices} instrument={inst}")
            tokens = []
            pos = 0
            for start, stop, pitch in [*part, (bars*16, bars*16, "")]:
                for limit, value in ((start, "z"), (stop, pitch)):
                    while pos < limit:
                        step = min(limit-pos, 16-pos%16)
                        pos += step
                        tokens.append(value + str(step) + ("-" if pos < limit and value != "z" else ""))
                        if pos%16 == 0:
                            tokens.append("|")
            lines.append(" ".join(tokens))
    return "\n".join(lines), f"{bars} bars of 4 beats, {count} notes, {len(tracks)} instruments: " + ", ".join(tracks)
