"""Replay the recorded ngspice 47 prints without running ngspice."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "linux"))
import indicator

SPICE = HERE / "fixtures" / "spice"
NETLIST = SPICE / "led.cir"
RECORDING = (SPICE / "ngspice-47-results.txt").read_text(encoding="utf-8-sig")
PRINTS = dict(block.split("\n", 1) for block in RECORDING.split("=== ")[1:])
VERSION = "******\n** ngspice-47 : Circuit level simulation program\n"


def replay():
    """The capture has both 220 ohm points and only the closed 440 ohm point."""
    def run(argv):
        if argv == ["ngspice", "--version"]:
            return VERSION
        if argv[:-1] == ["ngspice", "-n", "-b"]:
            deck = Path(argv[-1]).read_bytes()
            for ctl in ("0", "1"):
                expected = NETLIST.read_bytes().replace(b"{CTL}", ctl.encode()).replace(b"{R}", b"220")
                if deck == expected:
                    return PRINTS[f"ctl={ctl} R=220"]
        raise AssertionError(f"unexpected ngspice call or netlist {argv}")

    return indicator.solve(NETLIST, 220, run), indicator.parse_point(PRINTS["ctl=1 R=440"])


class IndicatorTests(unittest.TestCase):
    def test_recorded_currents_and_voltages(self):
        result, closed440 = replay()
        self.assertNotIn("error", result)
        self.assertEqual(result["netlistHash"], hashlib.sha256(NETLIST.read_bytes()).hexdigest())
        self.assertEqual(result["rOhm"], 220)
        self.assertEqual(result["ngspice"], "47")
        self.assertEqual(result["open"], dict(ledA=4.728500e-08, supplyA=4.72850e-08,
                                               n1V=1.271500, n2V=1.271490))
        self.assertEqual(result["closed"], dict(ledA=1.827876e-02, supplyA=1.82157e-02,
                                                 n1V=5.999089, n2V=1.991646))
        self.assertEqual(closed440, dict(ledA=9.292654e-03, supplyA=9.24951e-03,
                                        n1V=5.999538, n2V=1.929751))

    def test_one_complete_point_required(self):
        with self.assertRaisesRegex(ValueError, "repeated"):
            indicator.parse_point(RECORDING)
        with self.assertRaisesRegex(ValueError, "missing"):
            indicator.parse_point("i(v1) = -0.018\n")
        for bad in ("nan", "-inf", "1e9999", "invalid"):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                indicator.parse_point(PRINTS["ctl=1 R=220"].replace("1.991646e+00", bad))

    def test_bad_resistance_never_launches_ngspice(self):
        for value in (0, -220, float("inf"), float("nan")):
            with self.subTest(value=value):
                result = indicator.solve(NETLIST, value, self.fail)
                self.assertIn("error", result)
                json.dumps(result, allow_nan=False)

    def test_cli_replaces_previous_solution_on_error(self):
        with tempfile.TemporaryDirectory(dir=HERE) as folder:
            path = Path(folder) / "led.cir"
            path.write_bytes(NETLIST.read_bytes())
            args = ["solve", str(path), "--r", "220"]
            result = path.with_suffix(".json")
            opened, closed = PRINTS["ctl=0 R=220"], PRINTS["ctl=1 R=220"]
            with patch("indicator.subprocess.check_output", side_effect=[VERSION, opened, closed]):
                self.assertEqual(indicator.main(args), 0)
            self.assertEqual(json.loads(result.read_text()), replay()[0])
            for failure in (subprocess.CalledProcessError(1, "ngspice"), "no data",
                            "Error: failed analysis\n" + closed, closed.replace("1.827876e-02", "nan")):
                with self.subTest(failure=failure), patch("indicator.subprocess.check_output",
                                                          side_effect=[VERSION, opened, failure]):
                    self.assertEqual(indicator.main(args), 1)
                    failed = json.loads(result.read_text())
                    self.assertTrue(failed["error"])
                    self.assertNotIn("closed", failed)
                    self.assertNotIn("open", failed)
            self.assertEqual(path.read_bytes(), NETLIST.read_bytes())


if __name__ == "__main__":
    unittest.main()
