"""Check egg-tools and the example part. No Linux, no download: every outside program is a stand-in."""
import ast
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile
import types
import unittest
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from linux import setup

TOOLS = setup.HERE / "tools.sh"
PART = setup.HERE / "examples" / "part.py"
CAD = ("build123d==0.14.0", "trimesh==5.2.6", "manifold3d==4.0.0")
# Read on GitHub on 2027-01-01: the commit of the tag v3.2.0, and the digest of blood-0.0.30-linux-x86_64.tar.gz.
PINS = {"GARYCAD_COMMIT": "ddf4c2c047783989b4a4d2614d2e70fb4b56bcd6",
        "BLOOD_SHA256": "634709a5df3dcea0b6922ad6d48c426cfe92987f1457c4a13e678ab4915cf1ab"}


def find_bash():
    """Never the bash.exe of Windows itself: that one would start WSL."""
    if os.name != "nt":
        return shutil.which("bash")
    git = shutil.which("git")
    for top in Path(git).resolve().parents if git else ():
        if (top / "usr/bin/bash.exe").is_file():
            return str(top / "usr/bin/bash.exe")
    return None


BASH = find_bash()
STAND_INS = {
    "df": 'echo "Filesystem 1024-blocks Used Available Capacity Mounted"; echo "disk 99999999 1 $FREE_KB 1% /"',
    "uname": "echo x86_64",
    "id": "echo 1000",
    "flock": 'exit "${BUSY:-0}"',
    "clang": "exit 0",
    "sudo": "exit 9",
    "curl": r'''while [ $# -gt 1 ]; do [ "$1" = -o ] && out=$2; shift; done
case "$1" in
  https://pypi.org/pypi/uv/*) cp "$HOME/uv.json" "$out" ;;
  https://api.github.com/repos/anomalyco/blood/releases/tags/v0.0.30) cp "$HOME/release.json" "$out" ;;
  https://github.com/anomalyco/blood/releases/download/v0.0.30/*) cp "$HOME/blood.tar.gz" "$out" ;;
  *) exit 7 ;;
esac''',
    "git": r'''case "$*" in
  *rev-parse*) echo "${COMMIT:-1111111111111111111111111111111111111111}" ;;
  *checkout*) mkdir -p "$2"; : > "$2/pyproject.toml" ;;
esac''',
    # The helper lines of the script run in the real Python, only the making of an environment is played.
    "python3": r'''if [ "$2 $3" = "-m venv" ]; then
  mkdir -p "$4/bin"; cp "$HOME/bin/env-python" "$4/bin/python"; cp "$HOME/bin/fake-uv" "$4/bin/uv"; exit
fi
"$REAL_PYTHON" "$@" | tr -d '\r'; exit "${PIPESTATUS[0]}"''',
    "env-python": 'echo "python $*" >> "$HOME/calls"; exit "${BROKEN:-0}"',
    "fake-uv": r'''echo "uv $*" >> "$HOME/calls"
case "$1 ${2:-}" in
  "venv "*) for d; do :; done; mkdir -p "$d/bin"; cp "$HOME/bin/env-python" "$d/bin/python" ;;
  "pip compile") [ -z "${NO_ANSWER:-}" ] || exit 1
    while [ $# -gt 0 ]; do [ "$1" = -o ] && echo "lock --hash=sha256:00" > "$2"; shift; done ;;
esac''',
}


