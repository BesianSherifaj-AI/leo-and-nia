"""Offline tests for the pinned microphone-model installer."""

import hashlib
import io
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from listen_fetch import CT2_FILES, ROOT, InstallError, convert_rapsod, fetch, install_lock


URL = "https://huggingface.co/example/model/resolve/revision/file"
DATA = b"abcdef"
SIZE = len(DATA)
DIGEST = hashlib.sha256(DATA).hexdigest()


class Response(io.BytesIO):
    def __init__(self, data, status=200, headers=None):
        super().__init__(data)
        self.status = status
        self.headers = headers or {}


class InstallerTests(unittest.TestCase):
    def setUp(self):
        ROOT.mkdir(parents=True, exist_ok=True)
        temp = TemporaryDirectory(dir=ROOT)
        self.root = Path(temp.name)
        self.assertTrue(self.root.resolve().is_relative_to(ROOT.resolve()))
        self.addCleanup(temp.cleanup)
        self.path = self.root / "model.bin"
        self.part = self.root / "model.bin.part"

    def download(self, replies):
        ranges = []
        replies = iter(replies)

        def open_url(request, timeout):
            self.assertEqual(request.full_url, URL)
            self.assertEqual(request.get_header("Accept-encoding"), "identity")
            self.assertEqual(timeout, 45)
            ranges.append(request.get_header("Range"))
            response = next(replies)
            if isinstance(response, Exception):
                raise response
            self.assertFalse(self.path.exists())
            return response

        fetch(URL, self.path, SIZE, DIGEST, open_url=open_url, wait=lambda _: None)
        return ranges

    def test_interruption_resumes_at_exact_offset(self):
        self.assertEqual(self.download([Response(b"abc"), Response(b"def", 206, {
            "Content-Range": "bytes 3-5/6",
        })]), [None, "bytes=3-"])
        self.assertEqual(self.path.read_bytes(), DATA)
        self.assertFalse(self.part.exists())
        self.assertEqual(self.download([]), [])

    def test_full_response_restarts_ignored_range(self):
        self.part.write_bytes(b"bad")
        self.assertEqual(self.download([Response(DATA)]), ["bytes=3-"])
        self.assertEqual(self.path.read_bytes(), DATA)

    def test_bad_range_keeps_partial_then_matching_range_succeeds(self):
        self.part.write_bytes(b"abc")
        self.assertEqual(self.download([
            Response(b"cdef", 206, {"Content-Range": "bytes 2-5/6"}),
            Response(b"def", 206, {"Content-Range": "bytes 3-5/6"}),
        ]), ["bytes=3-", "bytes=3-"])
        self.assertEqual(self.path.read_bytes(), DATA)

    def test_hash_mismatch_discards_partial(self):
        self.part.write_bytes(b"bad")
        self.assertEqual(self.download([
            Response(b"def", 206, {"Content-Range": "bytes 3-5/6"}), Response(DATA),
        ]), ["bytes=3-", None])
        self.assertEqual(self.path.read_bytes(), DATA)

    def test_oversize_never_promotes_even_with_correct_prefix(self):
        with self.assertRaisesRegex(InstallError, "exceeded"):
            self.download([Response(DATA + b"x") for _ in range(3)])
        self.assertFalse(self.path.exists())
        self.assertFalse(self.part.exists())

    def test_rate_limit_preserves_local_progress(self):
        self.part.write_bytes(b"abc")
        for code, headers in [(429, {}), (503, {"Retry-After": "60"})]:
            with self.assertRaisesRegex(InstallError, f"HTTP {code}"):
                self.download([HTTPError(URL, code, "Rate limited", headers, None)])
        self.assertEqual(self.part.read_bytes(), b"abc")
        self.assertFalse(self.path.exists())

    def test_interrupt_releases_install_lock(self):
        with self.assertRaises(KeyboardInterrupt):
            with install_lock(self.root):
                with self.assertRaisesRegex(InstallError, "already|Another"):
                    with install_lock(self.root):
                        self.fail("second installer acquired exclusive lock")
                raise KeyboardInterrupt
        with install_lock(self.root):
            self.assertTrue((self.root / ".listen-install.lock").is_file())

    def test_conversion_receipt_reuses_or_repairs_outputs(self):
        conversions = []

        def convert(source, output):
            self.assertEqual(source, self.root / "rapsod")
            output.mkdir(exist_ok=True)
            conversions.append(output)
            for name in CT2_FILES:
                (output / name).write_bytes(name.encode())
            return "test"

        convert_rapsod(self.root, convert=convert)
        convert_rapsod(self.root, convert=convert)
        self.assertEqual(len(conversions), 1)
        dest = self.root / "rapsod-ct2"
        (dest / "model.bin").write_bytes(b"x" * len("model.bin"))
        convert_rapsod(self.root, convert=convert)
        self.assertEqual(len(conversions), 2)
        self.assertEqual((dest / "model.bin").read_bytes(), b"model.bin")
        stamp = json.loads((dest / "conversion.json").read_text(encoding="utf-8"))
        self.assertEqual(stamp["quantization"], "int8")
        self.assertEqual(stamp["files"]["model.bin"][1], hashlib.sha256(b"model.bin").hexdigest())


if __name__ == "__main__":
    unittest.main()
