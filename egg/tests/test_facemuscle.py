"""Check every spelling through the resident parser and the browser dictionary."""
import json
from pathlib import Path
import subprocess
import sys
import unittest

EGG = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(EGG))
import express


class MuscleCues(unittest.TestCase):
    def test_both_dictionaries(self):
        words = json.loads(subprocess.check_output([
            "node", "--input-type=module", "-e",
            "import {muscleChannels} from './web/facemuscle.js';"
            "console.log(JSON.stringify(Object.fromEntries(muscleChannels)))"
        ], cwd=EGG))
        for name, plain in express.ACTUATORS.items():
            for side in ("left ", "right ", ""):
                with self.subTest(name=name, side=side):
                    for word in (name, plain):
                        line = express.read(f"[{side}{word} .42 1.8s]")
                        self.assertFalse(line.unknown)
                        cue, = line.express
                        self.assertEqual(cue["seconds"], 1.8)
                        self.assertEqual(cue["moves"], [{"part": side+name, "amount": .42}])
                        self.assertEqual(words[side+word], words[side+name])
                        self.assertEqual(len(words[side+word]), 1 if side else 2)

    def test_sequence_and_silence(self):
        line = express.read("[record face my cue][left inner frontalis .5 keep then right clench jaw .7 2s][end face]")
        self.assertFalse(line.unknown)
        self.assertEqual(line, "")
        first, a, b, last = line.express
        self.assertEqual(first["record"], "my cue")
        self.assertEqual(a["seconds"], 0)
        self.assertGreater(b.get("after", 0), a.get("after", 0))
        self.assertEqual(b["moves"][0]["part"], "right masseter")
        self.assertGreaterEqual(last.get("after", 0), b["after"])
        self.assertEqual(express.read("[smile, 0.6]").express[0]["moves"][0]["amount"], .6)
        self.assertFalse(express.read("Can you clench your jaw and smile?").express)
        for text in ("do not clench jaw", "invented masseter", "left madeup muscle"):
            self.assertTrue(express.read("["+text+"]").unknown)


if __name__ == "__main__":
    unittest.main()
