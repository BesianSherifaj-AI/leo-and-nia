"""Offline integration of the current bracket interface with real speech turns."""
import json
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

EGG = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(EGG))
with patch.object(Path, "home", return_value=EGG), patch("shutil.which", return_value=None):
    import inference
    import life
import express


class Offline:
    sees, slots = False, 1

    def alive(self):
        return True

    def request(self, path, body, timeout):
        self.path, self.body = path, body
        return {"choices": [{"message": {"content": json.dumps(self.answer)}}]}


class Controls(unittest.TestCase):
    def turn(self, text, **facts):
        fake = self.offline = Offline()
        fake.answer = {"say": text}
        ctx = dict(name="Leo", agency=2, cast=["Nia"], peer="Nia", text="Hello.", **facts)
        with patch.object(inference, "_server", fake), patch.object(inference, "room", return_value=48000):
            return life.think("reply", ctx)

    def test_strict_inference(self):
        reply = self.turn("[left brow up] Hello, [wink] Nia.")
        self.assertEqual(reply["say"], "Hello, Nia.")
        self.assertEqual([c["at"] for c in reply["express"]], ["start", 2])
        self.assertEqual(self.offline.path, "/v1/chat/completions")
        request = self.offline.body
        self.assertIn('help expression', request["messages"][0]["content"])
        self.assertIn("brackets", request["messages"][0]["content"].casefold())
        self.turn("", help="expression")
        self.assertIn(express.RULES, self.offline.body["messages"][-1]["content"])
        response = request["response_format"]
        self.assertEqual(response["type"], "json_schema")
        self.assertTrue(response["json_schema"]["strict"])
        schema = response["json_schema"]["schema"]
        self.assertIs(schema["additionalProperties"], False)
        self.assertIn("say", schema["properties"])
        self.assertNotIn("express", schema["properties"])
        self.assertNotIn("tone", schema["properties"])
        try:
            from jsonschema import Draft202012Validator
        except ImportError:
            return
        Draft202012Validator.check_schema(schema)
        validator = Draft202012Validator(schema)
        validator.validate(self.offline.answer)
        self.assertFalse(validator.is_valid({"say": "", "express": []}))

    def test_options(self):
        for text in ("", "I might laugh or cry.", "I decline."):
            reply = self.turn(text)
            self.assertEqual(reply["say"], text)
            self.assertNotIn("express", reply)
            self.assertNotIn("tone", reply)
        self.assertEqual(self.turn("[steady gaze, left brow up]")["say"], "")
        result = self.turn("[both hands out palm up, quieter] Yes.")
        self.assertEqual(result["tone"], [{"volume": 45}])
        hand = next(c for c in result["express"] if c["right"])
        self.assertLess(hand["left"][0]["at"][0], hand["right"][0]["at"][0])

    def test_words(self):
        line = express.read("🪶 — hello, don't-stop. [left brow up] 東京 [pause 0.4s] ٣")
        self.assertEqual(line.express[0]["at"], 3)
        self.assertIn({"at": 4, "ms": 400}, line.tone)

    def test_bad_choices(self):
        row = self.turn("[invent an invisible muscle] Hello.")
        self.assertTrue(row.get("unknown"))
        self.assertNotIn("express", row)
        self.assertEqual(row["say"], "Hello.")
        self.assertNotIn("express", self.turn("[not smiling] Hello."))
        repeated = self.turn("[left brow up] " * 15)
        self.assertEqual(len(repeated["express"]), 1)
        self.assertFalse(repeated.get("unknown"))
        long = self.turn("[left brow up] [right brow up] " * 7 + "[left brow up]")
        self.assertEqual(len(long["express"]), 14)
        self.assertTrue(any("14" in note for note in long["unknown"]))

    def test_from_brackets_to_private_memory_and_shared_replay(self):
        replies = [self.turn(s) for s in (
            "[left brow up, keep] [save face my raised-eyebrow look]",
            "[share face my raised-eyebrow look]",
            "[use face my raised-eyebrow look from Leo]",
        )]
        for r in replies:
            self.assertFalse(r.get("unknown"))
            self.assertEqual(r["say"], "")
        script = """
        import assert from 'node:assert/strict'
        import {readFileSync} from 'node:fs'
        import {createWorld} from './web/engine.js'
        import {resolve} from './web/cues.js'
        import {start,step,faceMemory} from './web/express.js'
        let s=createWorld()
        const rows=JSON.parse(readFileSync(0,'utf8'))
        function play(n,row,seconds){
          const r=resolve(s,n,row.express)
          assert.deepEqual(r.missed,[])
          start(s,n,r.cues)
          step(s,seconds)
        }
        play('Leo',rows[0],1.5)
        assert.equal(s.minds.Leo.faces[0].name,'my raised-eyebrow look')
        assert.equal(faceMemory(s,'Nia'),'')
        s=JSON.parse(JSON.stringify(s))
        play('Leo',rows[1],.2)
        assert.ok(faceMemory(s,'Nia').includes('my raised-eyebrow look'))
        play('Nia',rows[2],.25)
        assert.equal(s.people.Nia.face.v.browOuterUpLeft,s.people.Leo.face.v.browOuterUpLeft)
        assert.ok(s.people.Nia.face.v.browOuterUpLeft>0)
        """
        result = subprocess.run(["node", "--input-type=module", "-e", script], cwd=EGG,
                                input=json.dumps(replies), capture_output=True, text=True, timeout=15)
        self.assertEqual(result.returncode, 0, result.stderr)


if __name__ == "__main__":
    unittest.main()
