"""Compare measured prompt facts against 30 recorded synthetic situations."""
from copy import deepcopy
import json
from pathlib import Path
import re
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import patch

EGG = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(EGG))
with patch.dict(sys.modules, inference=SimpleNamespace()):
    import life
import knowledge
import mind

FIXTURE = EGG / "tests" / "fixtures" / "turn_facts_before.json"
JPG = "data:image/jpeg;base64,AA=="
BASE = dict(name="Leo", agency=2, source="self", cast=["Nia"], people=["Nia", "You"],
            where="At the south door facing east.", places=["blue table", "computer"],
            persona="A patient maker.", clock="10:21:32", day=3, available=["computer", "rest", "draw"],
            options=["computer", "draw", "nothing"], story=["09:30 I put a cup on the shelf."],
            today=["I put a cup on the shelf."], pages={"skills": ["I learned to use the blue clamp."]})


def cases():
    # Search for facts and values, independent of their heading or message.
    return {
        "choose": ({}, {"needs": "energy 41, focus 72", "nextStep": "Paint the wooden lid"},
                   ("energy 41, focus 72", "Paint the wooden lid", "I put a cup on the shelf.", "blue clamp", "computer")),
        "hear": ({"kind": "talk"}, {"text": "Tell me how you feel.", "source": "host", "must": True,
                                  "feeling": "Steady but tired", "image": JPG},
                 ("Tell me how you feel.", "Steady but tired", "Host Order", "Eye frame", "10:21:32")),
        "act": ({"steps": [], "then": "keep going"},
                {"task": "Test the green motor", "done": ["The motor drew 2.3 A."],
                 "controls": [dict(thing="t10", name="Green motor", part="lever", kind="lever", at=0, fresh=True)]},
                ("Test the green motor", "The motor drew 2.3 A.", "Green motor", "lever at 0", "nobody has moved it yet")),
        "asked": ({"answer": "no"}, {"from": "Nia", "text": "Visit the herb bed.", "said": "I heard you."},
                  ("Nia", "Visit the herb bed.", "I heard you.", "yes, after this")),
        "site": ({"then": "give up"}, {"task": "Build a little porch", "w": 25, "d": 30, "plain": ["brick"],
                                     "kinds": ["brick"], "view": "y0: ..b..", "shapes": "f11 Bench"},
                 ("Build a little porch", "x 0–24, z 0–29", "y0: ..b..", "f11 Bench", "Plain blocks: brick")),
        "invent": ({}, {"task": "Make a garden light", "exists": ["Blue lantern"]},
                   ("Make a garden light", "Blue lantern", "3–14 parts")),
        "play": ({"move": {"do": "defend", "seconds": 2}, "then": "finished"},
                 {"side": "blue", "goal": "east", "where": "Ball is 2 m away."},
                 ("Your side: blue", "east goal", "Ball is 2 m away.")),
        "code": ({"do": "leave"}, {"task": "Read the Python printout", "app": "code",
                                   "program": "print(37)", "typed": ["run testfile"], "monitor": "Output: 37"},
                 ("Read the Python printout", "print(37)", "run testfile", "Output: 37")),
        "linux": ({"do": "leave"}, {"task": "Read the kernel result", "image": JPG,
                                    "linux": {"pc": "leo", "input": "linux", "installed": True, "state": "on",
                                              "freeDisk": 25000, "internet": False, "text": "Linux 6.15.0 lab"}},
                  ("Read the kernel result", "Arch Linux", "25000", "Internet setting: off", "Linux 6.15.0 lab")),
        "cook": ({"put": ["apple"], "seconds": 23, "then": "eat it"},
                 {"pantry": ["apple", "water"], "stock": "2 apples, 1 jug of water"},
                 ("2 apples, 1 jug of water", "5–120")),
        "sky": ({"then": "leave"}, {"sky": "Moon visible, azimuth 160", "up": ["Moon"], "land": ["Clock tower"]},
                ("Moon visible, azimuth 160", "Clock tower", "Sky: Moon")),
        "stroke": ({"then": "give up"}, {"task": "Paint the green hill", "mate": "Nia", "side": "left"},
                   ("Paint the green hill", "Shared board with Nia", "left half")),
        "blocks": ({"then": "give up"}, {"task": "Make a blue arch", "views": "y1 ..b.b.."},
                   ("Make a blue arch", "y1 ..b.b..", "up to 4 placements")),
        "phrase": ({"then": "give up"}, {"task": "Try an original five-beat phrase", "feedback": "Heard 5 beats"},
                   ("Try an original five-beat phrase", "Heard 5 beats")),
        "moves": ({"then": "give up"}, {"task": "Practise the bow", "movement": {"draft": "Tall bow", "mine": ["Quick nod"]}},
                  ("Practise the bow", "Tall bow", "Quick nod", "libraryStatus")),
        "shot": ({"then": "finished", "power": 40, "arc": 45, "aim": 1},
                 {"distance": "2.75", "feedback": "20 cm short"}, ("Distance (m): 2.75", "20 cm short")),
        "step": ({"next": "piano"}, {"options": ["piano", "door"], "spot": "At the wall by the shelf."},
                 ("piano, door", "At the wall by the shelf.")),
        "look": ({"stay": False}, {"spot": "A paper plane went by.", "resting": True},
                 ("A paper plane went by.", "Only stay false ends this rest")),
        "remark": ({}, {"spot": "The rain finally stopped."}, ("The rain finally stopped.",)),
        "note": ({"text": "A note."}, {"plan": "Make hooks tomorrow"}, ("Make hooks tomorrow", "private notebook entry")),
        "line": ({"then": "leave"}, {"peer": "Nia", "members": ["Nia", "Mira"], "language": "Albanian",
                                     "conversation": ["Mira: Put it beside the lamp."], "topic": "New bookcase"},
                 ("New bookcase", "Mira: Put it beside the lamp.", "Fol shqip", "përballë", "Nia, Mira")),
        "reply": ({"say": ""}, {"private": True, "text": "Private synthetic question.", "guidance": "Keep the exact time."},
                  ("Private synthetic question.", "Private channel", "Keep the exact time.")),
        "answer": ({"say": ""}, {"viewer": "Ari", "question": "What are you making?"},
                   ("Ari", "What are you making?")),
        "move": ({"cell": 3}, {"peer": "Nia", "grid": "X 2 3 O 5 6 X O 9", "free": [2, 3, 5, 6, 9]},
                 ("Tic-tac-toe against Nia", "X 2 3 O 5 6 X O 9", "2, 3, 5, 6, 9")),
        "togetherReply": ({"refuse": True}, {"invitation": {"from": "Nia", "what": "clap in rhythm", "clock": "10:20:01",
                                                         "with": ["Ari"], "beats": [0, 2.5, 5]}},
                          ("clap in rhythm", "10:20:01", "0, 2.5, 5", "Ari")),
        "togetherReview": ({}, {"moment": {"what": "the last dance", "rows": ["Nia turned before the bell."],
                                          "frames": [{"offset": -1.2, "time": "10:20:01", "image": JPG}]}},
                           ("the last dance", "Nia turned before the bell.", "-1.2 s from the final beat")),
        "memo": ({"keep": ""}, {"from": "Nia", "lines": ["Let us fix the ladder tomorrow."]},
                 ("Nia", "Let us fix the ladder tomorrow.")),
        "condense": ({"entries": ["Checked the roof."]}, {"book": ["The ladder is by the shed.", "Nia helped with the roof."]},
                     ("The ladder is by the shed.", "Nia helped with the roof.")),
        "chapter": ({"past": "I moved the ladder."}, {"until": "Day 2", "rows": ["I put the ladder by the back door."]},
                     ("Day 2", "I put the ladder by the back door.")),
        "review": ({"keep": [], "change": [], "letGo": [], "pages": {}},
                   {"rows": ["I fixed the ladder."], "pages": {"people": ["Nia checked the floor."]}},
                   ("I fixed the ladder.", "Nia checked the floor.")),
    }


