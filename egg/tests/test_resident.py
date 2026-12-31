"""Offline contract tests. No model discovery, worker, saved world or server."""
import copy
import json
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import patch

EGG = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(EGG))
import act
import express
import hands
import mind
import resident

fake = SimpleNamespace()
with patch.dict(sys.modules, inference=fake):
    import life

BASE = dict(agency=2, name="Leo", peer="Nia", cast=["Nia"], persona="curious", people=["Nia", "You"],
            source="self", options=["draw", "nothing"], places=["computer", "piano"], small=["pen"], usable=["switch"],
            activityNames={"draw": "draw", "rest": "nothing"}, targetsByActivity={"draw": ["board:a"], "rest": ["bench"]},
            kinds=["wood"], plain=["wood"], free=[1, 3, 7], grid="1 O 3 X X O 7 O X", pantry=["apple"], stock="1 apple",
            attention=dict(targets=[dict(id="thing:pen", label="pen"), dict(id="page:1", label="more")], focus="thing:pen",
                           detail=["A blue cap"], fringe=["A sound"], interrupts=[dict(id="sound:1", at=50, text="clunk")],
                           working=["A thought", "", "", ""]), **{"from": "Nia"})
PICTURE = "data:image/jpeg;base64,AA=="
PART = dict(name="shell", shape="ball", at=[1, 1, 1], size=[2, 2, 2], tilt=[0, 0, 0], color="red", moves="still", axis="x", glow=False)
VALID = {
    "hear": dict(kind="yes", task="wait", steps=[dict(do="wait", seconds=4)], when="after", finished=True),
    "act": dict(steps=[dict(do="look", at="piano")], then="finished"),
    "choose": {"do": "draw", "with": "alone", "target": "board:a", "posture": "keep"},
    "asked": dict(answer="yes, now"), "site": dict(then="finished", place=[], title="Mine"),
    "invent": dict(name="Mine", size="hand", does=["light"], speed=1, tone=5, parts=[dict(PART) for _ in range(3)]),
    "play": dict(move=dict(do="defend", seconds=2), then="finished"), "code": dict(do="leave"),
    "cook": dict(put=["apple"], seconds=30, then="eat it"), "sky": dict(then="leave"),
    "stroke": dict(strokes=[dict(part="sky", color="blue", brush=2, tool="marker", hand="line", points=[[2, 2], [3, 3]])], then="finished"),
    "blocks": dict(blocks=[{"part": "post", "color": "wood", "from": [0, 0, 0], "to": [0, 1, 0]}], then="finished"),
    "phrase": dict(notes=["rest 1"], bpm=90, then="finished"),
    "moves": dict(see="I am standing.", moves=[dict(name="Lift", keys=[dict(t=.8, values=dict(leftElbow=45))])], then="finished"),
    "shot": dict(aim=0, power=40, arc=45, then="finished"), "step": dict(next="draw"), "look": dict(stay=True),
    "remark": {}, "line": dict(then="leave"), "note": dict(text="My own note."),
    "reply": {}, "answer": {}, "move": dict(cell=3),
}


