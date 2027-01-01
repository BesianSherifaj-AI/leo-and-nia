"""Replay the recorded ngspice 47 prints without running ngspice or KiCad."""
import hashlib
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, call, patch

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE.parent / "linux"))
import indicator
from ability_computer import parse_steps
from computers import ComputerError
from knowledge import procedure
from pc_routes import computer_transfer

SPICE = HERE / "fixtures" / "spice"
NETLIST = SPICE / "led.cir"
SCHEMATIC = HERE.parent / "linux" / "indicator-kicad" / "indicator.kicad_sch"
# Placeholder for the first real out.cir from check.sh on the resident machine.
EXPORT = HERE / "fixtures" / "kicad" / "indicator.cir"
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


def replay_kicad():
    """Use the real helper CLI with the predicted export and existing 220 ohm prints."""
    states = iter(("0", "1"))

    def run(argv, **kwargs):
        if argv[:-2] == ["kicad-cli", "sch", "erc", "--severity-all", "-o"]:
            # The full report, as the real KiCad 10.0.9 wrote it in the resident's Linux: warnings, no errors.
            assert argv[-1] == str(SCHEMATIC)
            Path(argv[-2]).write_text("[lib_symbol_issues]: warning\n ** ERC messages: 7  Errors 0  Warnings 7\n")
            return ""
        if argv[:-2] == ["kicad-cli", "sch", "erc", "--severity-error", "--exit-code-violations", "-o"]:
            assert argv[-1] == str(SCHEMATIC)
            return ""
        if argv[:-2] == ["kicad-cli", "sch", "export", "netlist", "--format", "spice", "-o"]:
            assert argv[-1] == str(SCHEMATIC)
            Path(argv[-2]).write_bytes(EXPORT.read_bytes())
            return ""
        if argv == ["ngspice", "--version"]:
            return VERSION
        if argv[:-1] == ["ngspice", "-n", "-b"]:
            deck = Path(argv[-1]).read_text().lower()
            ctl = next(states)
            assert f"v2 ctl 0 dc {ctl}\n" in deck
            assert "r1 n1 n2 220" in deck and "d1 n2 0 " in deck
            assert ".control\nop\nprint i(v1) v(n2) v(n1) @d1[id]\n.endc\n.end" in deck
            return PRINTS[f"ctl={ctl} R=220"]
        raise AssertionError(argv)

    with tempfile.TemporaryDirectory(dir=HERE) as folder:
        output = Path(folder) / "out.json"
        with patch("indicator.subprocess.check_output", side_effect=run) as calls:
            status = indicator.main(["kicad", str(SCHEMATIC), "-o", str(output)])
        assert status == 0
        assert [c.args[0][2:4] for c in calls.call_args_list[:3]] == [
            ["erc", "--severity-all"], ["erc", "--severity-error"], ["export", "netlist"]]
        # The warnings stay readable beside the result; they are not filtered away by the error gate.
        assert "Warnings 7" in (output.parent / "erc.rpt").read_text()
        assert (output.parent / "led.cir").read_bytes() == EXPORT.read_bytes()
        return json.loads(output.read_text())


def desk_steps():
    """The workshop sheets and resident Linux step used by spice-lamp.test.mjs."""
    rows = [(json.loads(row["step"]), row["feedback"]) for row in procedure("ngspice")]
    build = next(row["sheet"] for row, _ in rows if "new assembly" in row.get("sheet", ""))
    bring = next(step for row, _ in rows if row.get("do") == "linux"
                 for step in parse_steps(row["steps"]) if step["op"] == "bring")
    switches = [(row["sheet"], feedback) for row, feedback in rows if row.get("sheet", "").startswith("set ")]
    return build, bring, switches


class IndicatorTransfer(unittest.TestCase):
    def setUp(self):
        self.computers = Mock()
        self.computers.guest_access.return_value = 7
        self.solve, _ = replay()

    def bring(self, raw=None, deck=None, path="/drive/world/out.json"):
        self.computers.transfer.side_effect = [
            ({"ok": True}, json.dumps(self.solve).encode() if raw is None else raw),
            ({"ok": True}, NETLIST.read_bytes() if deck is None else deck)]
        return computer_transfer(SimpleNamespace(computers=self.computers), "bring",
                                 dict(pc="nia", path=path, place="indicator", guest=True))

    def test_step_and_transfer_check_access_to_both_files(self):
        self.assertEqual(parse_steps("bring world/out.json place t1.lp"), [desk_steps()[1]])
        self.assertEqual(self.bring(path="/drive/world/rev/out.json"), {"ok": True, "indicator": self.solve})
        self.assertEqual(self.computers.mock_calls, [
            call.guest_access("nia"), call.transfer("get", "nia", "/drive/world/rev/out.json"),
            call.guest_access("nia", 7), call.transfer("get", "nia", "/drive/world/rev/led.cir"),
            call.guest_access("nia", 7)])
        self.computers.guest_access.side_effect = [7, 7, ComputerError("Private screen.")]
        self.assertEqual(self.bring(), {"ok": False, "why": "Private screen."})

    def test_kicad_export_binds_only_its_own_result(self):
        self.solve = replay_kicad()
        deck = EXPORT.read_bytes()
        path = "/drive/world/indicator-kicad/out.json"
        self.assertEqual(self.bring(deck=deck, path=path), {"ok": True, "indicator": self.solve})
        self.assertIn("stale result", self.bring(deck=deck.replace(b"220", b"440"), path=path)["why"])

    def test_reject_stale_failed_and_unrelated_data_without_exposing_file_text(self):
        self.assertIn("stale result", self.bring(deck=NETLIST.read_bytes() + b"\n")["why"])
        solve = self.solve
        for bad in (b"{}" * 2100, b"not JSON", {"error": "private text"},
                    dict(solve, notes="private text"), dict(solve, ngspice="private text"),
                    dict(solve, rOhm=True), dict(solve, closed=None),
                    dict(solve, open=dict(solve["open"], supplyA=-1)),
                    dict(solve, closed=dict(solve["closed"], ledA=float("inf")))):
            with self.subTest(bad=type(bad)):
                response = self.bring(bad if isinstance(bad, bytes) else json.dumps(bad).encode())
                self.assertFalse(response["ok"])
                self.assertNotIn("indicator", response)
                self.assertNotIn("private text", response["why"])
        self.computers.transfer.reset_mock()
        self.assertFalse(self.bring(path="/drive/world/../out.json")["ok"])
        self.computers.transfer.assert_not_called()