@unittest.skipUnless(BASH, "no bash of its own on this system")
class ToolsTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(); self.addCleanup(folder.cleanup)
        self.home = Path(folder.name).resolve(); self.root = self.home / "tools"
        (self.home / "bin").mkdir()
        for name, text in {**STAND_INS, "curl": 'echo "curl ${*: -1}" >> "$HOME/calls"\n' + STAND_INS["curl"]}.items():
            (self.home / "bin" / name).write_text("#!/bin/bash\n" + text + "\n", encoding="utf8", newline="\n")
            (self.home / "bin" / name).chmod(0o755)
        self.script = self.home / "egg-tools"
        self.pin(GARYCAD_COMMIT="", BLOOD_SHA256="")  # the stand-ins are not the real files; tests of the pins call pin() themselves
        (self.home / "uv.json").write_text(json.dumps({"urls": [{"digests": {"sha256": "a" * 64}}]}), encoding="utf8")
        self.release()

    def pin(self, **values):
        """The script as it is shipped, with only the named pins changed."""
        lines = TOOLS.read_text(encoding="utf8").split("\n")
        for name, value in values.items():
            at = [i for i, line in enumerate(lines) if line.startswith(name + "=")]
            self.assertEqual(len(at), 1, name)
            lines[at[0]] = f'{name}="{value}"'
        self.script.write_text("\n".join(lines), encoding="utf8", newline="\n")

    def release(self, digest=None):
        data = b"#!/bin/sh\necho blood\n"
        with tarfile.open(self.home / "blood.tar.gz", "w:gz") as tar:
            info = tarfile.TarInfo("blood-v0.0.30/bin/blood"); info.size = len(data); info.mode = 0o755
            tar.addfile(info, io.BytesIO(data))
        digest = digest or hashlib.sha256((self.home / "blood.tar.gz").read_bytes()).hexdigest()
        base = "https://github.com/anomalyco/blood/releases/download/v0.0.30/"
        names = ("blood-linux-x86_64.tar.gz", "blood-linux-x86_64.tar.gz.sha256", "blood-linux-arm64.tar.gz", "blood-darwin-x86_64.tar.gz")
        (self.home / "release.json").write_text(json.dumps({"tag_name": "v0.0.30", "assets": [
            {"name": n, "browser_download_url": base + n, "digest": "sha256:" + digest} for n in names]}), encoding="utf8")

    def run_tool(self, *args, real_root=False, **env):
        env = {**os.environ, "HOME": self.home.as_posix(), "FREE_KB": "50000000", "REAL_PYTHON": Path(sys.executable).as_posix(), **env}
        for name in ("EGG_TOOLS_ROOT", "EGG_TOOLS_LOCK", "OWN_ROOT"):
            env.pop(name, None)
        if not real_root:
            env.update(OWN_ROOT="1")
        r = subprocess.run([BASH, "-c", 'export HOME=$(cd "$HOME" && pwd); [ -z "${OWN_ROOT:-}" ] || export EGG_TOOLS_ROOT="$HOME/tools" EGG_TOOLS_LOCK="$HOME/lock"; PATH="$HOME/bin:/usr/bin:/bin"; exec bash "$HOME/egg-tools" "$@"', "egg-tools", *args],
                           env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=60)
        return r.returncode, r.stdout.decode("utf8", "replace")

    def calls(self):
        path = self.home / "calls"
        return path.read_text(encoding="utf8").splitlines() if path.exists() else []

    def test_dry_run_shows_exact_pins_and_paths(self):
        wanted = {"cad": (*CAD, "/drive/tools/cad", "Python 3.13.11", "uv 0.9.17"),
                  "garycad": ("GaryCAD v3.2.0", "/drive/tools/garycad", "https://github.com/3d3dcanada/forma-desktop"),
                  "blood": ("Blood v0.0.30", "/drive/tools/blood", "https://github.com/anomalyco/blood")}
        for name, parts in wanted.items():
            with self.subTest(name):
                code, text = self.run_tool(name, "--dry-run", real_root=True)
                self.assertEqual(code, 0, text)
                for part in (*parts, "nothing was downloaded or changed"):
                    self.assertIn(part, text)
        self.assertEqual(self.calls(), [])
        self.assertFalse(self.root.exists())

    def test_list_and_check_change_nothing(self):
        for args in ((), ("list",), ("check",)):
            code, text = self.run_tool(*args)
            self.assertEqual(code, 0, text)
            for name in ("cad", "garycad", "blood"):
                self.assertRegex(text, rf"(?m)^{name} .*not installed")
        self.assertEqual(self.run_tool("check", "cad")[0], 1)
        self.assertEqual(self.calls(), [])
        self.assertFalse(self.root.exists())

    def test_unknown_names_are_refused(self):
        for args in (("forma",), ("../cad",), ("check", "forma"), ("cad", "--force"), ("cad", "blood"), ("cad", "--dry-run", "x")):
            with self.subTest(args):
                code, text = self.run_tool(*args)
                self.assertEqual(code, 2, text)
                self.assertIn("egg-tools list", text)
        self.assertEqual(self.calls(), [])
        self.assertFalse(self.root.exists())

    def test_low_disk_is_refused(self):
        for name in ("cad", "garycad", "blood"):
            for more in ((), ("--dry-run",)):
                with self.subTest(name=name, more=more):
                    code, text = self.run_tool(name, *more, FREE_KB="900000")
                    self.assertEqual(code, 3, text)
                    self.assertIn("free", text)
        self.assertEqual(self.run_tool("cad", FREE_KB="")[0], 3)
        self.assertEqual(self.calls(), [])
        self.assertFalse(self.root.exists())

    def test_one_install_at_a_time(self):
        code, text = self.run_tool("cad", BUSY="1")
        self.assertEqual(code, 4, text)
        self.assertEqual(self.calls(), [])

    def test_cad_is_pinned_hashed_and_safe_to_run_again(self):
        code, text = self.run_tool("cad")
        self.assertEqual(code, 0, text)
        calls = self.calls()
        compiled = next(x for x in calls if x.startswith("uv pip compile"))
        for part in ("--generate-hashes", "--only-binary :all:", "--exclude-newer", "--default-index https://pypi.org/simple"):
            self.assertIn(part, compiled)
        self.assertEqual((self.root / "cad/requirements.in").read_text(encoding="utf8").split(), list(CAD))
        install = [x for x in calls if x.startswith("uv pip install")]
        self.assertEqual(len(install), 1)
        self.assertIn("--require-hashes", install[0])
        self.assertTrue(any("-m pip " in x and "--require-hashes" in x for x in calls if x.startswith("python ")))
        self.assertEqual(self.run_tool("check", "cad")[0], 0)
        self.assertRegex(self.run_tool("list")[1], r"(?m)^cad .*: installed")
        before = self.calls()
        code, text = self.run_tool("cad", FREE_KB="1")
        self.assertEqual(code, 0, text)
        self.assertIn("already installed", text)
        self.assertEqual([x for x in self.calls() if not x.startswith("python ")], [x for x in before if not x.startswith("python ")])
        self.assertEqual([p.name for p in self.root.glob(".work*")], [])

    def test_a_broken_off_install_starts_again(self):
        code, text = self.run_tool("cad", BROKEN="1")
        self.assertNotEqual(code, 0)
        self.assertNotRegex(self.run_tool("list")[1], r"(?m)^cad .*: installed")
        code, text = self.run_tool("cad")
        self.assertEqual(code, 0, text)
        self.assertEqual(self.run_tool("check", "cad")[0], 0)

    def test_an_old_version_stays_until_the_new_one_is_known(self):
        self.assertEqual(self.run_tool("cad")[0], 0)
        (self.root / "cad/.egg-tools").write_text("build123d==0.13.0\n", encoding="utf8", newline="\n")
        self.assertNotEqual(self.run_tool("cad", NO_ANSWER="1")[0], 0)
        self.assertTrue((self.root / "cad/bin/python").exists())
        self.assertEqual(self.run_tool("cad")[0], 0)
        self.assertRegex(self.run_tool("list")[1], r"(?m)^cad .*: installed")

    def test_garycad_has_its_own_environment_and_keeps_its_commit(self):
        code, text = self.run_tool("garycad")
        self.assertEqual(code, 0, text)
        self.assertIn("1" * 40, text)
        self.assertFalse((self.root / "cad").exists())
        (self.root / "garycad/.egg-tools").unlink()
        code, text = self.run_tool("garycad", COMMIT="2" * 40)
        self.assertEqual(code, 5, text)

    def test_blood_is_checked_before_it_is_unpacked(self):
        self.release(digest="b" * 64)
        code, text = self.run_tool("blood")
        self.assertEqual(code, 5, text)
        self.assertFalse((self.root / "blood").exists())
        self.assertEqual([p.name for p in self.root.glob(".work*")], [])
        self.release()
        code, text = self.run_tool("blood")
        self.assertEqual(code, 0, text)
        self.assertTrue((self.root / "blood/blood-v0.0.30/bin/blood").is_file())
        self.assertEqual(self.run_tool("check", "blood")[0], 0)
        before = self.calls()
        self.assertEqual(self.run_tool("blood")[0], 0)
        self.assertEqual(self.calls(), before)
        (self.root / "blood/blood-v0.0.30/bin/blood").write_bytes(b"changed")
        self.assertEqual(self.run_tool("check", "blood")[0], 1)

    def test_the_shipped_garycad_pin_takes_only_its_commit(self):
        self.pin()
        self.assertIn(PINS["GARYCAD_COMMIT"], self.run_tool("garycad", "--dry-run")[1])
        # A commit noted by an earlier install does not overrule the pin.
        self.root.mkdir()
        (self.root / "garycad-v3.2.0.commit").write_text("2" * 40 + "\n", encoding="utf8", newline="\n")
        code, text = self.run_tool("garycad", COMMIT="2" * 40)
        self.assertEqual(code, 5, text)
        self.assertIn(PINS["GARYCAD_COMMIT"], text)
        self.assertFalse((self.root / "garycad").exists())
        self.assertEqual(self.calls(), [])
        code, text = self.run_tool("garycad", COMMIT=PINS["GARYCAD_COMMIT"])
        self.assertEqual(code, 0, text)

    def test_the_shipped_blood_pin_takes_only_its_checksum(self):
        self.pin()
        self.assertIn(PINS["BLOOD_SHA256"], self.run_tool("blood", "--dry-run")[1])
        code, text = self.run_tool("blood")  # the release names another checksum, and its archive fits that one
        self.assertEqual(code, 5, text)
        self.assertIn(PINS["BLOOD_SHA256"], text)
        self.assertFalse(any("/releases/download/" in x for x in self.calls()))
        self.release(digest=PINS["BLOOD_SHA256"])  # the release names the pinned checksum, but the archive is another
        code, text = self.run_tool("blood")
        self.assertEqual(code, 5, text)
        self.assertTrue(any("/releases/download/" in x for x in self.calls()))
        self.assertFalse((self.root / "blood").exists())
        self.release()
        self.pin(BLOOD_SHA256=hashlib.sha256((self.home / "blood.tar.gz").read_bytes()).hexdigest())
        code, text = self.run_tool("blood")
        self.assertEqual(code, 0, text)

    def test_blood_without_one_clear_archive_is_refused(self):
        (self.home / "release.json").write_text(json.dumps({"tag_name": "v0.0.30", "assets": []}), encoding="utf8")
        code, text = self.run_tool("blood")
        self.assertEqual(code, 5, text)
        self.assertFalse((self.root / "blood").exists())


