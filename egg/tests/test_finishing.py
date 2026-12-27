"""Production decision forms with recorded or synthetic inputs only."""
import json
from pathlib import Path
import subprocess
import sys
import threading
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT/'egg'))
import ability_music
import express
import inference
import resident
import resident_rows


class FinishingTests(unittest.TestCase):
    def turn(self, kind, answers, **context):
        self.calls = []
        replies = iter(answers)
        def decide(system, text, schema, **options):
            self.calls.append((system, text, schema))
            return next(replies)
        return resident.turn(kind, dict(name="Leo", source="host", must=True, agency=2, **context),
                             "", decide, express.read)

    def test_actual_offer_and_receipt(self):
        c = dict(available=["music", "draw", "rest"], attention={}, text="Will you play?",
                 wordsOnly="I will do it.", people=["Nia"], places=["table"])
        answer = self.turn("hear", [dict(kind="talk", reply="")], **c)
        head, text, schema = self.calls[0]
        self.assertIn("No work started", text)
        self.assertNotIn("computer →", text)
        self.assertTrue(resident._fits(dict(answer="yes"),schema))
        words = self.turn("hear", [dict(answer="I feel ready.")], **c)
        self.assertEqual((words["reply"], words["steps"], words["finished"]), ("I feel ready.", [], True))
        self.assertFalse(resident._fits(dict(kind="order",steps=[],finished=True),schema))
        self.assertTrue(resident._fits(dict(kind="talk",reply=""),schema))
        self.assertEqual(answer["steps"], [])
        self.assertFalse(resident._fits(dict(kind="order",steps=[dict(do="start",activity="computer")],finished=True),schema))

    def test_two_missing_references_get_a_fresh_answer(self):
        missing = dict(kind="order",steps=[dict(do="examine",what="sprinkler")],finished=True)
        response = self.turn("hear", [missing, missing, dict(kind="cannot")], places=["computer"])
        self.assertEqual(len(self.calls), 3)
        self.assertIn("No such target", self.calls[2][1])
        self.assertEqual(response["steps"], [])

    def test_blank_and_partial_pages(self):
        row = dict(see="Blank.", strokes=[dict(d="circle 4 4 3"),dict(d="M1 2L3 4",width=88),
                                            dict(d="M4 4L5 6")],then="finished")
        result = self.turn("stroke",[row],marks=0,studio="Blank board.")
        self.assertEqual(result["strokes"],row["strokes"][::2])
        self.assertIn("stroke 2: width", result["skipped"][0])
        schema=self.calls[0][2]
        self.assertFalse(resident._fits(dict(then="finished"),schema))
        self.assertTrue(resident._fits(dict(then="give up"),schema))

    def test_rows_round_trip_through_the_real_player(self):
        raw = dict(action="studio", rows="piano F#4 1 1; F4 2 1; C4 4.5 1; drums C2 1 0.5", then="finished")
        result = self.turn("phrase",[raw])
        self.assertTrue(resident._fits(raw,self.calls[0][2]))
        self.assertFalse(resident._fits(dict(raw,abc="C8 |"),self.calls[0][2]))
        self.assertIn("2 bars of 4 beats", result["barCount"])
        src = """import {parseABC} from './egg/web/notes.js'
import {readFileSync} from 'node:fs'
const score=parseABC(readFileSync(0,'utf8'))
console.log(JSON.stringify([score.bars.length,score.notes.map(q=>q[1]),score.notes.map(q=>q[4])]))"""
        data = subprocess.check_output(["node","--input-type=module","-e",src],cwd=ROOT,text=True,input=result["abc"])
        bars,pitches,voices=json.loads(data)
        self.assertEqual(bars,2)
        self.assertEqual(sorted(pitches),[36,60,65,66])
        self.assertEqual(set(voices),{"piano","drums"})
        for row in ["flute A4 1.1 1","piano X 1 2","piano C4 0 1","bass C3 65 1"]:
            with self.assertRaisesRegex(ValueError, "Row 1"):
                resident_rows.score(row,ability_music.INSTRUMENTS)

    def test_private_lesson_and_pause(self):
        r=self.turn("code",[dict(wait="pause",lesson="The sensor pin needs power.",nextStep="Test again.")])
        self.assertEqual((r["mode"],r["nextStep"],r["lesson"]),("pause","Test again.","The sensor pin needs power."))
        r=self.turn("act",[dict(wait="pass")],private=True)
        self.assertNotIn("lesson",self.calls[0][2]["properties"])

    def test_attachments_are_explicit_and_plain_text_stays_text(self):
        request = {"steps":[{"do":"phone","recipient":"You","photo":3},
                            {"do":"phone","command":"send You photo 3"}],"then":"keep going"}
        result = self.turn("act",[request],phone="Album 3",cast=["Nia"])
        self.assertEqual([s["command"] for s in result["steps"]],["photo You 3","send You photo 3"])

    def test_ride_takes_a_vehicle_and_coordinates_have_their_own_fields(self):
        self.turn("hear",[dict(kind="talk")],rides=["Tide electric"],available=[])
        items = self.calls[0][2]["properties"]["steps"]["items"]
        self.assertTrue(resident._fits(dict(do="ride",what="Tide electric"),items))
        self.assertFalse(resident._fits(dict(do="ride",what="drive to 0,36"),items))
        self.turn("act",[dict(steps=[],then="stop")],riding="Tide electric",available=[])
        self.assertIn("separate numbers", self.calls[0][1])
        items = self.calls[0][2]["properties"]["steps"]["items"]
        self.assertTrue(resident._fits(dict(do="drive",x=0,z=36,kmh=10,style="careful"),items))

    def test_desktop_edits_and_current_window(self):
        result = self.turn("code",[dict(do="replace",oldText="x=3",newText="x=8")],
                           app="games",program="x=3",computer={})
        self.assertEqual(result["program"],"x=3\n---\nx=8")
        schema = self.calls[0][2]
        self.assertFalse(resident._fits(dict(do="open app",name="games"),schema))
        self.assertTrue(resident._fits(dict(do="open app",name="files"),schema))
        self.assertTrue(resident._fits(dict(do="open app",name="games",program="/close"),schema))
        self.assertTrue(resident._fits({},dict(type="object",properties={})))

    def test_cancelling_with_steps_gets_a_choice_instead_of_dropping_them(self):
        conflict=dict(steps=[dict(do="phone",command="messages")],then="stop")
        answer=self.turn("act",[conflict,dict(steps=[],then="stop")],phone="Messages")
        self.assertEqual(len(self.calls),2)
        self.assertIn("Stopping discards",self.calls[1][1])
        self.assertFalse(resident._fits(conflict,self.calls[0][2]))
        self.assertEqual(answer["steps"],[])

    def test_twenty_requests_have_a_turn_with_four_slots(self):
        gate=inference._Gate()
        accepted=[]
        # Occupy the four slots to create a real queue without timed sleeps.
        for rank in (2,2,2,0):
            gate.enter(rank,4,1)
        def enter(i):
            rank=6 if i%2 else 2
            gate.enter(rank,4,10)
            accepted.append(i)
            gate.leave(rank)
        threads=[threading.Thread(target=enter,args=(i,)) for i in range(20)]
        for t in threads:
            t.start()
        gate.leave(0)
        for _ in range(3):
            gate.leave(2)
        for t in threads:
            t.join(10)
        self.assertEqual(sorted(accepted), list(range(20)))
        self.assertEqual((gate.busy,gate.line),(0,[]))


if __name__ == "__main__":
    unittest.main()

