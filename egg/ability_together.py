"""Schemas for timed actions, sealed invitations and private eye sequences."""
import re

from hands import obj, some, words
from safety import tidy


TIME = re.compile(r"(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d\Z")
TARGET_AT = {"look", "point", "throw", "use"}
def number(lo, hi):
    return {"type": "number", "minimum": lo, "maximum": hi}


TIMING = dict(at=words(8), **{"in": number(0, 1800)}, when=words(72))
BRIEF = ('Together invites by with, what, in seconds, beats offsets starting at 0, mine rows and secret. '
         'Each beat can hold right/left curls [thumb,index,middle,ring,little] (0 straight, 1 closed), a step, words, or {}. '
         'Timed steps use at HH:MM:SS, in seconds, or when e.g. "Nia claps". Use timing if at is the target.')
EVENTS = ('claps, raises a hand, throws, lets go, sits, starts to walk, or says WORD')
NO_WAIT = re.compile(r"^(?:now|right now|immediate|immediately|at once|straight away|without waiting)$", re.I)


def timing_rule(**extra):
    return {"anyOf": [{**obj(**{k: v}, **extra), "required": [k, *extra]} for k, v in TIMING.items()]}


def steps(rows):
    for row in rows:
        fields = row["properties"]
        fields["timing"] = timing_rule()
        for k, v in TIMING.items():
            fields.setdefault(k, v)
        if fields.get("do", {}).get("enum", [None])[0] in TARGET_AT:
            fields["target"] = fields["at"]


def _idle(spec, people):
    """A filled-in timing without a clock time and without a person has nothing to wait for."""
    at, when = spec.get("at"), spec.get("when")
    if "at" in spec:
        return isinstance(at, str) and (bool(NO_WAIT.fullmatch(at.strip())) or not re.search(r"\d", at))
    if "when" in spec:
        known = [p for p in people if p]
        return isinstance(when, str) and (bool(NO_WAIT.fullmatch(when.strip())) or
                                          (bool(known) and not any(re.search(rf"(?<!\w){re.escape(p)}(?!\w)", when, re.I) for p in known)))
    return False


def clock(row, people=()):
    timing = row.get("timing")
    if isinstance(timing, str) and NO_WAIT.fullmatch(timing.strip()):
        row.pop("timing")
        row["untimed"] = timing.strip()[:60]
        return
    if (row.get("do") in TARGET_AT and "target" in row and isinstance(row.get("at"), str)
            and NO_WAIT.fullmatch(row["at"].strip())):
        no_wait = row["at"].strip()
        row["at"] = row.pop("target")
        row["untimed"] = no_wait[:60]
        return
    direct = {k: row[k] for k in TIMING if k in row and
              (k != "at" or row.get("do") not in TARGET_AT or "target" in row)}
    if timing is not None and direct:
        raise ValueError("Use one timing field.")
    spec = direct if timing is None else timing
    if spec:
        if len(spec) != 1:
            raise ValueError("Use exactly one timing field.")
        if _idle(spec, people):
            # The step keeps its place in their order, and they are told that nothing was waited for.
            untimed = str(next(iter(spec.values()))).strip()[:60]
            for key in ("timing",) if timing is not None else tuple(direct):
                row.pop(key)
            row["untimed"] = untimed
            return
        if "at" in spec and not TIME.fullmatch(spec["at"]):
            raise ValueError("Clock time needs HH:MM:SS.")
        if "when" in spec and not re.search(r" (?:claps|raises a hand|throws|lets go|sits|starts to walk|says [^\s]+)$", spec["when"], re.I):
            raise ValueError("Measured events are " + EVENTS + ".")
    if row.get("do") in TARGET_AT and "target" in row:
        if "at" not in direct:
            raise ValueError("Use target with a clock-time at field.")
        cutoff = row.pop("at")
        row["at"] = row.pop("target")
        row["timing"] = {"at": cutoff}


def mine(step_rule):
    digits = some(number(0, 1), 5, 5)
    beat = obj(right=digits, left=digits, step=step_rule, words=words(260))
    return some({**beat, "required": []}, 1, 12)


def invite(step_rule):
    return {**obj(**{"with": {"anyOf": [words(16), some(words(16), 1, 5)]},
                     "what": words(90), "in": number(0, 1800), "beats": some(number(0, 60), 1, 12),
                     "mine": mine(step_rule), "secret": {"type": "boolean"}}),
            "required": ["with", "what", "in", "beats", "mine"]}


def checked_mine(rows, beats, check_step, said):
    if len(rows) != len(beats):
        raise ValueError("Supply one row per beat, including empty beats.")
    for row in rows:
        if step := row.get("step"):
            if any(k in step for k in ("in", "when", "timing", "target")) or ("at" in step and step["do"] not in TARGET_AT):
                raise ValueError("The shared beat already sets the start time.")
            row["step"] = check_step(step)
        if "words" in row:
            row["words"] = str(said(row["words"]))
    return rows


def anything(step_rule, *, timed=True, together=True):
    result = {}
    if timed:
        result["timed"] = timing_rule(words=words(320))
    if together:
        result["together"] = invite(step_rule)
    return result


def prompt(c):
    q=c.get("invitation") or {}
    peers=", ".join(tidy(n, 16) for n in (q.get("with") or [])[:6])
    beat_list=", ".join(str(i) for i in (q.get("beats") or [])[:12])
    return (f'{tidy(q.get("from"), 16)} invites you to {tidy(q.get("what"), 90)} at '
            f'{tidy(q.get("clock"), 8)} with {peers}. Beat offsets in seconds are {beat_list}. '
            'Give your own mine rows to accept, or refuse true. Curls and words wait for their beats. Contact moves can prepare. '
            'Each row can set right/left curls in thumb through little finger order (0 straight, 1 closed), '
            'a step, words, or {} for silence and stillness.')


def review(c):
    moment = c.get("moment") or {}
    content = [{"type": "text", "text": "Your own eye observations during " + tidy(moment.get("what"), 90) + "."}]
    for frame in (moment.get("frames") or [])[:4]:
        offset = frame.get("offset", 0)
        if not isinstance(offset, (int, float)) or abs(offset) > 10:
            continue
        source = frame.get("image") if c.get("vision") is not False else None
        image = isinstance(source, str) and source.startswith("data:image/jpeg;base64,") and len(source) <= 750000
        stamp = tidy(frame.get("time"), 10)
        content.append({"type": "text", "text": f'{stamp} ({offset:+.1f} s from the final beat)' + ("" if image else ": picture unavailable.")})
        if image:
            content.append({"type": "image_url", "image_url": {"url": source}})
    for row in (moment.get("rows") or [])[:6]:
        content.append({"type": "text", "text": tidy(row, 180)})
    return content