def prompt_for(label, room=48000, **extra):
    reply, facts, _ = cases()[label]
    captured = []

    def decide(messages, schema, **options):
        captured.append(messages)
        return deepcopy(reply)

    with patch.object(life, "inference", SimpleNamespace(room=lambda: room, decide=decide)):
        life.think("code" if label == "linux" else label, {**BASE, **facts, **extra})
    assert len(captured) == 1, label
    return captured[0]


def prompt_text(messages):
    return "\n".join(m["content"] if isinstance(m["content"], str) else
                     "\n".join(p["text"] for p in m["content"] if p["type"] == "text") for m in messages)


def seen(label, messages):
    text = prompt_text(messages)
    return sorted(atom for atom in cases()[label][2] if atom.casefold() in text.casefold())


class TurnFacts(unittest.TestCase):
    def test_linux_tools_follow_the_order_and_stay_out_of_the_reusable_prompt(self):
        for room in (4096, 48000):
            for order, command in (("Simulate the circuit", "indicator.py solve led.cir --r 220 -o out.json"),
                                   ("Design a case", "openscad -o case.stl case.scad")):
                with self.subTest(room=room, order=order):
                    messages = prompt_for("linux", room, task=order, source="host", must=True)
                    self.assertIn(command, prompt_text(messages[-1:]))
                    self.assertNotIn(command, prompt_text(messages[:-1]))
                    self.assertNotIn(command, prompt_text(prompt_for("linux", room)))

    def test_shared_contact_counts_once_while_the_order_row_is_active(self):
        self.check_completed_contact(
            "Leo, put your hand on Nia's shoulder.",
            "- offer Nia a shoulder touch: Shared a shoulder touch with Nia",
            "“Shared” confirms one completed contact. Repeat it only if requested.",
            (False, "- offer Nia a shoulder touch: did not work. No shared contact"))

    def test_completed_press_counts_once_while_the_order_row_is_active(self):
        self.check_completed_contact(
            "Leo, press Nia's right hand down once.",
            "- push Nia: Leo pressed Nia’s right hand down. 9.6 N, arm 59.9 mm, body 0.0 mm. "
            "Contact kept (complete). Nia yielded. Feet 2.00/2, stable.",
            "“Contact kept (complete)” confirms one completed press. Repeat it only if requested.",
            (False, "- push Nia: did not work. Nia did not yield."),
            (False, "- push Nia: did not work. Leo pressed Nia’s right hand down. Contact lost (withdrawn)."),
            (True, "- push Nia: Nia held firm: 0.0 cm (10.0 N)."),
            (True, "- wrote in the notebook: Leo pressed Nia’s right hand down. Contact kept (complete)."))

    def test_failed_press_gives_the_next_step_on_the_first_result(self):
        order = "Leo, press down on Nia's hand."
        facts = dict(source="host", must=True, task=order, instruction=order, controls=[],
                     orderRows=[dict(id="j1", text=order, status="active", sourceKind="owner")],
                     explicitPause=True, stepSucceeded=False, contactPeers=["Nia"])
        for room in (4096, 48000):
            for result in ("Nia withdrew.", "Nia did not yield.", "Nia declined contact.",
                           "Contact lost (withdrawn).", "Contact missed (out of reach)."):
                with self.subTest(room=room, result=result):
                    last = "- push Nia: did not work. " + result
                    messages = prompt_for("act", room, **facts, done=[last], feedback=last)
                    now = prompt_text(messages[-1:])
                    self.assertIn(last, now)
                    self.assertNotIn('Example {"do":"push resident"', now)
                    self.assertNotIn('For this order, the pressing', now)
                    self.assertNotIn("confirms one completed press", now)
                    if "out of reach" in result:
                        self.assertRegex(now, r"Step closer.*try once")
                        self.assertNotIn("Accept the refusal", now)
                    else:
                        self.assertRegex(now, r"Accept the refusal.*report")
                        self.assertNotIn("Step closer", now)
                    self.assertNotIn(result, prompt_text(messages[:-1]))
                    # The advice belongs to the failed press only. It was there, and is gone after another step.
                    advice = knowledge.after("pressing", last)
                    self.assertIn("After that result: " + advice, now)
                    later = prompt_text(prompt_for("act", room, **facts, done=[last, "- look at Nia: Looked at Nia"]))
                    self.assertNotIn(advice, later)
                    self.assertNotIn("After that re", later)
            retry = "- push Nia: did not work. Contact missed (out of reach). The retry failed."
            now = prompt_text(prompt_for("act", room, **facts, done=[retry]))
            self.assertIn("Stop and report", now)
            self.assertNotIn("Step closer", now)

    def test_a_failed_press_is_headed_as_a_result_and_only_a_refusal_is_called_one(self):
        order = "Leo, press down on Nia's hand."
        facts = dict(source="host", must=True, task=order, instruction=order, controls=[],
                     orderRows=[dict(id="j1", text=order, status="active", sourceKind="owner")],
                     explicitPause=True, stepSucceeded=False, contactPeers=["Nia"])
        refused = "Leo should stop, accept the refusal and report it."
        # The engine's whole sentence, the catalogue advice that must follow it, and whether somebody refused.
        cases = (
            ("silence", "Nia did not yield. Nia gave no answer, and no answer is not consent. Leo may ask once more or report it.",
             "Silence is no consent and no refusal. Ask once more, or report it. Press only after a yes.", False),
            ("retry after silence", "Nia did not yield. The retry failed. Leo should stop and report it.",
             "Stop and report what happened.", False),
            ("break", "Contact lost (moved apart). The press was interrupted, not refused. "
                      "Leo may try once more with consent when both stand still.",
             "Try once more when both stand still, asking again first, or report it.", False),
            ("retry after a break", "Contact lost (lost footing). The retry failed. Leo should stop and report it.",
             "Stop and report what happened.", False),
            ("reach", "Contact missed (out of reach). Leo should step closer to Nia’s right hand and try once with consent.",
             "Step closer to the raised arm and try once with consent. If that fails, stop and report it.", False),
            ("retry after reach", "Contact missed (out of reach). The retry failed. Leo should stop and report it.",
             "Stop and report that the arm was still out of reach.", False),
            ("refusal", "Nia declined contact. " + refused, "Accept the refusal and report it. Do not push again.", True),
            ("no consent", "Nia did not yield. " + refused,
             "Accept the refusal and report that you had no consent. Do not push again.", True),
            ("withdrawal", "Nia withdrew. " + refused, "Accept the refusal and report it. Do not push again.", True),
            ("withdrawal in contact", "Contact lost (withdrawn). " + refused,
             "Accept the refusal and report that contact stopped. Do not push again.", True),
        )
        advices = {advice for _, _, advice, _ in cases}
        for room in (4096, 48000):
            for name, sentence, advice, is_refusal in cases:
                with self.subTest(room=room, case=name):
                    last = "- push Nia: did not work. " + sentence
                    messages = prompt_for("act", room, **facts, done=[last], feedback=last)
                    now, whole = prompt_text(messages[-1:]), prompt_text(messages)
                    self.assertIn(last, now)
                    self.assertIn("After that result: " + advice, now)
                    self.assertEqual(whole.count("After that result: "), 1)
                    # Never called a refusal by the heading, and no other case's advice beside its own.
                    self.assertNotIn("After that refusal", whole)
                    for other in advices - {advice}:
                        self.assertNotIn(other, whole, other)
                    if is_refusal:
                        self.assertIn("Accept the refusal", now.split("After that result: ")[1])
                        self.assertIn("Do not push again.", now)
                    else:
                        self.assertNotIn("Accept the refusal", whole)
                        self.assertNotIn("accept the refusal", whole)
                        self.assertNotIn("Do not push again", whole)
                    # The order to press is not repeated as an instruction beside the advice.
                    self.assertNotIn('Example {"do":"push resident"', now)
                    self.assertNotIn("For this order, the pressing", now)
                    self.assertNotIn("About the pressing", now)
                    self.assertLessEqual(len(now), 7000)
                    if room == 4096:
                        self.assertLess(len(whole), 7000)
            # Control: without a failed press the same order does bring the topic, so the absences above mean something.
            plain = prompt_text(prompt_for("act", room, **facts))
            self.assertIn("pressing", plain)
            self.assertNotIn("After that result", plain)
            self.assertNotIn("After that refusal", plain)

    def check_completed_contact(self, order, completed, cue, *other_results):
        row = dict(id="j1", text=order, status="active", sourceKind="owner", sourceName="You")
        facts = dict(source="host", must=True, task=order, instruction=order, orderRows=[row],
                     controls=[], explicitPause=True, noWords=True, onlyLooked=False)
        for room in (4096, 48000):
            with self.subTest(room=room):
                messages = prompt_for("act", room, **facts, stepSucceeded=True, done=[completed], feedback=completed)
                now = prompt_text(messages[-1:])
                self.assertIn("Results, latest last:\n" + completed, now)
                self.assertIn('"status": "active"', now)
                self.assertIn(cue, now)
                self.assertIn('If nothing remains, close the active order with {"steps":[],"then":"finished"}.', now)
                self.assertNotIn(cue, prompt_text(messages[:-1]))
                self.assertLessEqual(len(now), 7000)
                if room == 4096:
                    self.assertLess(len(prompt_text(messages)), 7000)

                for ok, last in (*other_results, (True, "- look at Nia: Looked at Nia")):
                    other = prompt_for("act", room, **facts, stepSucceeded=ok, done=[last], feedback=last)
                    self.assertIn(last, prompt_text(other))
                    self.assertNotIn(cue, prompt_text(other))

    def test_press_invitation_explains_one_time_assent_and_separate_stance_choices(self):
        question = "May I press your left forearm away (strength 0.04)?"
        facts = {**BASE, "source": "peer", "from": "Nia", "contactAsk": True, "contactPush": True, "text": question,
                 "contactFacts": ["Leo: muscle tension 0.70 (brace), balance stable."],
                 "contactHint": "Push a raised hand or forearm down or away with a free hand."}
        for room in (4096, 48000):
            with self.subTest(room=room):
                def decide(messages, schema, **options):
                    self.assertEqual(schema["properties"]["answer"]["enum"], ["yes, now", "no"])
                    now = prompt_text(messages[-1:])
                    self.assertIn("Nia asks “" + question + "”", now)
                    self.assertIn(facts["contactFacts"][0], now)
                    self.assertNotIn(facts["contactHint"], now)
                    self.assertNotIn("For this order", now)
                    for cue in ('{"answer":"yes, now"}', '{"answer":"no"}', "once", "contact stance",
                                "stay braced", "brace against pressure", "yield", "withdraw",
                                "Answer now", "toward Nia", "means yes", "means no"):
                        self.assertIn(cue, now)
                    if facts.get("contactPush"):
                        # A brace answers one push; a yield goes on allowing touch, and the way to end it is named.
                        self.assertIn("Choosing brace means yes to this one push.", now)
                        self.assertIn("Choosing yield means yes and keeps allowing Nia’s touch "
                                      "until you later choose neutral or withdraw.", now)
                        self.assertNotIn("yield or brace means yes to this push", now)
                    self.assertNotIn("yes, after this", now)
                    self.assertNotIn(question, prompt_text(messages[:-1]))
                    if room == 4096:
                        self.assertLess(len(prompt_text(messages)), 7000)
                    return {"answer": "yes, now"}

                with patch.object(life, "inference", SimpleNamespace(room=lambda: room, decide=decide)):
                    self.assertEqual(life.think("asked", facts)["answer"], "yes, now")

    def test_press_invitation_allows_one_stance_toward_the_asker_as_the_answer(self):
        import resident
        facts = {**BASE, "source": "peer", "from": "Nia", "contactAsk": True, "contactPush": True,
                 "text": "May I press your right hand down (strength 0.04)?"}
        for mode in ("brace", "yield", "withdraw"):
            step = dict(do="contact stance", who="Nia", mode=mode, tension=.15)

            def decide(messages, schema, **options):
                self.assertTrue(resident._fits({"steps": [step]}, schema))
                self.assertTrue(resident._fits({"answer": "no"}, schema))
                self.assertFalse(resident._fits({"answer": "yes, now", "steps": [step]}, schema))
                self.assertFalse(resident._fits({"steps": [dict(step, who="Leo")]}, schema))
                self.assertFalse(resident._fits({"steps": [dict(step, mode="neutral")]}, schema))
                self.assertFalse(resident._fits({"steps": [step, step]}, schema))
                self.assertFalse(resident._fits({"steps": [dict(do="push resident", who="Nia", part="right hand",
                                                                direction="down", strength=.04)]}, schema))
                return {"steps": [step]}

            with patch.object(life, "inference", SimpleNamespace(room=lambda: 4096, decide=decide)):
                self.assertEqual(life.think("asked", facts)["steps"], [step])

    def test_direct_expression_accepts_decimals_and_keeps_model_facts_in_the_question(self):
        step = dict(do="express", moves=[dict(part="smile", amount=.35), dict(part="unknown_part")],
                    right=dict(shape="peace", at=[.23, 0, .31], fingers=[.4, 0, 0, 1, 1], spread=.62),
                    left="open", look=dict(turn=.2, pitch=-.15), seconds=.8)
        measurements = dict(expressionState="your face: slight smile; right hand: fist; left hand: relaxed",
                            expressionResult="no such part: unknown_part; parts are smile, frown",
                            expressionChoices="steps do express: moves [{part, amount?}]")
        captured = []

        def decide(messages, schema, **options):
            captured.extend(messages)
            return {"steps": [step], "then": "keep going"}

        with patch.object(life, "inference", SimpleNamespace(room=lambda: 4096, decide=decide)):
            answer = life.think("act", {**BASE, **measurements, "task": "Try a look and a hand shape."})
        self.assertEqual(answer["steps"], [step])
        for value in measurements.values():
            self.assertIn(value, prompt_text(captured[-1:]))
            self.assertNotIn(value, prompt_text(captured[:-1]))

    def test_baseline_facts_survive_in_all_thirty_situations(self):
        recorded = json.loads(FIXTURE.read_text(encoding="utf-8"))
        self.assertEqual(len(recorded), 30)
        self.assertEqual(set(recorded), set(cases()))
        for label, before in recorded.items():
            with self.subTest(label=label):
                messages = prompt_for(label)
                self.assertTrue(before["facts"])
                after = set(seen(label, messages))
                self.assertLessEqual(set(before["facts"]), after)
                self.assertEqual(after, set(cases()[label][2]))

    def test_all_turns_share_the_prefix_and_respect_their_limits(self):
        memory = dict(story=["08:00 I sat down."], today=[], past="I made a hat.", pages={"self": "I like paper."})
        ordinary = {"choose", "act", "hear", "line", "reply"}
        for room in (4096, 48000):
            prefix = None
            for label in cases():
                with self.subTest(label=label, room=room):
                    messages = prompt_for(label, room, **memory)
                    self.assertEqual([m["role"] for m in messages], ["system", "user", "user"])
                    frozen = tuple(m["content"].encode("utf-8") for m in messages[:2])
                    prefix = prefix or frozen
                    self.assertEqual(frozen, prefix)
                    guide, page, now = (len(prompt_text([m])) for m in messages)
                    self.assertLessEqual(guide, 9000)
                    self.assertLessEqual(now, 7000 if label in ordinary else 11000)
                    if room == 4096:
                        self.assertLess(guide + page + now, 7000)
                    if label == "linux":
                        self.assertLess(guide + now, 6000)

    def test_a_private_turn_is_told_to_keep_it_quiet_and_an_open_one_is_not(self):
        told = ("Your host told you this in private", "do not say it aloud", "do not repeat or mention it",
                "do not say that you were told something")
        for label in ("hear", "act", "stroke", "code", "blocks", "site", "invent", "phrase", "reply"):
            for room in (4096, 48000):
                with self.subTest(label=label, room=room):
                    now = prompt_text(prompt_for(label, room, private=True, channel="Leo")[2:])
                    for words in told:
                        self.assertIn(words, now)
                    if label != "reply":
                        openly = prompt_text(prompt_for(label, room, private=False, channel="Room"))
                        self.assertIn("Public channel.", openly)
                        self.assertNotIn(told[0], openly)

    def test_full_and_small_prompts_have_clean_text(self):
        # The historic regressions were replacement characters and decoded UTF-8 bytes.
        broken = re.compile(r"[\uFFFD\uD800-\uDFFF\x80-\x9F]|(?:Ã.|Â.|â[€‚]|ï¿½)")
        for label in cases():
            for room in (4096, 48000):
                with self.subTest(label=label, room=room):
                    messages = prompt_for(label, room)
                    self.assertNotRegex(prompt_text(messages), broken)

    def test_context_limit_keeps_whole_words_on_retained_long_lines(self):
        # There are deliberately no word prefixes or suffixes among the names.
        # Cover both whitespace clipping and two-ended excerpts.
        words = [f"qzstart{i:04d}zqend" for i in range(900)]
        row = " ".join(words)
        known = set(words)
        for label in cases():
            for room in (4096, 48000):
                with self.subTest(label=label, room=room):
                    prompt = prompt_text(prompt_for(label, room=room, where=row, feedback=row, story=[row],
                                                    record=row, done=[row], thoughtRecall=row, view=row))
                    fragments = set(re.findall(r"\b(?:qz\w*|\w*zqend)\b", prompt))
                    if label not in ("togetherReply", "togetherReview", "memo", "condense", "chapter", "review"):
                        self.assertTrue(fragments)
                    self.assertLessEqual(fragments, known)


