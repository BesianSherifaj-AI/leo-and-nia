import base64
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, call

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from ability_computer import parse_steps
from computers import ComputerError
from pc_routes import computer_transfer


CASE = (Path(__file__).parent / "fixtures/scad/case.stl").read_bytes()
PRINT = dict(op="bring", path="/drive/world/case.stl", place="printer")


class PrintSTL(unittest.TestCase):
    def test_resident_step_keeps_file_scale_and_chooses_filament(self):
        self.assertEqual(parse_steps("bring world/case.stl place printer"), [dict(PRINT, material="pla")])
        audio = dict(PRINT, path="/drive/world/hum.ogg")
        self.assertEqual(parse_steps(audio), [audio])
        for material in ("PLA", "ABS", "PETG"):
            self.assertEqual(parse_steps(dict(PRINT, name="My case", material=material)),
                             [dict(PRINT, name="My case", material=material.lower())])
        for options in (dict(size=.12), dict(material="glass"), dict(path="world/a.glb"),
                        dict(path="world/../a.stl"), dict(place="floor", material="pla")):
            with self.subTest(options=options):
                self.assertEqual(parse_steps({**PRINT, **options})[0]["op"], "error")

    def bring(self, raw=CASE, **options):
        self.computers.transfer.return_value = ({"ok": True}, raw)
        return computer_transfer(SimpleNamespace(computers=self.computers), "bring",
                                 {**PRINT, "pc": "nia", **options})

    def setUp(self):
        self.computers = Mock()

    def test_guest_get_returns_original_stl_after_rechecking_access(self):
        self.computers.guest_access.return_value = 7
        result = self.bring(guest=True)
        self.assertTrue(result["ok"])
        self.assertEqual(result["name"], "case")
        self.assertEqual(base64.b64decode(result["stl"], validate=True), CASE)
        self.assertEqual(self.computers.mock_calls, [
            call.guest_access("nia"), call.transfer("get", "nia", PRINT["path"]), call.guest_access("nia", 7)])

    def test_path_and_guest_refusals_never_return_file_contents(self):
        for path in ("/drive/other.stl", "/drive/world/../other.stl"):
            self.assertFalse(self.bring(path=path)["ok"])
        self.computers.transfer.assert_not_called()
        self.computers.guest_access.side_effect = [7, ComputerError("Private screen.")]
        self.assertEqual(self.bring(guest=True), {"ok": False, "why": "Private screen."})

    def test_transfer_checks_stl_syntax_and_model_limits_before_returning_bytes(self):
        self.assertFalse(self.bring(path="world/case.glb")["ok"])
        too_many = bytes(80) + (20_001).to_bytes(4, "little") + bytes(50 * 20_001)
        for raw, reason in ((bytes(4_000_001), "4 MB"), (too_many, "20000"),
                            (CASE.replace(b"outer loop", b"missing", 1), "facet"),
                            (CASE.replace(b"vertex 60", b"vertex ?", 1), "number")):
            with self.subTest(reason=reason):
                result = self.bring(raw)
                self.assertFalse(result["ok"])
                self.assertIn(reason, result["why"])
                self.assertNotIn("stl", result)


if __name__ == "__main__":
    unittest.main()
