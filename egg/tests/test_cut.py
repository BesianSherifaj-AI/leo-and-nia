"""Cut answers and incremental editor packets. No actual inference."""
import json
from pathlib import Path
import sys
import time
import unittest
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import act, inference, life, streaming


class CutTest(unittest.TestCase):
    def think(self, kind, text, finish="length", **ctx):
        self.pieces=[]
        server=inference._Studio("fake","test","test",1,48000,False,False,seen=time.monotonic())
        def answer(path,payload,timeout,draft=None):
            if draft:
                for end in range(1,len(text)+1):
                    if draft(text[:end]):
                        break
            return dict(choices=[dict(message=dict(content=text),finish_reason=finish)])
        with patch.object(inference,"_server",server),patch.object(server,"request",side_effect=answer):
            return life.think(kind,dict(name="Leo",agency=2,channel="Room",**ctx),self.pieces.append)

    def test_closed_entries_only(self):
        for field in ["parts","blocks","place","ops","moves","remove","shapes","unshape","notes","steps","strokes"]:
            item = {"d":'M 0 1 L 2 3 " } ]', "group":[{"d":"x"}]}
            draft = '{"'+field+'":['+json.dumps(item)+',{"d":"half'
            result=streaming.partial(draft)
            self.assertEqual(result[field],[item])
            self.assertEqual(result.cut,dict(field=field,count=1))
        self.assertIsNone(streaming.partial('{"note":"{\\"steps\\":[{}]}'))
        self.assertIsNone(streaming.partial('{"strokes":[{"d":"half'))
        poses=streaming.partial('{"steps":[{"do":"body","poses":[{"tenths":4},{"tenths":')
        self.assertEqual(poses["steps"],[dict(do="body",poses=[dict(tenths=4)])])
        self.assertEqual(poses.cut["field"],"poses")

    def test_recovery_reaches_the_normal_checker(self):
        r=self.think("act",'{"steps":[{"do":"jump","times":1},{"do":"jump"')
        self.assertEqual(r["steps"],[dict(do="jump",times=1)])
        self.assertNotIn("then",r)
        r=self.think("phrase",'{"bpm":92,"notes":["rest 1","rest')
        self.assertEqual(r["notes"],["rest 1"])
        r=self.think("blocks",'{"blocks":[{"part":"leg","color":"wood","from":[0,0,0],"to":[0,1,0]},')
        self.assertEqual(len(r["blocks"]),1)
        r=self.think("act",'{"steps":[{"do":"jump","times":5000},')
        self.assertEqual(r["mode"],"attend")
        self.assertNotIn("steps",r)

    def test_a_repaired_cut_answer_says_what_arrived(self):
        # life.js reads cut.count and cut.field for the receipt. Repair only knows that the text was cut.
        cases=[("act",'{steps:[{do:"jump",times:1},{do:"jump"',"stop",dict(field="steps",count=1)),
               ("act",'{"steps":[{"do":"jump"',"length",dict(field="steps",count=0)),
               ("phrase",'{bpm:92,notes:["rest 1","rest 1","rest',"stop",dict(field="notes",count=2)),
               ("answer",'{"say":"Hello there.","mind":"pa',"stop",dict(field="fields",count=1))]
        for kind,text,finish,cut in cases:
            with self.subTest(text=text):
                self.assertEqual(self.think(kind,text,finish)["cut"],cut)

    def test_first_marks_stream_once_and_no_unfinished_mark_is_sent(self):
        draft='{"see":"blank","strokes":[{"d":"M1 1L9 9"},{"d":"M10 10L12 12"},{"d":"M50'
        r=self.think("stroke",draft,studio="board",must=True,source="host")
        self.assertEqual([p["stroke"] for p in self.pieces],r["strokes"])
        self.assertEqual([p["index"] for p in self.pieces],[0,1])
        self.assertEqual(r["cut"],dict(count=2,field="strokes"))
        self.assertNotIn("then",r)

    def test_cut_pose_and_site_lists_are_checked_and_do_not_close(self):
        pose = {name:rule["enum"][0] for name,rule in act.POSE.items() if name not in ("right_arm","left_arm")}
        pose["tenths"]=6
        draft='{"steps":[{"do":"body","poses":['+json.dumps(pose)+',{"legs":"ju'
        result=self.think("act",draft)
        self.assertEqual(result["steps"],[{"do":"body","poses":[pose]}])
        self.assertEqual(result["cut"],dict(field="poses",count=1))
        place={"part":"base","kind":"stone","from":[0,0,0],"to":[1,0,1],"facing":"north","data":0,"hollow":False}
        result=self.think("site",'{"see":"ground","then":"finished","place":['+json.dumps(place)+',{"part":',kinds=["stone"])
        self.assertEqual(result["place"],[place])
        self.assertNotIn("then",result)

    def test_only_explicit_playback_streams(self):
        for action in ("write","play","studio","append"):
            draft=json.dumps(dict(action=action,abc="K:C\nz8 | z8 |",then="finished"))
            self.think("phrase",draft,"stop")
            self.assertEqual([p["bars"] for p in self.pieces],[1,2] if action in ("play","studio") else [])

    def test_streamed_music_keeps_performance_and_route(self):
        options=dict(action="studio",bar=2,swing=.7,tempo=84,touch=.6,device="radio",radio="room")
        self.think("phrase",json.dumps(dict(**options,abc="K:C\nZ | E8 |",then="finished")),"stop")
        self.assertTrue(self.pieces)
        for k,v in options.items():
            self.assertEqual(self.pieces[-1]["score"][k],v)

    def test_layered_performance_waits_for_the_accompaniment(self):
        abc="K:C\nV:a instrument=piano\nC8 |\nV:b instrument=bass\nC,8 |\nV:a\nz8 |"
        self.think("phrase",json.dumps(dict(action="studio",abc=abc,then="finished")),"stop")
        self.assertEqual([(p["bars"],p["voices"]) for p in self.pieces],[(2,2),(3,2)])
        self.assertTrue(self.pieces[0]["score"]["abc"].endswith("C,8 |"))
        self.think("phrase",json.dumps(dict(action="studio",then="give up",abc=abc)),"stop")
        self.assertFalse(self.pieces)

if __name__=="__main__":
    unittest.main()