class LongOrder(unittest.TestCase):
    def test_order_survives_memory_pressure_without_entering_the_shared_prefix(self):
        words = ('Turn left. ' + 'Inspect the wall. '*47 + 'Say LavenderOrchid. ' +
                 'Watch the bench. '*57)[:1777] + ' Do not eat the orange.'
        self.assertEqual(len(words), 1800)
        for room, limit in ((2048, 7000), (48000, mind.ACTING)):
            for kind in ('hear', 'act'):
                with self.subTest(kind=kind, room=room):
                    facts = dict(source='host', must=True, channel='Leo', private=True,
                                 persona='Likes quiet places. '*20,
                                 story=['Earlier observation %d. '%i + 'Read the notes. '*10 for i in range(24)],
                                 pages={k: ['Stored fact. '*20] for k in ('people', 'places', 'skills')},
                                 history=['A previous question. '*16]*10,
                                 done=['Consider this other observation. '*30]*8, guidance='A short reminder. '*28)
                    if kind == 'hear':
                        facts['text'] = words
                    else:
                        facts.update(task=words[:300], instruction=words, image=JPG)
                    messages = prompt_for(kind, room, **facts)
                    self.assertLess(len(prompt_text(messages)), limit)
                    self.assertIn('Private channel.', prompt_text(messages[-1:]))
                    self.assertTrue(words in prompt_text(messages[-1:]), 'current order was abbreviated')
                    self.assertNotIn('LavenderOrchid', prompt_text(messages[:-1]))
                    self.assertNotIn('LavenderOrchid', prompt_text(prompt_for('hear', room)))


    def test_private_order_with_saved_source_and_recent_measurement(self):
        words = ('Turn left. ' + 'Inspect the wall. '*47 + 'Say LavenderOrchid. ' +
                 'Watch the bench. '*57)[:1777] + ' Do not eat the orange.'
        for room, limit in ((2048, 7000), (48000, 10500)):
            for kind in ('code', 'linux'):
                with self.subTest(room=room, kind=kind):
                    facts = dict(source='host', must=True, private=True, channel='Leo',
                                 instruction=words, task=words[:300], persona='Likes quiet places. '*20,
                                 story=['Earlier observation %d. '%i + 'Read the notes. '*10 for i in range(24)],
                                 pages={k: ['Stored fact. '*20] for k in ('people', 'places', 'skills')},
                                 history=['A previous question. '*16]*10,
                                 done=['Consider this other observation. '*30]*8, guidance='A short reminder. '*28)
                    if kind == 'code':
                        facts.update(app='code', linux={'input': 'egg'}, computer={'seated': True},
                                     file='canary.py', typed=['a'*90]*3,
                                     program='first_line = 1\n' + 'print(1)\n'*650 + 'last_line = 2',
                                     monitor='Current measurement ' + 'x'*570)
                    messages = prompt_for(kind, room, **facts)
                    body = prompt_text(messages[-1:])
                    self.assertLess(len(prompt_text(messages)), limit)
                    self.assertTrue(words in body and 'Private channel.' in body and 'do not say it aloud' in body)
                    self.assertNotIn('LavenderOrchid', prompt_text(messages[:-1]))
                    if kind == 'linux':
                        self.assertLess(len(prompt_text(messages[:1])) + len(body), 6000)
                    else:
                        self.assertTrue('Current output: Current measurement' in body)
                        self.assertRegex(body, r'Current program canary\.py:\nfirst_line = 1\n(?:print\(1\)\n)*'
                                               r'\[partial view\]\n(?:print\(1\)\n)*last_line = 2')
                    self.assertNotIn('LavenderOrchid', prompt_text(prompt_for('hear', room)))


if __name__ == "__main__":
    unittest.main()