class IndicatorTests(unittest.TestCase):
    def test_kicad_solves_the_export_and_hashes_its_unmodified_bytes(self):
        capture = replay()[0]
        self.assertEqual(replay_kicad(), dict(capture, netlistHash=hashlib.sha256(EXPORT.read_bytes()).hexdigest()))
        for value in (b"440", b"0.44k", b"4.4e2"):
            with self.subTest(value=value):
                ohms, deck = indicator.parse_kicad(EXPORT.read_bytes().replace(b"220", value))
                self.assertEqual(ohms, 440)
                self.assertIn(value, deck)

    def test_kicad_bad_export_never_launches_ngspice(self):
        raw = EXPORT.read_bytes()
        for before, after, reason in [
                (b"R1 /n1 /n2 220", b"* R1 /n1 /n2 220", "R1"),
                (b"220", b"bad", "R1"), (b"220", b"0", "R1"), (b"220", b"1e500", "R1"),
                (b"D1 /n2 0", b"* D1 /n2 0", "LED"), (b"D1 /n2 0", b"D1 0 /n2", "LED"),
                (b".model __D1 D", b"* .model __D1 D", "LED"),
                (b"V2 /ctl", b"* V2 /ctl", "V2"), (b"S1 /bat", b"* S1 /bat", "S1"),
                (b".end", b"R1 /n1 /n2 440\n.end", "repeated R1")]:
            with self.subTest(before=before, after=after), tempfile.TemporaryDirectory(dir=HERE) as folder:
                def run(argv):
                    self.assertEqual(argv[0], "kicad-cli")
                    if argv[2] == "export":
                        Path(argv[-2]).write_bytes(raw.replace(before, after))
                    return ""

                result = indicator.solve(Path(folder) / "led.cir", run=run, schematic=SCHEMATIC)
                self.assertIn(reason, result["error"])
                json.dumps(result, allow_nan=False)

    def test_kicad_failures_replace_old_json_and_stop_at_the_failed_step(self):
        for responses, reason in [
                ([FileNotFoundError()], "kicad-cli not found"),
                (["", subprocess.CalledProcessError(5, ["kicad-cli", "sch", "erc"])], "ERC failed"),
                (["", "", subprocess.CalledProcessError(1, ["kicad-cli", "sch", "export"])], "SPICE export failed"),
                (["", "", ""], "nonempty KiCad")]:
            with self.subTest(reason=reason), tempfile.TemporaryDirectory(dir=HERE) as folder:
                output = Path(folder) / "out.json"
                output.write_text(json.dumps(replay()[0]))
                deck = output.with_name("led.cir")
                deck.write_bytes(NETLIST.read_bytes())
                with patch("indicator.subprocess.check_output", side_effect=responses) as calls:
                    with patch("sys.stderr", new_callable=io.StringIO) as terminal:
                        self.assertEqual(indicator.main(["kicad", str(SCHEMATIC), "-o", str(output)]), 1)
                self.assertEqual(calls.call_count, len(responses))
                failed = json.loads(output.read_text())
                self.assertIn(reason, failed["error"])
                self.assertIn(reason, terminal.getvalue())
                self.assertNotIn("closed", failed)
                self.assertEqual(deck.read_bytes(), NETLIST.read_bytes())

    def test_kicad_cannot_overwrite_the_residents_spice_template(self):
        def run(argv):
            self.assertEqual(argv[0], "kicad-cli")
            if argv[2] == "export":
                Path(argv[-2]).write_bytes(EXPORT.read_bytes())
            return ""

        with tempfile.TemporaryDirectory(dir=HERE) as folder:
            deck = Path(folder) / "led.cir"
            deck.write_bytes(NETLIST.read_bytes())
            result = indicator.solve(deck, run=run, schematic=SCHEMATIC)
            self.assertIn("separate output folder", result["error"])
            self.assertEqual(deck.read_bytes(), NETLIST.read_bytes())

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
                    with patch("sys.stderr", new_callable=io.StringIO) as terminal:
                        self.assertEqual(indicator.main(args), 1)
                    failed = json.loads(result.read_text())
                    self.assertTrue(failed["error"])
                    self.assertIn(failed["error"], terminal.getvalue())
                    self.assertNotIn("closed", failed)
                    self.assertNotIn("open", failed)
            self.assertEqual(path.read_bytes(), NETLIST.read_bytes())


if __name__ == "__main__":
    unittest.main()
