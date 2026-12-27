"""Check pack verification, interrupted downloads and the compiler fallback."""
from contextlib import redirect_stdout
from hashlib import sha256
from io import StringIO
import json
from pathlib import Path
import sys
import tempfile
from types import ModuleType
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tts import fetch, packs
from tts import graph
from test_voice_fetch import Response


WORK = Path(__file__).resolve().parents[2] / "work"


class VoicePacksTest(unittest.TestCase):
    def setUp(self):
        WORK.mkdir(exist_ok=True)
        temporary = tempfile.TemporaryDirectory(dir=WORK)
        self.addCleanup(temporary.cleanup)
        # The installer keeps its process lock beside the voice directory.
        self.root = Path(temporary.name) / "models"
        self.root.mkdir()
        self.data = b"fixture voice graph contents"
        self.expected = (len(self.data), sha256(self.data).hexdigest())
        self.name = "voice/model"
        self.path = self.root / self.name
        manifest = self.root / "test.json"
        manifest.write_text(json.dumps([
            {"name": "Voice", "group": "runtime", "path": "voice/", "source": "https://voice.invalid/",
             "files": {"model": self.expected}},
            {"name": "Judge", "group": "judge", "path": "", "source": "https://judge.invalid/model",
             "files": {"judge": self.expected}},
            {"name": "Evidence", "group": "evidence", "path": "", "source": "https://evidence.invalid/model",
             "files": {"evidence": self.expected}},
        ]), encoding="utf-8")
        manifest_patch = patch.object(packs, "MANIFEST", manifest)
        manifest_patch.start()
        self.addCleanup(manifest_patch.stop)

    def test_requires_checksums_and_keeps_existing_until_verified(self):
        self.path.parent.mkdir()
        self.path.write_bytes(b"x" * len(self.data))
        groups = packs.plan(self.root)
        self.assertEqual(list(groups[0][1]), [self.name])
        self.assertEqual([name for name, _ in packs.plan(self.root, judges=True)], ["Voice", "Judge"])
        with patch.object(fetch, "urlopen", return_value=Response(b"m" * len(self.data))):
            with self.assertRaisesRegex(ValueError, "Unexpected contents"):
                packs.install_files(self.root, groups, None)
        self.assertEqual(self.path.read_bytes(), b"x" * len(self.data))
        self.assertEqual(list(self.path.parent.iterdir()), [self.path])
        with patch.object(fetch, "urlopen", return_value=Response(self.data)) as download:
            packs.install_files(self.root, groups, None)
        self.assertEqual(download.call_args.args[0].full_url, "https://voice.invalid/model")
        self.assertEqual(self.path.read_bytes(), self.data)
        self.assertEqual(packs.plan(self.root), [("Voice", {})])

    def test_interrupted_stream_resumes(self):
        stop = 12
        groups = packs.plan(self.root)
        with patch.object(fetch, "urlopen", return_value=Response(self.data, fail_after=stop)):
            with self.assertRaises(OSError):
                packs.install_files(self.root, groups, None)
        self.assertFalse(self.path.exists())
        partial = self.path.with_suffix(".incoming.part")
        self.assertEqual(partial.read_bytes(), self.data[:stop])
        headers = {"Content-Range": f"bytes {stop}-{len(self.data)-1}/{len(self.data)}"}
        updates = []
        with patch.object(fetch, "urlopen", return_value=Response(self.data[stop:], 206, headers)) as download:
            packs.install_files(self.root, groups, lambda *row: updates.append(row))
        self.assertEqual(download.call_args.args[0].get_header("Range"), f"bytes={stop}-")
        self.assertEqual(updates[0], (self.name, stop, len(self.data)))
        self.assertEqual(self.path.read_bytes(), self.data)
        self.assertFalse(partial.exists())

    def test_cli_plan_and_missing_compiler(self):
        build = ModuleType("tts.build_zonos")
        zonos = ModuleType("tts.zonos")

        def no_compiler(root):
            fetch.verify(root / self.name, *self.expected)
            self.assertIn("Total before resuming", output.getvalue())
            raise FileNotFoundError("Visual Studio Build Tools 2022 is missing")

        build.build = no_compiler
        zonos.make_prompts = lambda root: self.fail("Must build before creating prompts")
        output = StringIO()
        args = ["--root", str(self.root)]
        with (
            patch.dict(sys.modules, {"tts.build_zonos": build, "tts.zonos": zonos}),
            patch.object(fetch, "offer", return_value={"needed": False, "files": []}),
            patch.object(fetch, "urlopen", return_value=Response(self.data)) as download,
            redirect_stdout(output),
        ):
            self.assertEqual(fetch.main(args), 0)
            download.assert_not_called()
            self.assertEqual(fetch.main([*args, "--install"]), 1)
        self.assertIn("Visual Studio Build Tools 2022 is missing", output.getvalue())
        fetch.verify(self.path, *self.expected)

    def test_english_only_prepares_legacy_english_graph(self):
        source_name = "kokoro/model"
        output_name = "kokoro/control"
        model = self.root / source_name
        model.parent.mkdir()
        model.write_bytes(self.data)
        prepared = []

        def prepare(source, dest, mode, limit):
            self.assertEqual(source, model)
            self.assertEqual(limit, 2 * len(self.data))
            prepared.append(mode)
            dest.write_bytes(source.read_bytes())

        graphs = ((source_name, output_name, "encoder"),
                  ("albanian/model", "albanian/control", None))
        with (
            patch.object(fetch, "FILES", {source_name: self.expected}),
            patch.object(fetch, "GRAPHS", graphs),
            patch.object(graph, "prepare", prepare),
        ):
            fetch._install_locked(self.root, {}, None, english=True)
        self.assertEqual(prepared, ["encoder"])
        self.assertEqual((self.root / output_name).read_bytes(), self.data)
        self.assertFalse((self.root / "albanian").exists())


if __name__ == "__main__":
    unittest.main()