class ScriptTextTests(unittest.TestCase):
    def test_no_download_goes_into_a_shell(self):
        lines = [x for x in TOOLS.read_text(encoding="utf8").splitlines() if not x.lstrip().startswith("#")]
        for line in lines:
            self.assertNotRegex(line, r"(curl|wget)[^#]*\|")
            self.assertNotRegex(line, r"\|\s*(sudo\s+)?(ba|da|z)?sh\b")
            self.assertNotRegex(line, r"(<\(|\beval\b|install\.sh)")

    def test_nothing_is_installed_by_default(self):
        script = (setup.HERE / "inside.sh").read_text(encoding="utf8")
        packages = script.split('PACKAGES="', 1)[1].split('"', 1)[0].split()
        for name in ("uv", "clang", "build123d", "trimesh", "blood"):
            self.assertNotIn(name, packages)
        self.assertEqual(script.count("egg-tools"), 1)  # placed, never run


class PackagingTests(unittest.TestCase):
    def test_installer_and_example_reach_the_residents(self):
        with patch.object(setup, "inside", return_value=(0, "")) as inside:
            setup.copy_in()
        staged = {call.args[-1].split()[-1]: call.kwargs["data"] for call in inside.call_args_list}
        self.assertEqual(staged["/opt/egg/tools.sh"], TOOLS.read_bytes().replace(b"\r\n", b"\n"))
        self.assertEqual(staged["/opt/egg/examples/part.py"], PART.read_bytes().replace(b"\r\n", b"\n"))
        dress = staged["/opt/egg/inside.sh"].decode().split("dress() {", 1)[1].split("\n}", 1)[0]
        self.assertIn("install -m755 $D/tools.sh $B/usr/local/bin/egg-tools", dress)
        self.assertIn("mkdir -p $B/usr/local/share/egg/examples", dress)
        self.assertIn("install -m644 $D/examples/part.py $B/usr/local/share/egg/examples/part.py", dress)


class ExampleTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        source = PART.read_text(encoding="utf8")
        ast.parse(source)
        cls.part = types.ModuleType("part")
        exec(compile(source, str(PART), "exec"), cls.part.__dict__)  # the CAD programs are only asked for when it is run

    def mesh(self, **change):
        return types.SimpleNamespace(**{"faces": [0] * 500, "extents": [60.0, 40.0, 20.0], "is_watertight": True, "volume": 9000.0, **change})

    def test_it_makes_both_files(self):
        source = PART.read_text(encoding="utf8")
        for name in (".stl", ".glb", "export_stl"):
            self.assertIn(name, source)

    def test_a_good_part_passes_and_bad_ones_do_not(self):
        self.assertEqual(self.part.faults(self.mesh()), [])
        for name, change in {"size": {"extents": [60.0, 40.0, 25.0]}, "watertight": {"is_watertight": False},
                             "volume": {"volume": -1.0}, "triangles": {"faces": [0] * 60_000}, "no triangles": {"faces": []}}.items():
            with self.subTest(name):
                self.assertIn(name, " ".join(self.part.faults(self.mesh(**change))))
        self.assertEqual(self.part.faults(self.mesh(faces=[0] * 59_999)), [])


if __name__ == "__main__":
    unittest.main()