class ResidentTest(unittest.TestCase):
    def setUp(self):
        self.calls = []
        self.room = 4096
        self.mock = patch.object(life, "inference", SimpleNamespace(room=lambda: self.room, decide=self.decide))
        self.mock.start()
        self.addCleanup(self.mock.stop)

    def decide(self, messages, schema, **options):
        self.calls.append((messages, schema, options))
        return self.raw

    def turn(self, kind, raw, **extra):
        self.raw = raw
        ctx = {**BASE, **extra}
        if kind == "hear" and "source" not in extra:
            ctx["source"] = "host"
        before = copy.deepcopy((ctx, raw))
        count = len(self.calls)
        r = life.think(kind, ctx)
        self.assertEqual(len(self.calls), count + 1)
        self.assertEqual((ctx, raw), before)
        json.dumps(r, allow_nan=False)
        return r

    def test_site_block_is_the_residents_unmodified_command(self):
        command = dict(op="design", name="Clay", form="slab", material="brick", color="#c58040")
        context = dict(kit="Tray empty.", blockForms=["slab", "carved", "custom"])
        r = self.turn("site", dict(block=command, see="No stack.", then="keep going"), **context)
        self.assertEqual(json.loads(r["program"]), command)
        self.assertEqual((r["place"], r["shapes"], r["press"]), ([], [], []))
        self.assertNotIn("block", r)
        with self.assertRaises(ValueError):
            act.checked("site", context, dict(block=command, program="print(1)"), None)

    def test_talk_explicit_exit_does_not_start_work(self):
        r = self.turn("line", dict(say="Mirupafshim!", then="leave"), language="Albanian")
        self.assertEqual(r["then"], "finished")
        self.assertEqual(r["say"], "Mirupafshim!")
        self.assertNotIn("steps", r)
        self.assertIn("përballë", str(self.calls[-1][0]))

    def test_bracketed_leave_is_explicit_but_plain_words_are_not(self):
        r = self.turn("line", dict(say="Mirupafshim! [leave]"), language="Albanian")
        self.assertEqual((r["then"], r["say"]), ("finished", "Mirupafshim!"))
        r = self.turn("line", dict(say="I will leave after I look at computer."), language="Albanian")
        self.assertEqual(r["say"], "I will leave after I look at computer.")
        self.assertNotIn("then", r)

    def test_desk_leads_with_work_and_keeps_speech_optional(self):
        for desk in (dict(app="code"), dict(linux=dict(input="linux", pc="leo", state="on")),
                     dict(workshop=dict(rev=4, summary="Desk"))):
            with self.subTest(desk=desk):
                result = self.turn("code", dict(do="leave"), told="I found the cause.", **desk)
                self.assertFalse(result["say"])
                messages, schema, _ = self.calls[-1]
                self.assertIn("Usually omit say", messages[-1]["content"])
                self.assertIn("Give others time", messages[-1]["content"])
                branches = schema["anyOf"]
                self.assertNotIn("say", branches[0]["required"])
                for branch in branches:
                    keys = list(branch["properties"])
                    for action in ("do", "ops", "sheet", "steps"):
                        if action in keys:
                            self.assertLess(keys.index(action), keys.index("say"))
                self.assertTrue(any(resident._fits(dict(say="Which file?"), b) for b in branches))
        line = "The file wouldn't open. Is there another copy?"
        self.assertEqual(self.turn("code", dict(do="leave", say=line), must=True, source="host")["say"], line)
        self.turn("code", dict(do="leave"), muted=True)
        self.assertTrue(all("say" not in b["properties"] for b in self.calls[-1][1]["anyOf"]))

    def test_ask_and_peer_have_context_and_can_pass(self):
        history = ["Host: Which side of the river did you mean?", "Leo: The one by the willow."]
        result = self.turn("hear", dict(answer="Right under the branches."), free=True,
                           text="Where exactly?", history=history)
        self.assertEqual(result["reply"], "Right under the branches.")
        prompt = self.calls[-1][0][-1]["content"]
        self.assertIn("Listen to what", prompt)
        self.assertIn(history[0], prompt)
        self.assertIn("Where exactly?", prompt)
        self.assertFalse(self.turn("line", dict(then="listen"), conversation=["Nia: Can we sit here?"])["say"])
        self.assertIn("Can we sit here?", self.calls[-1][0][-1]["content"])
        self.assertEqual(self.turn("asked", dict(answer="no"), text="Join me?")["answer"], "no")

    def test_chat_guidance_reaches_native_line_and_free_hear(self):
        remark = "My drawing looks like a potato."
        for self.room in (4096, 48000):
            with self.subTest(room=self.room, kind="line"):
                transcript = ["Leo: How did yours turn out?", "Nia: " + remark]
                result = self.turn("line", dict(then="listen"), members=["Leo", "Nia"], conversation=transcript)
                self.assertFalse(result["say"])
                prompt = self.calls[-1][0][-1]["content"]
                self.assertIn(resident.CONVERSATION, prompt)
                self.assertLess(prompt.index(transcript[-1]), prompt.index('"I" and "my" belong to the speaker'))
            with self.subTest(room=self.room, kind="hear"):
                self.turn("hear", dict(mind="pass"), free=True, text=remark)
                prompt = self.calls[-1][0][-1]["content"]
                self.assertIn(resident.CONVERSATION, prompt)
                self.assertIn(remark, prompt)

    def test_overflow_keeps_words_whole_and_checks_the_entire_line(self):
        words = "blue " * 63 + "watercolour"
        self.assertEqual(self.turn("reply", dict(say=words))["say"], words[:314] + "…")
        self.assertFalse(self.turn("reply", dict(say=words + " https://example.com"))["say"])

    def test_editor_reports_output_and_preserves_the_file_on_leave(self):
        r = self.turn("code", dict(do="leave"), program="print(7)", app="code", monitor="Finished. Output 7.")
        self.assertEqual(r["do"], "leave")
        self.assertFalse(r["program"])
        self.assertIn("Finished. Output 7.", str(self.calls[-1][0]))

    def test_sheet_uses_checked_workshop_path_and_stable_prefix(self):
        sheet = "new solid Lens; ball body .1 .2 .1; test; save"
        screen = dict(rev=4, summary="Desk")
        heads = []
        for person in ("Leo", "Nia"):
            r = self.turn("code", dict(sheet=sheet), name=person, workshop=screen, persona="Maker " + person)
            self.assertEqual(r["workshop"], dict(rev=4, ops=[dict(op="sheet", text=sheet)]))
            messages, schema, _ = self.calls[-1]
            self.assertIn(["sheet"], [option["required"] for option in schema["anyOf"]])
            heads.append(messages[0]["content"])
            self.assertIn("You are " + person + ".", heads[-1])
            self.assertNotIn("Machine editor", heads[-1])
            self.assertIn("Machine editor", messages[-1]["content"])
        self.assertNotEqual(*heads)
        r = self.turn("code", dict(sheet=sheet, mind="think inspect it"), workshop=screen)
        self.assertEqual(r["think"], "inspect it")
        self.assertEqual(r["workshop"]["ops"][0]["text"], sheet)
        profile = [[0, 0], [.04, .05], [0, .1]]
        r = self.turn("code", dict(saveTurn="Bead", profile=profile), workshop=screen)
        self.assertEqual(r["workshop"]["ops"][1]["points"], profile)
        self.assertEqual(r["workshop"]["ops"][-1]["name"], "Bead")
        with self.assertRaises(ValueError):
            self.turn("code", dict(sheet=sheet, do="run"), workshop=screen)
        self.assertIn("could not be used", str(self.calls[-1][0]))
        with self.assertRaises(ValueError):
            self.turn("code", dict(sheet=sheet))

    def test_only_reachable_controls_can_be_selected(self):
        target = dict(thing="t2", part="joy", kind="joystick")
        step = dict(do="control", thing="t2", part="joy", value=dict(x=-0.2, y=1))
        raw = dict(steps=[step], then="finished")
        self.assertEqual(self.turn("act", raw, controls=[target])["steps"], [step])
        self.assertIn("t2.joy", str(self.calls[-1][0]))
        with self.assertRaises(ValueError):
            self.turn("act", raw, controls=[])
        with self.assertRaises(ValueError):
            self.turn("act", dict(steps=[{**step, "value": dict(x=0, y=2)}], then="finished"), controls=[target])

    def test_stop_needs_something_to_stop(self):
        stop = dict(kind="stop", reply="Right. Flip the levers.")
        self.assertEqual(self.turn("hear", stop, must=True, text="Stop that", doing="drawing")["kind"], "stop")
        self.assertIn('"kind":"stop"', str(self.calls[-1][0]))
        with self.assertRaises(ValueError):
            self.turn("hear", stop, must=True, text="Switch on the lamps")
        self.assertNotIn('"kind":"stop"', str(self.calls[-1][0]))
        self.assertEqual(self.turn("hear", dict(kind="talk", reply="No."), must=True, text="Switch on the lamps")["reply"], "No.")

    def test_using_a_lever_explains_the_step_that_moves_it(self):
        rows = [dict(thing="t10", part="lever", kind="lever", at=0, fresh=True), dict(thing="t2", part="joy", kind="joystick")]
        use = lambda what: self.turn("act", dict(steps=[dict(do="use", what=what, at="nothing")], then="finished"), controls=rows)
        for what, form in (("t10.lever lever", '{"do":"control","thing":"t10","part":"lever","value":1}'), ("lever", '"part":"lever"'), ("t2.joy", '"value":{"x":0,"y":1}')):
            with self.assertRaises(ValueError) as problem:
                use(what)
            self.assertIn(form, str(problem.exception))
            self.assertIn("could not be used", str(self.calls[-1][0]))  # They were asked again and could choose.
        self.assertEqual(use("switch")["steps"][0]["do"], "use")
        self.assertIn("nobody has moved it yet", str(self.calls[-1][0]))

    def test_normal_controls_and_silent_cues_on_every_kind(self):
        self.assertEqual(set(VALID), set(resident.KINDS))
        for kind, sample in VALID.items():
            with self.subTest(kind=kind):
                key = "reply" if kind == "hear" else "say"
                r = self.turn(kind, {**sample, key: "[smile] Hi [quieter, left hand up] there."})
                self.assertEqual(r[key], "Hi there.")
                self.assertEqual([cue["at"] for cue in r["express"]], ["start", 2])
                self.assertTrue(r["tone"])
                self.assertNotIn("mode", r)
                if kind == "invent":
                    self.assertEqual(r["gadgetTone"], 5)
                schema = self.calls[-1][1]
                self.assertEqual(schema["required"], ["kind"] if kind == "hear" else ["steps", "then"] if kind == "act" else ["answer"] if kind == "asked" else [])
                self.assertNotIn("express", schema["properties"])
                self.assertNotIn("gesture", schema["properties"])
                self.assertNotIn("mind", schema["properties"])
                self.assertIn("wait", schema["properties"])
                self.assertIn("note", schema["properties"])
                self.assertIn("focus", schema["properties"])
                for slot in (dict(note="1 Check the roof"), dict(mind="remember 1 Check the roof")):
                    written = self.turn(kind, slot)
                    self.assertEqual(written["mode"], "attend")
                    self.assertEqual(written["edits"], [dict(slot=0,text="Check the roof")])
                together = self.turn(kind, {**sample, key:"Hi.", "note":"2 Check the roof"})
                self.assertNotIn("mode", together)
                self.assertEqual(together["edits"], [dict(slot=1,text="Check the roof")])
                self.assertTrue(resident._fits(dict(wait="pass"), schema))
                self.assertEqual(self.turn(kind, dict(wait="later 7"))["seconds"], 7)
                self.assertEqual(self.turn(kind, dict(wait="keep going"))["mode"], "attend")
                for wait in ("eyes at computer", "focus computer", "look at computer", "eyes look computer"):
                    self.assertEqual(self.turn(kind, dict(wait=wait))["edits"], [dict(eyes="look computer")])
                empty = self.turn(kind, {})
                self.assertEqual(empty["mode"], "pass")
                self.assertEqual(empty["say"], "")
                cue = self.turn(kind, {key: "[shake head]"})
                self.assertEqual(cue["say"], "")
                self.assertTrue(cue["express"])
                for cmd in ("pass", "decline", "think Check units", "later 600", "help use", "attend"):
                    out = self.turn(kind, dict(mind=cmd, focus="thing:pen"))
                    self.assertEqual(out["mode"], cmd.split()[0])
                    self.assertEqual(out["edits"], [{"focus": "thing:pen"}])
                    self.assertEqual(out["say"], "")
                    self.assertEqual(out["seconds"], 600 if cmd == "later 600" else 0)
                self.assertEqual(self.turn(kind, {key: "[nod]", "mind": "decline"})["mode"], "decline")

    def test_context_size_identity_history_and_prompt_order(self):
        prefixes = {}
        for room in (4096, 12999, 13000, 48000):
            self.room = room
            for picture in (True, False):
                self.turn("hear", dict(mind="pass"), text="What causes tides?", image=PICTURE, vision=picture,
                          history=["The earlier question"], story=["history " + str(n) + " waves" * 60 for n in range(190)],
                          guidance="Ask about a lighthouse", feedback="Test failure", plan="Check the coast", private=True)
                messages, schema, options = self.calls[-1]
                self.assertEqual([m["role"] for m in messages], ["system", "user", "user"])
                head, page, body = [m["content"] for m in messages]
                prefix = (head.encode(), page.encode())
                self.assertEqual(prefixes.setdefault(room, prefix), prefix)
                for expected in ("Leo", "knowledge", "silence", "refus", "waiting", "host Order",
                                 "go", "start", "brackets"):
                    self.assertIn(expected.casefold(), head.casefold())
                self.assertNotIn(act.SITE[:60], head)
                self.assertNotIn(hands.DRAW[:60], head)
                self.assertNotIn(act.CODE[:60], head)
                for transient in ("What causes tides?", "Private channel", "Ask about a lighthouse", "Check the coast"):
                    self.assertNotIn(transient, head + page)
                self.assertIn("history 189", page)
                self.assertNotIn("history 0 ", page)
                if picture:
                    self.assertEqual([p["image_url"]["url"] for p in body if p["type"] == "image_url"], [PICTURE])
                    self.assertEqual(body[-1]["type"], "text")
                    body = "\n".join(p["text"] for p in body if p["type"] == "text")
                else:
                    self.assertIsInstance(body, str)
                    self.assertNotIn("history 0 ", body)
                for word in ("Nia", "Private channel", "suggestion", "Ask about a lighthouse", "What causes tides?",
                             "The earlier question", "A blue cap", "A thought", "A sound", "clunk", "Test failure",
                             "Check the coast"):
                    self.assertIn(word, body)
                if room == 4096:
                    self.assertLess(len(head) + len(page) + len(body), 7000)
        self.turn("choose", {})
        self.assertLessEqual(self.calls[-1][2]["tokens"], 240)

    def test_explicit_permission_and_counts(self):
        accepted = dict(kind="yes", steps=[dict(do="jump", times=3)], when="after", finished=True, reply="")
        r = self.turn("hear", accepted, text="Say why then do it now.")
        self.assertEqual((r["kind"], r["when"], r["finished"]), ("yes", "after", True))
        ordered = {**accepted, "kind": "order"}
        for extra in ({}, {"source": "viewer", "must": True}, {"source": "peer", "must": True}, {"must": False, "free": True}):
            with self.assertRaises(ValueError):
                self.turn("hear", ordered, text="Order: jump 3 times", **extra)
        out = self.turn("hear", ordered, must=True)
        self.assertEqual(out["steps"][0]["times"], 3)
        self.assertEqual(self.turn("hear", dict(mind="help jump"), must=True)["mode"], "help")
        self.assertEqual(self.turn("hear", dict(kind="cannot"), must=True)["kind"], "cannot")
        with self.assertRaises(ValueError):
            self.turn("asked", dict(answer="yes, now"), orderActive=True)
        with self.assertRaises(ValueError):
            self.turn("asked", dict(answer="yes, after this"), offer=True)
        with self.assertRaises(ValueError):
            self.turn("act", dict(steps=[dict(do="ask", who="Nia", text="anything")], then="finished"), private=True)
        self.assertEqual(self.turn("reply", dict(say=""), private=True)["say"], "")

    def test_explicit_rest_and_targeted_invitation(self):
        r = self.turn("choose", dict(do="nothing", minutes=0, posture="keep"))
        self.assertEqual(r["minutes"], 0)
        self.assertIn("open-ended", self.calls[-1][0][-1]["content"])
        self.assertIs(self.turn("look", dict(stay=False), resting=True)["stay"], False)
        self.assertNotIn("stay", self.turn("look", {}, resting=True))
        r = self.turn("choose", dict(wish=1, accept=True, target="board:a"), wishKinds=["draw"], wishIds=[1])
        self.assertNotIn("do", r)
        with self.assertRaises(ValueError):
            self.turn("choose", dict(wish=1, accept=True, target="bench"), wishKinds=["draw"], wishIds=[1])
        with self.assertRaises(ValueError):
            self.turn("asked", dict(answer="yes, after this"), pair=True)

    def test_desk_shows_what_was_typed_and_whole_help(self):
        self.room = 48000
        help_text = "recipe words " * 80 + "alloys at the end"
        for screen in ({"rev": 0, "summary": "No open design."}, None):
            c = dict(app="workshop" if screen else "code", typed=["open app workshop", "run help material (3 times)"], feedback=help_text)
            self.turn("code", dict(do="leave"), **c, **({"workshop": screen} if screen else {}))
            text = self.calls[-1][0][-1]["content"]
            self.assertIn("You already typed at this desk, latest last:\nopen app workshop\nrun help material (3 times)", text)
            if screen:
                self.assertIn(help_text, text)

    def test_small_context_limits_and_disabled_senses(self):
        for kind in ("site", "code", "hear"):
            self.turn(kind, {}, story=["History " * 75] * 300, history=["quote " * 60] * 8, book=["entry " * 60] * 40,
                      done=["reading " * 120] * 18, program="print(1)\n" * 500, view="b.. " * 3000,
                      image=PICTURE, vision=False, near=["hidden color"], heard=["hidden words"],
                      text="Which one?", subject="A private question", feedback="Last measured value was 3.",
                      eyeLine="Measured eye facts. " * 30)
            m, _, options = self.calls[-1]
            text = m[-1]["content"]
            self.assertLess(sum(len(message["content"]) for message in m), 7000)
            self.assertLessEqual(options["tokens"], 900)
            self.assertNotIn("hidden", text)
            self.assertIn("Last measured value was 3.", text)
            self.assertIn("Current eye facts:", text)
            self.assertIn("A private question", text)
            self.assertIn("Which one?" if kind == "hear" else "[partial view]", text)

    def test_self_written_memory_and_followup(self):
        plan = self.turn("code", dict(mind="think Check the index", focus="page:1"))
        self.assertEqual(plan["edits"], [dict(focus="page:1")])
        out = self.turn("code", dict(mind="remember 4 Index starts at 0.", do="run", program="print(values[0])"),
                        subject="Find the first value", feedback="IndexError: out of range", plan=plan["text"], help="run")
        body = self.calls[-1][0][-1]["content"]
        for word in ("Find the first value", "IndexError: out of range", "Check the index", "6000"):
            self.assertIn(word, body)
        self.assertEqual(out["edits"], [dict(slot=3, text="Index starts at 0.")])
        self.assertEqual(self.turn("code", dict(mind="remember 1", focus=""))["edits"], [dict(focus=""), dict(slot=0, text="")])
        self.assertEqual(self.turn("code", dict(do="leave"), turn=0)["do"], "leave")
        self.assertEqual(self.turn("act", dict(steps=[], then="stop"), turn=0)["then"], "stop")
        r = self.turn("choose", dict(feeling=""))
        self.assertNotIn("thought", r)
        self.assertNotIn("goal", r)
        self.assertNotIn("do", r)

    def test_a_note_of_two_lines_is_kept_as_one(self):
        self.assertEqual(self.turn("choose", dict(mind="remember 1 hi\nthere"))["edits"], [dict(slot=0, text="hi there")])

    def test_invalid_fields_and_bounds(self):
        for raw in (dict(focus="unknown"), dict(focus=None), dict(mind="remember 5 hi"), dict(mind="remember 0"),
                    dict(mind="later 1801"),
                    dict(mind="later -1"), dict(mind="help"), dict(mind="pass", do="draw"),
                    dict(edits=[]), dict(expo="bogus"), dict(do="draw", target="bench"),
                    dict(do="draw", posture="lie"), dict(minutes=True), {"with": "You"}, dict(must=True)):
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                self.turn("choose", raw)
        for step in (dict(do="jump", times=0), dict(do="take", what="book"), dict(do="turn", degrees=700),
                     dict(do="start", activity="draw", together="alone", target="bench")):
            with self.assertRaises(ValueError):
                self.turn("act", dict(steps=[step], then="finished"))
        self.assertEqual(self.turn("act", dict(steps=[dict(do="go", to="piano")], then="finished"))["steps"][0]["to"], "piano")
        go = next(row for row in act.steps_schema(BASE, listed=True)["anyOf"]
                  if row["properties"]["do"].get("enum") == ["go"])
        self.assertIn("piano", go["properties"]["to"]["enum"])
        with self.assertRaises(ValueError):
            self.turn("move", dict(cell=2))
        with self.assertRaises(ValueError):
            self.turn("act", dict(steps=[dict(do="take", what="pen")], then="finished"), full=True)

    def test_work_is_a_piece_an_end_or_a_thought_never_only_words(self):
        for kind in resident._MAIN:
            with self.subTest(kind=kind):
                piece = {"then": "finished", "press": [1, 2, 3]} if kind == "site" else VALID[kind]
                piece = {"see": "Empty.", **piece} if kind in ("site", "stroke", "blocks") else piece
                self.turn(kind, {**piece, "say": "Hi."})
                ways = self.calls[-1][1]["anyOf"]
                self.assertTrue(all(way["required"] for way in ways))
                for way in ways:
                    keys = list(way["properties"])
                    if "say" in keys:
                        for operation in set(resident._MAIN[kind]).intersection(keys):
                            self.assertLess(keys.index("say"), keys.index(operation))
                self.assertTrue(any(resident._fits({**piece, "say": "Hi."}, way) for way in ways))
                self.assertFalse(any(resident._fits({"say": "I draw now."}, way) for way in ways))
                self.assertTrue(any(resident._fits({"wait": "pass"}, way) for way in ways))
                self.turn(kind, piece, considered=True)
                self.assertFalse(any(resident._fits({"note": "1 goal"}, way)
                                     for way in self.calls[-1][1]["anyOf"]))
                self.turn(kind, {**piece, "say": "Hi."}, plan="Start low.")
                self.assertFalse(any(resident._fits({"mind": "think Again."}, way) for way in self.calls[-1][1]["anyOf"]))
        self.turn("stroke", dict(then="give up"))
        self.assertTrue(any(resident._fits(dict(then="give up"), way) for way in self.calls[-1][1]["anyOf"]))
        # An answer that opens with then can still draw, also on a blank sheet.
        mark = VALID["stroke"]["strokes"]
        for state in (dict(marks=0), dict(marks=5), {}):
            self.turn("stroke", dict(then="give up"), **state)
            ways = [w for w in self.calls[-1][1]["anyOf"] if next(iter(w["properties"])) == "then" and "strokes" in w["required"]]
            self.assertEqual(len(ways), 1)
            for word in ("keep going", "finished"):
                self.assertTrue(resident._fits(dict(then=word, strokes=mark), ways[0]))
                self.assertFalse(resident._fits(dict(then=word, strokes=[]), ways[0]))
            self.assertFalse(resident._fits(dict(then="give up", strokes=mark), ways[0]))
        self.turn("choose", dict(do="nothing"))
        self.assertTrue(any(resident._fits(dict(do="nothing"), way) for way in self.calls[-1][1]["anyOf"]))

    def test_move_keys_report_invalid_units_before_dispatch(self):
        for bad in ([dict(t=0, values=dict(left=[120, 30, 20]))],
                    [dict(t=1, values=dict(soft=.2))],
                    [dict(t=1, values=dict(headYaw=1)), dict(t=0, values=dict(headYaw=3))]):
            with self.assertRaises(ValueError):
                self.turn("moves", dict(see="Standing", moves=[dict(name="Test", keys=bad)], then="keep going"))

    def test_only_available_move_commands_are_offered(self):
        piece = VALID["moves"]
        for state, can_keep in ((dict(draft=None, mine=[], lessons=[]), False),
                                (dict(draft="Lift", mine=[], lessons=[]), True)):
            self.turn("moves", piece, movement=state)
            schema = self.calls[-1][1]
            self.assertTrue(resident._fits(piece, schema))
            def offered(cmd):
                return resident._fits(dict(see="Standing", moves=[cmd], then="finished"), schema)
            self.assertEqual(offered(dict(cmd="keep", name="Lift", replace=False)), can_keep)
            self.assertFalse(offered(dict(cmd="play", name="Lift")))

    def test_move_choices_include_measured_state_and_keep_work_separate_from_stopping(self):
        piece = VALID["moves"]
        state = dict(mine=["Lift"], last="Left palm missed by 0.12 m.", beat=dict(bpm=None))
        for self.room in (4096, 13000):
            r = self.turn("moves", piece, movement=state)
            self.assertEqual(r["moves"], piece["moves"])
            messages, schema, _ = self.calls[-1]
            self.assertIn(state["last"], str(messages))
            ways = schema["anyOf"]
            def fits(value):
                return any(resident._fits(value, way) for way in ways)
            self.assertTrue(fits(dict(then="give up")))
            self.assertTrue(fits(dict(then="finished")))
            self.assertTrue(fits(dict(see="Done.", moves=[dict(cmd="keep", name="Lift", replace=False)], then="finished")))
            self.assertFalse(fits(dict(see="", moves=piece["moves"] * 2, then="finished")))
            self.assertFalse(fits(dict(moves=piece["moves"], then="keep going")))
            self.assertFalse(fits(dict(see="", moves=[dict(move="freeze", tenths=8)], then="finished")))

    def test_instructions_and_silence_labels_are_never_spoken(self):
        self.assertTrue(resident._recited(mind.TRUTH.split(". ", 1)[0] + "."))
        self.assertTrue(resident._recited("Okay. No need to announce plans, describe the scene or fill a pause."))
        self.assertFalse(resident._recited("I am a simulated resident, and I like it here."))
        for label in ("nothing", "none", "silence"):
            self.assertEqual(str(life._said(dict(name="Leo", agency=2), label)), "")
        for real in ("Nothing.", "Nothing much, you?", "None of them.", "no"):
            self.assertEqual(str(life._said(dict(name="Leo", agency=2), real)), real)

    def test_a_whole_answer_to_the_host_speaks_each_sentence_once(self):
        c = {**BASE, "source": "host", "must": True, "text": "go draw"}
        steps = [dict(do="say", text="Piano. E mirë."), dict(do="start", activity="draw", idea="calm", target="board:a")]
        for reply, spoken in (("[smile] Piano, e mirë!", ""), ("Coming.", "Coming.")):
            raw = dict(kind="order", reply=reply, steps=steps, finished=True)
            out = resident.turn("hear", dict(c), "", lambda *a, **o: raw, lambda t: life._said(c, t))
            self.assertEqual(str(out["reply"]), spoken)
            self.assertEqual([s["do"] for s in out["steps"]], ["say", "start"])
        self.assertTrue(out["steps"][0]["text"])

    def test_the_same_sentence_twice_in_one_plan_is_spoken_once(self):
        say = dict(do="say", text="Fine. Drawing.")
        self.assertEqual(resident._once(dict(reply="Fine, drawing!", steps=[say]))["reply"], "")
        self.assertEqual(resident._once(dict(reply="Okay.", steps=[say]))["reply"], "Okay.")
        self.assertEqual(resident._once(dict(kind="talk", reply="Hello.")), dict(kind="talk", reply="Hello."))

    def test_small_slips_lose_nothing(self):
        r = self.turn("phrase", dict(mind="keep going"))
        self.assertEqual((r["mode"], r["text"]), ("think", "keep going"))
        r = self.turn("choose", dict(mind="remember 3 " + "word " * 30))
        self.assertLessEqual(len(r["edits"][0]["text"]), 120)
        r = self.turn("choose", dict(say="[smile] Hi. " * 20))
        self.assertIn("everything after bracket 14", r["unknown"])
        self.assertNotIn("[", r["say"])
        r = self.turn("choose", {"mind": "think Something calm.", "do": "draw", "with": "alone"})
        self.assertEqual((r["do"], r["thought"]), ("draw", "Something calm."))
        r = self.turn("choose", dict(do="nothing", target="board:a"), targetsByActivity={"draw": ["board:a"]})
        self.assertNotIn("target", r)
        self.assertEqual(self.turn("hear", dict(kind="talk", mind="later 60"))["mode"], "later")

    def test_an_answer_that_cannot_work_is_told_and_chosen_again(self):
        answers = [dict(do="draw", target="bench"), dict(do="nothing")]
        self.mock.stop()
        def decide(messages, schema, **options):
            self.calls.append((messages, schema, options))
            return answers.pop(0)
        with patch.object(life, "inference", SimpleNamespace(room=lambda: 4096, decide=decide)):
            r = life.think("choose", dict(BASE))
        self.mock.start()
        self.assertEqual(r["do"], "nothing")
        self.assertIn("draw has no target bench. Its targets: board:a.", self.calls[-1][0][-1]["content"])

    def test_an_answer_that_is_too_long_is_told_and_chosen_again(self):
        from inference import TooLong
        self.mock.stop()
        def decide(messages, schema, **options):
            self.calls.append((messages, schema, options))
            if len(self.calls) == 1:
                raise TooLong("Model output exceeded this turn’s budget.")
            return dict(do="nothing")
        with patch.object(life, "inference", SimpleNamespace(room=lambda: 4096, decide=decide)):
            r = life.think("choose", dict(BASE))
        self.mock.start()
        self.assertEqual(r["do"], "nothing")
        self.assertEqual(len(self.calls), 2)
        self.assertIn("Your answer reached the limit of", self.calls[-1][0][-1]["content"])

    def test_steps_cues_and_stream_filter(self):
        steps = [dict(do="say", text="Tell me more. [brows up] Now?"), dict(do="say", text="[nod]"),
                 dict(do="start", activity="draw", together="Nia", target="board:a", posture="keep")]
        r = self.turn("act", dict(steps=steps, then="finished"))
        self.assertEqual(r["steps"][0]["text"], "Tell me more. Now?")
        self.assertEqual(r["steps"][0]["express"][0]["at"], 4)
        self.assertEqual(r["steps"][1]["text"], "")
        self.assertTrue(r["steps"][1]["express"])
        self.assertEqual(r["steps"][2]["target"], "board:a")
        self.assertEqual(r["then"], "finished")
        self.assertEqual(self.turn("answer", dict(say="Visit https://example.com"))["say"], "")
        self.assertTrue(self.turn("choose", dict(say="[not a movement]"))["unknown"])
        self.assertEqual(self.turn("answer", dict(mind="pass", say="How about apples?"))["say"], "How about apples?")

    def test_an_answer_names_what_is_known_about_the_viewer(self):
        ask = dict(viewer="Ana", question="and now?")
        self.turn("answer", dict(say="Hello."), **ask)
        self.assertNotIn("Earlier from this viewer name", str(self.calls[-1][0]))
        self.turn("answer", dict(say="Hello."), known="1 time before; asked “do you dream?”.", **ask)
        self.assertIn("Earlier from this viewer name: 1 time before; asked “do you dream?”.", self.calls[-1][0][-1]["content"])

    def test_help_is_read_only_and_tracks_available_operations(self):
        for key, detail, extra, checks in (
            ("thing:pen", "pen is in your right hand.", dict(heldNames=["pen"], holding=True, small=[]), ("right hand", "give", "throw", "power=10–100", "examine")),
            ("thing:place:computer", "computer is in use by Nia.", dict(helpName="computer"), ("in use", "start activity=computer", "free")),
            ("thing:part:1,2,3", "switch is unpowered.", dict(helpName="switch"), ("unpowered", "use (what=switch")),
            ("run", "", dict(feedback="NameError: undefined variable"), ("NameError", "6000", "run")),
            ("missing", "", {}, ("Unavailable or unknown id",)),
        ):
            c = {**BASE, "help": key, "helpByTarget": {key: detail}, **extra}
            before = copy.deepcopy(c)
            text = resident.help_for(c, key)
            self.assertEqual(c, before)
            for token in checks:
                self.assertIn(token, text)
        self.assertIn("Both hands are full", resident.help_for({**BASE, "full": True}, "take"))
        self.assertIn("-360", resident.help_for(BASE, "turn"))
        self.assertIn("degrees", resident.help_for(BASE, "turn"))

    def test_workshop_contract_and_absence(self):
        calls = []
        def fields(c):
            calls.append(("fields", c))
            return hands.obj(ops=hands.some(hands.obj(op=hands.one(["test", "nothing", "refuse", "leave"])), 0, 6), say=hands.words(150))
        def parse(raw, c):
            calls.append(("parse", c))
            return {**raw, "rev": c["rev"]}
        adapter = SimpleNamespace(fields=fields, parse=parse, RULES="TEST WORKBENCH")
        context = dict(rev=77, kind="solid", summary="A live draft.")
        with patch.object(resident, "make", adapter):
            out = self.turn("code", dict(ops=[dict(op="test")], say="[nod]"), workshop=context)
            self.assertEqual(out["workshop"], {"rev": 77, "ops": [dict(op="test")]})
            self.assertEqual(calls, [("fields", context), ("parse", context)])
            current = self.calls[-1][0][-1]["content"]
            self.assertIn("TEST WORKBENCH", current)
            self.assertIn("A live draft.", current)
            self.assertTrue(out["express"])
            for op in ("nothing", "leave", "refuse"):
                out = self.turn("code", dict(ops=[dict(op=op)]), workshop=context)
                self.assertNotIn("workshop", out)
            with self.assertRaises(ValueError):
                self.turn("code", dict(ops=[], do="run"), workshop=context)
            with self.assertRaises(ValueError):
                self.turn("choose", dict(ops=[]), workshop=context)
        with patch.object(resident, "make", None):
            self.turn("code", dict(do="leave"), workshop=context)
            self.assertIn("operation parser is missing", str(self.calls[-1][0]))
            self.assertNotIn("ops", self.calls[-1][1]["properties"])
            self.turn("code", dict(do="leave"), workError="Workshop unavailable. Missing revision.")
            self.assertIn("Missing revision", str(self.calls[-1][0]))
            with self.assertRaises(ValueError):
                self.turn("code", dict(ops=[]))

    @unittest.skipUnless(resident.make, "Team 5 workshop absent")
    def test_installed_workshop(self):
        out = self.turn("code", dict(ops=[dict(op="test")], say="[nod]"), workshop=dict(rev=42, kind="solid", summary="Box."))
        self.assertEqual(out["workshop"], {"rev": 42, "ops": [{"op": "test"}]})
        self.assertTrue(out["express"])

    def test_internal_memory_has_no_controls(self):
        for kind, r in (("chapter", dict(past="My memories")), ("memo", dict(keep="")), ("condense", dict(entries=["One"]))):
            self.assertEqual(self.turn(kind, r, book=["Some text"]), r)
            self.assertNotIn("mind", self.calls[-1][1]["properties"])


if __name__ == "__main__":
    unittest.main()
