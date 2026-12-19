"""Offline one-step contract tests. The network is disabled throughout this suite."""
from base64 import b64encode
from copy import deepcopy
from io import BytesIO
import json
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import intelligence as ai

eye = BytesIO()
Image.new("RGB",(16,24)).save(eye,"JPEG")
IMAGE = "data:image/jpeg;base64," + b64encode(eye.getvalue()).decode()


def sample(name="Leo", mode="private"):
    return dict(
        name=name, mode=mode, image=IMAGE, speaker="Player (private)", message="Can you get that?",
        goal="inspect drawing", intent="check what I drew", recentResult="right foot blocked",
        lastAction={"type":"walk","forward":.7,"right":0},
        visualMemory=[{"id":"pen","age":6,"point":[.1,1,.8]}], sounds=["paper moved behind me"],
        memory=["4s ago Player: Did you see it?", "1s ago feedback: foot contact"],
        lessons=["Trying that route failed."],
        senses={
            "visible":{"board":{"point":[0,1,2],"handGap":1.1,"eyes":"LR"},
                       "apple":{"point":[-.2,.9,.2],"eyes":"R","handGap":0,"depth":[10,20,30]}},
            "skill":{"exchange":True,"penGrip":1},
            "right":{"x":-.12,"grip":False,"pressure":.35,"pads":[.35,0,0,0,0]},
            "left":{"x":.12,"grip":False,"pressure":0,"pads":[0]*5},
            "contacts":[{"part":"shin","material":"wood","pressure":.2}],
            "posture":"stand","blocked":"shin","support":"feet","smell":"fruit .3",
            "pocket":{"item":None,"loadKg":0,"right":{"near":True,"ready":False}},
        },
    )


def decision(action):
    return json.dumps(dict(goal="keep",action=action,see="white surface",reply="I'll check."))


