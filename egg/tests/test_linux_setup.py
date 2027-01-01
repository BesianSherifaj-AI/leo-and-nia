"""Check what setup ships to the shared base without starting WSL."""
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from linux import setup


class LinuxSetupTests(unittest.TestCase):
    def test_engineering_packages_in_base(self):
        script = (setup.HERE / "inside.sh").read_text(encoding="utf8")
        packages = script.split('PACKAGES="', 1)[1].split('"', 1)[0].split()
        for name in ("ngspice", "openscad", "kicad", "kicad-library", "freecad"):
            self.assertIn(name, packages)
        self.assertIn("pacstrap -c -K $B --needed $PACKAGES", script)

    def test_helper_and_example_reach_the_residents(self):
        with patch.object(setup, "inside", return_value=(0, "")) as inside:
            setup.copy_in()
        staged = {call.args[-1].split()[-1]: call.kwargs["data"] for call in inside.call_args_list}
        self.assertEqual(staged["/opt/egg/indicator.py"], (setup.HERE / "indicator.py").read_bytes().replace(b"\r\n", b"\n"))
        template = (HERE / "fixtures/spice/led.cir").read_bytes().replace(b"\r\n", b"\n")
        self.assertEqual(staged["/opt/egg/led.cir"], template)
        dress = staged["/opt/egg/inside.sh"].decode().split("dress() {", 1)[1].split("\n}", 1)[0]
        self.assertIn("install -m755 $D/indicator.py $B/usr/local/bin/indicator.py", dress)
        self.assertIn("install -m644 $D/led.cir $B/usr/local/share/egg/led.cir", dress)
        for name in ("indicator.kicad_pro", "indicator.kicad_sch", "check.sh"):
            source = setup.HERE / "indicator-kicad" / name
            self.assertEqual(staged[f"/opt/egg/indicator-kicad/{name}"], source.read_bytes().replace(b"\r\n", b"\n"))
        self.assertIn("mkdir -p $B/usr/local/share/egg/indicator-kicad", dress)
        self.assertIn("install -m644 $D/indicator-kicad/indicator.kicad_{pro,sch} $B/usr/local/share/egg/indicator-kicad/", dress)
        self.assertIn("install -m755 $D/indicator-kicad/check.sh $B/usr/local/share/egg/indicator-kicad/", dress)


if __name__ == "__main__":
    unittest.main()
