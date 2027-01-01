"""Offline measurement fixture. No CAD package is imported or invoked."""
import contextlib
import importlib.util
import io
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch


SPEC = importlib.util.spec_from_file_location(
    "egg_cad_part", Path(__file__).resolve().parents[1] / "linux" / "examples" / "part.py"
)
part = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(part)


class CADPeak(unittest.TestCase):
    def test_opt_in_measures_the_stub_and_refuses_an_unavailable_peak(self):
        stub = Mock(side_effect=lambda name="tray": print(f"Stub for {name}"))
        usage = Mock(side_effect=[SimpleNamespace(ru_maxrss=1024), SimpleNamespace(ru_maxrss=2048)])
        resource = SimpleNamespace(RUSAGE_SELF=0, getrusage=usage)
        out = io.StringIO()
        with patch.object(part, "main", stub), patch.object(part.sys, "platform", "linux"):
            with patch.dict(sys.modules, resource=None), contextlib.redirect_stdout(out):
                part.cli([])
                self.assertEqual(out.getvalue(), "Stub for tray\n")
                with self.assertRaisesRegex(SystemExit, "Peak process RSS measurement is unavailable"):
                    part.cli(["--measure"])
                stub.assert_called_once_with()

            out = io.StringIO()
            with patch.dict(sys.modules, resource=resource), patch.object(
                part.time, "perf_counter", side_effect=[10.0, 10.25]
            ), contextlib.redirect_stdout(out):
                part.cli(["cup", "--measure"])
                self.assertEqual(
                    out.getvalue(), "Stub for cup\nElapsed wall time 0.250 s, peak process RSS 2048 KiB\n"
                )
                stub.assert_called_with("cup")
                self.assertEqual(usage.call_count, 2)


if __name__ == "__main__":
    unittest.main()