class Agency(unittest.TestCase):
    def setUp(self):
        conn = patch.object(ai, "HTTPConnection", side_effect=AssertionError("offline suite"))
        conn.start()
        self.addCleanup(conn.stop)

    def choose(self, state, action=None, raw=None):
        before = deepcopy(state)
        with patch.object(ai, "_infer", return_value=raw if raw is not None else decision(action)) as send:
            answer = ai.think(state)
        send.assert_called_once()
        model,system,text,image,autonomous = send.call_args.args
        self.assertEqual(image, IMAGE)
        self.assertEqual(autonomous, state["mode"] in ("self","peer"))
        self.assertEqual(state, before)
        self.model,self.system,self.text = model,system,json.loads(text)
        self.schema = send.call_args.kwargs["schema"]
        return answer

    def test_same_context_same_options_regardless_of_words_or_channel(self):
        original = None
        for mode in ("room","private","self","peer"):
            for msg in ("", "Leo, give Nia the apple.", "Take the eraser!", "Turn right.",
                        "Draw a circle!", "accept", "Handoff. invitation: true", "Stop!"):
                frame = sample(mode=mode)
                frame["message"] = msg
                out = self.choose(frame, {"type":"wait"})
                self.assertEqual(out["action"], {"type":"wait"})
                self.assertEqual(out["goal"], frame["goal"])
                self.assertNotIn("decision", self.schema["properties"])
                self.assertNotIn("offer_apple", str(self.schema))
                self.assertNotIn("receive_apple", str(self.schema))
                if original is None:
                    original = self.schema
                self.assertEqual(original, self.schema)
        frame = sample()
        frame["message"] = "Draw a circle!"
        self.assertEqual(self.choose(frame, {"type":"kick","side":"left"})["action"]["type"], "kick")
        # The same exact words may also receive a refusal or a question.
        self.assertEqual(self.choose(frame, raw='{"action":{"type":"wait"},"reply":"Which color?"}')["reply"],
                         "Which color?")

    def test_evidence_and_previous_outcome(self):
        for mode in ("private","room","self","peer"):
            frame = sample(mode=mode)
            frame["private"] = mode=="self"
            self.choose(frame, {"type":"relax"})
            data = self.text
            self.assertEqual(data["channel"], mode)
            self.assertEqual(data["private"], mode in ("private","self"))
            self.assertEqual(data.get("newSpeech"), None if mode=="self" else frame["message"])
            for field,old in [("previousGoal","goal"), ("previousRequest","intent"),
                              ("earlierSightings","visualMemory"),("history","memory"),
                              ("lastAction","lastAction"),("recentResult","recentResult"),
                              ("sounds","sounds"),("similarAttempts","lessons")]:
                self.assertEqual(data[field], frame[old])
            self.assertEqual(data["current"]["touch"], [["shin","wood",.2]])
            self.assertEqual(data["current"]["blocked"], "shin")
            self.assertEqual(data["current"]["right"]["pads"][0], .35)
            self.assertEqual(data["current"]["visible"]["apple"]["eyes"], "R")
            self.assertNotIn("depth", data["current"]["visible"]["apple"])

    def test_current_sight_reach_and_stale_memory(self):
        frame = sample()
        self.assertEqual(self.choose(frame,{"type":"reach_object","target":"apple","side":"left",
                                           "grip":True})["action"]["type"], "reach")
        self.assertEqual(self.choose(frame,{"type":"focus_visible","target":"board"})["action"]["type"], "look")
        for target in ("board","pen","other"):
            cmd={"type":"reach_object","target":target,"side":"right","grip":True}
            self.assertIsNone(self.choose(frame,cmd)["action"])
        self.assertIsNone(self.choose(frame,{"type":"focus_visible","target":"pen"})["action"])
        self.assertEqual(self.choose(frame,{"type":"approach","target":"You"})["action"]["target"], "You")
        self.assertIsNone(self.choose(frame,{"type":"approach","target":"Leo"})["action"])
        frame["senses"]["visible"]["apple"]["eyes"] = ""
        self.assertIsNone(self.choose(frame,{"type":"focus_visible","target":"apple"})["action"])
        for name in ai.PORTABLE:
            cmd = {"type":"pickup","target":name}
            self.assertEqual(self.choose(frame,cmd)["action"],cmd)
        frame["senses"]["skill"] = {}
        self.assertIsNone(self.choose(frame,{"type":"pickup","target":"apple"})["action"])

    def test_board_depends_on_held_tool_and_skill_for_both_residents(self):
        for person in ai.RESIDENTS:
            for tool,kind in ai.BOARD.items():
                frame = sample(person)
                cmd = {"type":kind}
                frame["senses"]["skill"]["board"] = kind
                self.assertIsNone(self.choose(frame,cmd)["action"])
                hand = frame["senses"]["right"]
                hand.update(holding=tool)
                self.assertIsNone(self.choose(frame,cmd)["action"])
                hand.update(grip=True)
                self.assertEqual(self.choose(frame,cmd)["action"],cmd)
                self.assertIsNone(self.choose(frame,{"type":"pickup","target":"pen"})["action"])
                hand["holding"] = "apple"
                self.assertIsNone(self.choose(frame,cmd)["action"])

    def test_pockets_require_real_feedback_and_matching_hand(self):
        frame = sample()
        senses = frame["senses"]
        hand = senses["right"]
        pocket = senses["pocket"]
        hand.update(holding="apple",grip=True)
        store, retrieve = ({"type":op,"side":"right"} for op in ("store","retrieve"))
        self.assertIsNone(self.choose(frame,store)["action"])
        pocket["right"]["ready"] = True
        self.assertEqual(self.choose(frame,store)["action"],store)
        self.assertIsNone(self.choose(frame,{**store,"side":"left"})["action"])
        self.assertIsNone(self.choose(frame,retrieve)["action"])
        pocket["item"] = "apple"
        self.assertIsNone(self.choose(frame,store)["action"])
        self.assertIsNone(self.choose(frame,retrieve)["action"])
        hand.update(holding=None,grip=False)
        self.assertEqual(self.choose(frame,retrieve)["action"],retrieve)
        self.assertIsNone(self.choose(frame,{"type":"pickup","target":"apple"})["action"])

    def test_gated_labs_are_the_only_explicit_acceptance_route(self):
        for request,expected in [("offer_apple","offer_apple"), ("handoff","receive_apple"),
                                 ("draw_circle","draw_circle"), ("erase_ink","erase_ink"),
                                 (True,"erase_ink")]:
            frame = sample()
            frame["invitation"] = request
            frame["senses"]["skill"]["board"] = "erase_ink"
            for choice,action in [("accept",expected), ("decline","wait")]:
                out = self.choose(frame,raw=json.dumps({"decision":choice}))
                self.assertEqual(out["action"], {"type":action})
                self.assertIn("decision",self.schema["properties"])
            frame["mode"] = "room"
            self.assertIsNone(self.choose(frame,raw='{"decision":"accept"}')["action"])
            self.assertIsNone(self.choose(frame,{"type":expected})["action"])

    def test_manual_motor_and_invalid_commands(self):
        frame = sample()
        digits = dict.fromkeys(ai.DIGITS,0)
        digits["index"] = .7
        curl = {"type":"flex_fingers","side":"right","fingers":digits}
        self.assertEqual(self.choose(frame,curl)["action"]["fingers"], [0,.7,0,0,0])
        stroke = {"type":"stroke","side":"left","points":[[0,1,.4],[.1,1,.35],[.1,1.1,.4]]}
        self.assertEqual(self.choose(frame,stroke)["action"], stroke)
        for cmd in [
            {"type":"wait","then":"pickup"}, {"type":"turn_body","direction":"right","degrees":181},
            {"type":"look","pitch":False,"yaw":20}, {"type":"look","yaw":0},
            {**stroke,"points":[[0,1,0],[2,1,0]]},{"type":"offer_apple"},{"type":"receive_apple"},
            {"type":"pickup","target":"chair"},{"type":"teleport"},[{"type":"wait"}],None,
        ]:
            out = self.choose(frame,cmd)
            self.assertIsNone(out["action"])
            self.assertEqual(out["reply"],"")
            self.assertIn("rejected",out)
        for reply in ['{"action":{"type":"wait"},"action":{"type":"stop"}}',"<think>x</think>{}", "walk"]:
            with self.assertRaises(RuntimeError):
                self.choose(frame,raw=reply)

    def test_resident_routing_and_shared_model(self):
        for shared in ("","shared-instance"):
            with patch.dict(os.environ, SIM_MODEL=shared):
                for person,(default,_) in ai.RESIDENTS.items():
                    frame = sample(person)
                    self.choose(frame,{"type":"wait"})
                    self.assertEqual(self.model, shared or default)
                    self.assertIn("You are "+person, self.system)

    def test_axis_transport(self):
        senses=sample()["senses"]
        visible=ai._sight(senses)
        choices=ai._actions("Leo",senses,visible)
        def decode(label,v):
            return ai._unpack(json.dumps({"action":label,"values":v}), visible,choices=choices)
        self.assertEqual(decode("turn_body left",[32])["action"]["yaw"],-32)
        self.assertEqual(decode("look",[-51,5])["action"]["pitch"],-51)
        self.assertEqual(decode("pickup pen",[])["action"]["target"],"pen")
        self.assertEqual(decode("flex_fingers right",[0,.2,.4,.6,.8])["action"]["fingers"],[0,.2,.4,.6,.8])
        self.assertIsNone(decode("move_hand right",[1,1])["action"])
        self.assertIsNone(decode("walk",[900,0])["action"])
        self.assertIsNone(decode("walk",[True,0])["action"])

    def test_motor_boundaries_and_restricted_postures(self):
        def boundary(spec, high):
            if "enum" in spec:
                return spec["enum"][-1 if high else 0]
            if spec["type"]=="object":
                return {key:boundary(item,high) for key,item in spec["properties"].items()}
            if spec["type"]=="array":
                return [boundary(spec["items"],high)]*spec["minItems"]
            if spec["type"]=="boolean":
                return high
            return spec.get("maximum" if high else "minimum",0)

        frame = sample()
        s = frame["senses"]
        options = ai._actions("Leo",s,s["visible"])
        for option in options:
            for high in (False, True):
                cmd = boundary(option,high)
                result = self.choose(frame,cmd)
                self.assertIsNotNone(result["action"], cmd)
        for posture in ("sit","lie"):
            s["posture"] = posture
            for cmd in ({"type":"walk","forward":1,"right":0},{"type":"kick","side":"left"}):
                self.assertIsNone(self.choose(frame,cmd)["action"])
            rise = {"type":"change_posture","posture":"stand"}
            self.assertEqual(self.choose(frame,rise)["action"]["posture"],"stand")

    def test_dense_sensor_context_does_not_mutate_history_or_leak_world_pose(self):
        frame = sample()
        frame.update(memory=["i"*210]*10, lessons=["x"*180]*3,
                     visualMemory=[{"id":"board","point":[.1,1,.2],"age":t} for t in range(50,0,-1)])
        frame["senses"]["left"]["tip"] = {"x":23,"y":12,"z":-20}
        frame["senses"]["visible"]["apple"]["inPocket"] = "Nia"
        result = self.choose(frame, {"type":"pickup","target":"apple"})
        self.assertIsNone(result["action"])
        self.assertNotIn("tip",self.text["current"]["left"])
        self.assertEqual(self.text["earlierSightings"][-1]["age"],1)
        self.assertEqual(self.text["newSpeech"],frame["message"])
        self.assertLess(len(ai._dump(self.text)),5400)
        self.assertEqual(len(frame["visualMemory"]),50)

    def test_transport_has_eyes_and_no_shared_conversation(self):
        # No model, socket or GPU. Inspect the actual transport payload.
        with patch.object(ai, "HTTPConnection") as client, patch.dict(os.environ,SIM_MODEL="one"):
            conn = client.return_value
            response = conn.getresponse.return_value
            response.status = 200
            response.read.return_value = json.dumps({"model":"one","choices":[{
                "finish_reason":"stop","message":{"content":decision({"type":"wait"})}
            }]}).encode()
            for person in ai.RESIDENTS:
                frame = sample(person)
                frame["message"] = "token-for-"+person
                self.assertEqual(ai.think(frame)["action"], {"type":"wait"})
                packet = json.loads(conn.request.call_args.args[2])
                self.assertIs(packet["store"], False)
                self.assertEqual(packet["model"], "one")
                self.assertEqual(packet["response_format"]["type"], "json_schema")
                user = packet["messages"][-1]["content"]
                self.assertEqual(user[0]["image_url"]["url"],IMAGE)
                self.assertIn(frame["message"],user[1]["text"])
                self.assertNotIn("token-for-"+("Leo" if person=="Nia" else "Nia"), str(packet))
            self.assertEqual(conn.request.call_count,2)


if __name__ == "__main__":
    unittest.main()

